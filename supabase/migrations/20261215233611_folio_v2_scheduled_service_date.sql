create table private.hl_scheduled_service_charges_v2(
 property_id uuid not null,
 reservation_id bigint not null,
 service_key text not null,
 batch_id uuid not null,
 service_date date not null,
 created_by uuid not null,
 created_at timestamptz not null default now(),
 primary key(property_id,reservation_id,service_key)
);
alter table private.hl_scheduled_service_charges_v2 enable row level security;
revoke all on private.hl_scheduled_service_charges_v2 from public,anon,authenticated;
create or replace function private.hl_schedule_folio_products_v2(p_folio_id uuid,p_batch_id uuid,p_lines jsonb,p_expected_total numeric,p_service_date date,p_note text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.reservas%rowtype; v_property uuid; v_reservation bigint; v_previous_date date; v_existing boolean; v_result jsonb; v_count int;
begin
 select property_id,reservation_id into v_property,v_reservation from public.hotel_folios where id=p_folio_id;
 if auth.uid() is null or v_property is null or not private.hl_operational_property_role(v_property,array['owner','manager','reception','admin','night_audit']) then raise exception 'No autorizado';end if;
 if p_batch_id is null or p_service_date is null or jsonb_typeof(p_lines) is distinct from 'array' or coalesce(jsonb_array_length(p_lines),0) not between 1 and 30 then raise exception 'Selección inválida';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_night_audit_ledger:'||v_property::text,0));
 select * into r from public.reservas where id=v_reservation and property_id=v_property for update;
 if not found then raise exception 'Reserva inexistente';end if;
 select min(service_date) into v_previous_date from private.hl_scheduled_service_charges_v2 where property_id=v_property and reservation_id=r.id and batch_id=p_batch_id;
 v_existing:=exists(select 1 from jsonb_array_elements(coalesce(r.servicios,'[]')) e where e->>'batch_id'=p_batch_id::text);
 if v_existing then
  if v_previous_date is distinct from p_service_date then raise exception 'El lote ya existe con otra fecha o sin programación';end if;
  return private.hl_add_folio_products_v2(p_folio_id,p_batch_id,p_lines,p_expected_total,p_note)||jsonb_build_object('service_date',p_service_date);
 end if;
 if v_previous_date is not null then raise exception 'El lote programado ya fue utilizado';end if;
 if p_service_date<=public.hl_operational_date(v_property,now()) or p_service_date<r.fecha_entrada or p_service_date>r.fecha_salida then raise exception 'Elegí una fecha operativa futura dentro de la estadía';end if;
 if exists(select 1 from jsonb_array_elements(p_lines) e left join public.hotel_charge_catalog c on c.id=(e->>'catalog_id')::uuid and c.property_id=v_property and c.active where c.id is null or c.charge_mode not in('per_unit','per_stay','per_person')) then raise exception 'La programación por fecha admite sólo consumos únicos';end if;
 v_result:=private.hl_add_folio_products_v2(p_folio_id,p_batch_id,p_lines,p_expected_total,p_note);
 select count(*) into v_count from public.hotel_folio_items where property_id=v_property and reservation_id=r.id and status='active' and source_key like 'service:batch-'||p_batch_id::text||'-%' and folio_id=p_folio_id;
 if v_count<>jsonb_array_length(p_lines) then raise exception 'Los productos no concilian';end if;
 insert into private.hl_scheduled_service_charges_v2(property_id,reservation_id,service_key,batch_id,service_date,created_by) select v_property,r.id,source_key,p_batch_id,p_service_date,auth.uid() from public.hotel_folio_items where property_id=v_property and reservation_id=r.id and status='active' and source_key like 'service:batch-'||p_batch_id::text||'-%';
 perform private.hl_sync_reservation_folios_internal(r.id);
 if (select count(*) from public.hotel_folio_items where property_id=v_property and reservation_id=r.id and status='active' and source_key like 'service:batch-'||p_batch_id::text||'-%' and service_date=p_service_date and folio_id=p_folio_id)<>v_count then raise exception 'La fecha programada no se conservó';end if;
 if (select coalesce(sum(total),0) from public.hotel_folio_items where property_id=v_property and reservation_id=r.id and status='active')<>(select precio_total from public.reservas where id=r.id and property_id=v_property) then raise exception 'El saldo no concilia';end if;
 insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id) values(v_property,r.id,'charge_scheduled','Productos programados',p_service_date::text,jsonb_build_object('batch_id',p_batch_id,'date',p_service_date,'amount',p_expected_total,'count',v_count),auth.uid());
 return v_result||jsonb_build_object('service_date',p_service_date);
