-- Channel visibility is not channel activation. Never replace an existing hotel's allowlist.
alter table public.hotel_channel_hubs alter column allowed_channels
  set default array['BDC','ABB','EXP','DDC','AGO','CTP','HWL','WEB','HOP','TRK','HPC','GHA']::text[];

-- Bookings made by the staging simulator require a closed hub and a separate
-- time-limited enrolment. This migration authorizes no specific bookings.
alter table private.hl_crs_trials drop constraint hl_crs_trials_reference_check;
alter table private.hl_crs_trials add constraint hl_crs_trials_reference_check
  check (reference ~ '^(ABB|EXP|AGO|CTP|HWL|WEB|HOP|TRK|HPC|GHA)-[0-9]{6,16}$');

create or replace function public.hl_import_crs_sandbox(p_property uuid, e jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp
as $$
declare
 h public.hotel_channel_hubs%rowtype;
 source_code text:=split_part(e->>'code','-',1); origin text:='Booking CRS';
 cid uuid; rid bigint; previous bigint; unit bigint; category uuid; label text; detail jsonb;
 code text := e->>'code'; rev text := e->>'revision'; action text := e->>'status';
 arrival date := (e->>'arrival')::date; departure date := (e->>'departure')::date;
 amount numeric := (e->>'amount')::numeric; guests int := (e->>'guests')::int;
 nights int := departure-arrival; nightly numeric; prev_status text; last_ts timestamptz;
begin
 if coalesce(code,'') !~ '^(OFL-[a-zA-Z0-9._-]{1,90}|(ABB|EXP|AGO|CTP|HWL|WEB|HOP|TRK|HPC|GHA)-[0-9]{6,16})$' or nullif(rev,'') is null or
    coalesce(action,'') not in ('new','modified','cancelled') or nullif(e->>'booking','') is null or
    (e->>'time')::timestamptz is null then raise exception 'invalid_revision'; end if;
 select * into strict h from public.hotel_channel_hubs where property_id=p_property and provider='channex'
   and mode='staging' and status='staging' and external_property_id=e->>'property' for update;
 if not coalesce(private.hl_catalog_access(p_property,'channel_manager') and private.hl_catalog_access(p_property,'core_pms'),false) then raise exception 'module_required'; end if;
 if source_code <> 'OFL' then
   if e->>'simulation' is distinct from source_code or
      not coalesce(source_code=any(h.allowed_channels),h.allowed_channels is null) or
      not private.hl_channel_ready(h.id,h.external_property_id) or
      not exists(select 1 from private.hl_crs_trials t where t.hub=h.id
        and t.external_property=h.external_property_id and t.reference=code and t.expires_at>now())
   then raise exception 'simulation_not_enrolled'; end if;
   origin:='Booking CRS · '||case source_code when 'ABB' then 'Airbnb' when 'EXP' then 'Expedia' when 'AGO' then 'Agoda'
     when 'CTP' then 'Trip.com (CTrip)'
     when 'HWL' then 'Hostelworld'
     when 'WEB' then 'WebBeds'
     when 'HOP' then 'Hopper'
     when 'TRK' then 'Traveloka'
     when 'HPC' then 'Hipcamp'
     when 'GHA' then 'Google Hotel Search'
   end||' QA';
 end if;
 insert into public.hotel_channel_connections(property_id,provider,status,mode,adapter,external_property_id)
 values(p_property,'Booking CRS Sandbox','sandbox','sandbox','channex',h.external_property_id)
 on conflict(property_id,provider) do nothing;
 select id into strict cid from public.hotel_channel_connections where property_id=p_property and provider='Booking CRS Sandbox'
   and mode='sandbox' and status='sandbox' and external_property_id=h.external_property_id;
 select reservation_id into rid from public.hotel_channel_inbox where property_id=p_property and connection_id=cid and provider_event_id=rev
   and status='processed' and external_reservation_id=code and payload->>'booking'=e->>'booking';
 if found then return jsonb_build_object('duplicate',true,'id',rid); end if;
 select reservation_id,(payload->>'time')::timestamptz into rid,last_ts from public.hotel_channel_inbox
 where connection_id=cid and property_id=p_property and external_reservation_id=code and status='processed'
   and payload->>'booking'=e->>'booking' order by (payload->>'time')::timestamptz desc limit 1;
 if rid is null and (action<>'new' or exists(select 1 from public.reservas where property_id=p_property and codigo_canal=code))
 then raise exception 'missing_or_duplicate'; end if;
 if rid is not null then
   select estado,habitacion_id into strict prev_status,previous from public.reservas
    where id=rid and property_id=p_property and codigo_canal=code and canal_reserva=origin
      and checkout_real_at is null and no_show is not true for update;
   if prev_status is distinct from 'confirmada' or action='new' or last_ts>(e->>'time')::timestamptz or
     exists(select 1 from public.pagos where reserva_id=rid and estado='confirmado') then raise exception 'manual_review'; end if;
 end if;
 perform set_config('app.hl_import_mode','on',true);
 if action='cancelled' then
   update public.reservas set estado='cancelada',cancelled_at=now(),cancellation_note='Cancelación de prueba vía Booking CRS'
     where id=rid and property_id=p_property;
 else
   if coalesce(nights,0) not between 1 and 365 or coalesce(guests,0)<1 or coalesce(amount,0)<=0 or nullif(trim(e->>'guest'),'') is null then raise exception 'invalid_stay'; end if;
   select t.id,t.name into strict category,label from public.hotel_channel_hub_mappings m
   join public.hotel_channel_hub_mappings r on r.hub_id=m.hub_id and r.property_id=m.property_id and r.local_key=m.local_key
   join public.hotel_room_types t on t.id::text=m.local_key and t.property_id=m.property_id
   where m.hub_id=h.id and m.property_id=p_property and m.entity_type='room_type' and m.external_id=e->>'room'
     and r.entity_type='rate_plan' and r.external_id=e->>'plan' and r.metadata->>'currency'=e->>'currency'
     and t.active and t.online_bookable and coalesce(t.adults,t.capacity)>=guests;
   unit:=private.hl_channel_pick_free_room(p_property,category,arrival,departure,rid,array[]::bigint[],previous);
   if unit is null then raise exception 'no_capacity'; end if;
   nightly:=round(amount/nights,2);
   detail:=jsonb_build_array(jsonb_build_object('habitacion_id',unit,'nombre',(select nombre from public.habitaciones where id=unit and property_id=p_property),
     'categoria_vendida',label,'categoria_asignada',label,'huespedes',guests,'tarifa_noche',nightly,'fecha_entrada',arrival,'fecha_salida',departure,
     'external_room_type_id',e->>'room','external_rate_plan_id',e->>'plan','channel_manager',true,'assignment_status','assigned'));
   if rid is null then
     insert into public.reservas(property_id,habitacion_id,nombre_huesped,fecha_entrada,fecha_salida,cantidad_huespedes,estado,notas,tarifa_noche,noches,precio_total,subtotal,moneda,iva_porcentaje,iva_importe,impuestos_desglosados,habitaciones_ids,habitaciones_detalle,servicios,canal_reserva,codigo_canal)
       values(p_property,unit,e->>'guest',arrival,departure,guests,'confirmada','[QA] '||origin||' · '||code,nightly,nights,amount,amount,e->>'currency',0,0,false,array[unit],detail,'[]',origin,code) returning id into rid;
   else
     update public.reservas set habitacion_id=unit,habitaciones_ids=array[unit],habitaciones_detalle=detail,nombre_huesped=e->>'guest',
       fecha_entrada=arrival,fecha_salida=departure,cantidad_huespedes=guests,tarifa_noche=nightly,noches=nights,precio_total=amount,subtotal=amount
       where property_id=p_property and id=rid and moneda=e->>'currency';
     if not found then raise exception 'currency_changed'; end if;
   end if;
 end if;
 insert into public.hotel_channel_inbox(property_id,connection_id,provider_event_id,event_type,external_reservation_id,channel_code,payload,status,reservation_id,processed_at)
 values(p_property,cid,rev,'booking_'||action,code,source_code,e-'guest','processed',rid,now());
 update public.hotel_channel_connections set last_sync_at=now() where id=cid and property_id=p_property;
 return jsonb_build_object('duplicate',false,'id',rid);
end $$;
revoke all on function public.hl_import_crs_sandbox(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.hl_import_crs_sandbox(uuid,jsonb) to service_role;