end $$;
revoke all on function private.hl_schedule_folio_products_v2(uuid,uuid,jsonb,numeric,date,text) from public,anon,authenticated;
grant execute on function private.hl_schedule_folio_products_v2(uuid,uuid,jsonb,numeric,date,text) to authenticated;
create or replace function public.hl_schedule_folio_products_v2(p_folio_id uuid,p_batch_id uuid,p_lines jsonb,p_expected_total numeric,p_service_date date,p_note text default null) returns jsonb language sql security invoker set search_path='' as $$select private.hl_schedule_folio_products_v2(p_folio_id,p_batch_id,p_lines,p_expected_total,p_service_date,p_note)$$;
revoke all on function public.hl_schedule_folio_products_v2(uuid,uuid,jsonb,numeric,date,text) from public,anon,authenticated;
grant execute on function public.hl_schedule_folio_products_v2(uuid,uuid,jsonb,numeric,date,text) to authenticated;
CREATE OR REPLACE FUNCTION private.hl_sync_reservation_folios_internal_legacy(p_reservation_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  r public.reservas%rowtype;
  room_ids bigint[]; rid bigint; room_count integer; room_folio uuid; first_folio uuid; master_folio uuid;
  detail jsonb; room_name text; room_rate numeric; nights integer; svc jsonb; ord bigint; svc_key text; scheduled_date date;
  target_folio uuid; target_room bigint; qty numeric; unit_price numeric; line_total numeric;
  generated_total numeric; adjustment numeric; lodging_total numeric; room_lodging numeric; room_adjustment numeric;
begin
  select * into r from public.reservas where id=p_reservation_id;
  if not found then return; end if;
  room_ids := case when cardinality(coalesce(r.habitaciones_ids,'{}'::bigint[]))>0 then r.habitaciones_ids when r.habitacion_id is not null then array[r.habitacion_id]::bigint[] else '{}'::bigint[] end;
  room_count := cardinality(room_ids);
  nights := greatest(1,coalesce(r.noches,(r.fecha_salida-r.fecha_entrada),1));
  update public.hotel_folio_items set status='void',updated_at=now() where reservation_id=r.id and invoice_document_id is null and coalesce(metadata->>'auto_synced','false')='true';

  foreach rid in array room_ids loop
    detail := null;
    select e into detail from jsonb_array_elements(coalesce(r.habitaciones_detalle,'[]'::jsonb)) e where nullif(e->>'habitacion_id','')::bigint=rid limit 1;
    select h.nombre into room_name from public.habitaciones h where h.id=rid;
    room_name := coalesce(nullif(detail->>'nombre',''),room_name,rid::text);
    room_rate := coalesce(nullif(detail->>'tarifa_noche','')::numeric,case when room_count=1 then coalesce(r.tarifa_noche,0) else 0 end,0);
    select id into room_folio from public.hotel_folios where reservation_id=r.id and room_id=rid and folio_type='room' limit 1;
    if room_folio is null then
      insert into public.hotel_folios(property_id,reservation_id,room_id,folio_type,label,payer_type,payer_name,currency,status,is_primary,sort_order)
      values(r.property_id,r.id,rid,'room','Habitación '||room_name,'guest',r.nombre_huesped,r.moneda,'open',room_count=1,coalesce(array_position(room_ids,rid),1)) returning id into room_folio;
    else update public.hotel_folios set label='Habitación '||room_name,currency=r.moneda,updated_at=now() where id=room_folio; end if;
    if first_folio is null then first_folio:=room_folio; end if;
    insert into public.hotel_folio_items(property_id,folio_id,reservation_id,room_id,source_type,source_key,description,detail,service_date,quantity,unit_price,discount,tax_rate,tax,subtotal,total,currency,status,metadata)
    values(r.property_id,room_folio,r.id,rid,'lodging','lodging:'||rid::text,'Alojamiento · Habitación '||room_name,coalesce(r.regimen,'Alojamiento')||' · '||r.fecha_entrada::text||' → '||r.fecha_salida::text,r.fecha_entrada,nights,room_rate,0,0,0,room_rate*nights,room_rate*nights,r.moneda,'active',jsonb_build_object('auto_synced',true,'room_rate',room_rate,'nights',nights))
    on conflict (reservation_id,source_key) where source_key is not null do update set room_id=excluded.room_id,description=excluded.description,detail=excluded.detail,service_date=excluded.service_date,quantity=excluded.quantity,unit_price=excluded.unit_price,subtotal=excluded.subtotal,total=excluded.total,currency=excluded.currency,status='active',metadata=excluded.metadata,updated_at=now() where public.hotel_folio_items.invoice_document_id is null;
  end loop;

  if room_count>1 then
    select id into master_folio from public.hotel_folios where reservation_id=r.id and folio_type='master' limit 1;
    if master_folio is null then insert into public.hotel_folios(property_id,reservation_id,room_id,folio_type,label,payer_type,payer_name,currency,status,is_primary,sort_order) values(r.property_id,r.id,null,'master','Folio maestro','group',r.nombre_huesped,r.moneda,'open',true,0) returning id into master_folio;
    else update public.hotel_folios set currency=r.moneda,updated_at=now() where id=master_folio; end if;
  end if;
  if first_folio is null then insert into public.hotel_folios(property_id,reservation_id,folio_type,label,payer_type,payer_name,currency,status,is_primary,sort_order) values(r.property_id,r.id,'guest','Folio principal','guest',r.nombre_huesped,r.moneda,'open',true,1) returning id into first_folio; end if;

  for svc,ord in select value,ordinality from jsonb_array_elements(coalesce(r.servicios,'[]'::jsonb)) with ordinality loop
    svc_key := 'service:'||coalesce(nullif(svc->>'id',''),ord::text); select q.service_date into scheduled_date from private.hl_scheduled_service_charges_v2 q where q.property_id=r.property_id and q.reservation_id=r.id and q.service_key=svc_key; target_folio := null;
    if nullif(svc->>'folio_id','') is not null then select f.id into target_folio from public.hotel_folios f where f.id=(svc->>'folio_id')::uuid and f.reservation_id=r.id limit 1; end if;
    target_room := null; if nullif(svc->>'habitacion_id','') is not null then target_room:=(svc->>'habitacion_id')::bigint; end if;
    if target_folio is null and target_room is not null then select f.id into target_folio from public.hotel_folios f where f.reservation_id=r.id and f.room_id=target_room and f.folio_type='room' limit 1; end if;
    target_folio := coalesce(target_folio,first_folio); select room_id into target_room from public.hotel_folios where id=target_folio;
    qty := greatest(1,coalesce(nullif(svc->>'cantidad','')::numeric,nullif(svc->>'qty','')::numeric,1)); unit_price := coalesce(nullif(svc->>'precio','')::numeric,nullif(svc->>'price','')::numeric,nullif(svc->>'importe','')::numeric,0); line_total := coalesce(nullif(svc->>'total','')::numeric,nullif(svc->>'precio_total','')::numeric,unit_price*qty,0);
    insert into public.hotel_folio_items(property_id,folio_id,reservation_id,room_id,source_type,source_key,description,detail,service_date,quantity,unit_price,subtotal,total,currency,status,metadata)
    values(r.property_id,target_folio,r.id,target_room,coalesce(nullif(svc->>'categoria',''),'service'),svc_key,coalesce(nullif(svc->>'nombre',''),nullif(svc->>'name',''),'Servicio / extra'),coalesce(nullif(svc->>'detalle',''),nullif(svc->>'detail','')),coalesce(scheduled_date,nullif(left(svc->>'created_at',10),'')::date,current_date),qty,unit_price,line_total,line_total,r.moneda,'active',jsonb_build_object('auto_synced',true,'source_payload',svc,'scheduled_service_date',scheduled_date))
    on conflict (reservation_id,source_key) where source_key is not null do update set description=excluded.description,detail=excluded.detail,service_date=excluded.service_date,quantity=excluded.quantity,unit_price=excluded.unit_price,subtotal=excluded.subtotal,total=excluded.total,currency=excluded.currency,status='active',metadata=excluded.metadata,updated_at=now() where public.hotel_folio_items.invoice_document_id is null;
  end loop;

  if coalesce(r.cochera_total,0)>0 then insert into public.hotel_folio_items(property_id,folio_id,reservation_id,room_id,source_type,source_key,description,service_date,quantity,unit_price,subtotal,total,currency,status,metadata) values(r.property_id,first_folio,r.id,r.habitacion_id,'parking','legacy:parking','Cochera',r.fecha_entrada,1,r.cochera_total,r.cochera_total,r.cochera_total,r.moneda,'active',jsonb_build_object('auto_synced',true)) on conflict (reservation_id,source_key) where source_key is not null do update set unit_price=excluded.unit_price,subtotal=excluded.subtotal,total=excluded.total,status='active',currency=excluded.currency,updated_at=now() where public.hotel_folio_items.invoice_document_id is null; end if;
  if coalesce(r.mascotas_total,0)>0 then insert into public.hotel_folio_items(property_id,folio_id,reservation_id,room_id,source_type,source_key,description,service_date,quantity,unit_price,subtotal,total,currency,status,metadata) values(r.property_id,first_folio,r.id,r.habitacion_id,'pet','legacy:pets','Mascotas',r.fecha_entrada,1,r.mascotas_total,r.mascotas_total,r.mascotas_total,r.moneda,'active',jsonb_build_object('auto_synced',true)) on conflict (reservation_id,source_key) where source_key is not null do update set unit_price=excluded.unit_price,subtotal=excluded.subtotal,total=excluded.total,status='active',currency=excluded.currency,updated_at=now() where public.hotel_folio_items.invoice_document_id is null; end if;
  if coalesce(r.early_checkin_importe,0)>0 then insert into public.hotel_folio_items(property_id,folio_id,reservation_id,room_id,source_type,source_key,description,service_date,quantity,unit_price,subtotal,total,currency,status,metadata) values(r.property_id,first_folio,r.id,r.habitacion_id,'service','legacy:early','Early check-in',r.fecha_entrada,1,r.early_checkin_importe,r.early_checkin_importe,r.early_checkin_importe,r.moneda,'active',jsonb_build_object('auto_synced',true)) on conflict (reservation_id,source_key) where source_key is not null do update set unit_price=excluded.unit_price,subtotal=excluded.subtotal,total=excluded.total,status='active',currency=excluded.currency,updated_at=now() where public.hotel_folio_items.invoice_document_id is null; end if;
  if coalesce(r.late_checkout_importe,0)>0 then insert into public.hotel_folio_items(property_id,folio_id,reservation_id,room_id,source_type,source_key,description,service_date,quantity,unit_price,subtotal,total,currency,status,metadata) values(r.property_id,first_folio,r.id,r.habitacion_id,'service','legacy:late','Late check-out',r.fecha_salida,1,r.late_checkout_importe,r.late_checkout_importe,r.late_checkout_importe,r.moneda,'active',jsonb_build_object('auto_synced',true)) on conflict (reservation_id,source_key) where source_key is not null do update set unit_price=excluded.unit_price,subtotal=excluded.subtotal,total=excluded.total,status='active',currency=excluded.currency,updated_at=now() where public.hotel_folio_items.invoice_document_id is null; end if;
  if coalesce(r.extra,0)>0 then insert into public.hotel_folio_items(property_id,folio_id,reservation_id,room_id,source_type,source_key,description,service_date,quantity,unit_price,subtotal,total,currency,status,metadata) values(r.property_id,first_folio,r.id,r.habitacion_id,'extra','legacy:extra',coalesce(nullif(r.extra_descripcion,''),'Extra'),r.fecha_entrada,1,r.extra,r.extra,r.extra,r.moneda,'active',jsonb_build_object('auto_synced',true)) on conflict (reservation_id,source_key) where source_key is not null do update set description=excluded.description,unit_price=excluded.unit_price,subtotal=excluded.subtotal,total=excluded.total,status='active',currency=excluded.currency,updated_at=now() where public.hotel_folio_items.invoice_document_id is null; end if;
  if coalesce(r.descuento_importe,0)>0 then insert into public.hotel_folio_items(property_id,folio_id,reservation_id,room_id,source_type,source_key,description,service_date,quantity,unit_price,subtotal,total,currency,status,metadata) values(r.property_id,first_folio,r.id,r.habitacion_id,'discount','legacy:discount','Descuento de reserva',r.fecha_entrada,1,-r.descuento_importe,-r.descuento_importe,-r.descuento_importe,r.moneda,'active',jsonb_build_object('auto_synced',true)) on conflict (reservation_id,source_key) where source_key is not null do update set unit_price=excluded.unit_price,subtotal=excluded.subtotal,total=excluded.total,status='active',currency=excluded.currency,updated_at=now() where public.hotel_folio_items.invoice_document_id is null; end if;

  select coalesce(sum(total),0) into generated_total from public.hotel_folio_items where reservation_id=r.id and status='active' and source_key not like 'reservation:adjustment%';
  adjustment := coalesce(r.precio_total,0)-generated_total;
  if abs(adjustment)>.009 then
    if room_count>1 then
      select coalesce(sum(total),0) into lodging_total from public.hotel_folio_items where reservation_id=r.id and status='active' and source_type='lodging';
      if abs(lodging_total)>.009 then
        foreach rid in array room_ids loop
          select f.id into room_folio from public.hotel_folios f where f.reservation_id=r.id and f.room_id=rid and f.folio_type='room' limit 1;
          select coalesce(i.total,0) into room_lodging from public.hotel_folio_items i where i.reservation_id=r.id and i.source_key='lodging:'||rid::text limit 1;
          room_adjustment:=adjustment*(room_lodging/lodging_total);
          insert into public.hotel_folio_items(property_id,folio_id,reservation_id,room_id,source_type,source_key,description,detail,service_date,quantity,unit_price,subtotal,total,currency,status,metadata)
          values(r.property_id,room_folio,r.id,rid,'adjustment','reservation:adjustment:'||rid::text,'Ajuste de tarifa / reserva','Ajuste distribuido proporcionalmente entre las habitaciones para conciliar el total contractual.',r.fecha_entrada,1,room_adjustment,room_adjustment,room_adjustment,r.moneda,'active',jsonb_build_object('auto_synced',true))
          on conflict (reservation_id,source_key) where source_key is not null do update set unit_price=excluded.unit_price,subtotal=excluded.subtotal,total=excluded.total,status='active',currency=excluded.currency,updated_at=now() where public.hotel_folio_items.invoice_document_id is null;
        end loop;
      end if;
    else
      insert into public.hotel_folio_items(property_id,folio_id,reservation_id,room_id,source_type,source_key,description,detail,service_date,quantity,unit_price,subtotal,total,currency,status,metadata)
      values(r.property_id,first_folio,r.id,r.habitacion_id,'adjustment','reservation:adjustment','Ajuste de tarifa / reserva','Mantiene el folio conciliado con el total contractual de la reserva.',r.fecha_entrada,1,adjustment,adjustment,adjustment,r.moneda,'active',jsonb_build_object('auto_synced',true))
      on conflict (reservation_id,source_key) where source_key is not null do update set unit_price=excluded.unit_price,subtotal=excluded.subtotal,total=excluded.total,status='active',currency=excluded.currency,updated_at=now() where public.hotel_folio_items.invoice_document_id is null;
    end if;
  end if;
end;
$function$
;