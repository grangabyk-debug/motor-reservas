-- Shared Starter import: future individual reservations only, no new receipts.
CREATE OR REPLACE FUNCTION public.hl_import_validate_batch(p_batch_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_batch public.hotel_import_batches%rowtype;
  r public.hotel_import_rows%rowtype;
  v_norm jsonb;
  v_errors jsonb;
  v_warnings jsonb;
  v_action text;
  v_guest text;
  v_external text;
  v_source_key text;
  v_room_id bigint;
  v_room_capacity integer;
  v_checkin date;
  v_checkout date;
  v_pax integer;
  v_total numeric;
  v_paid numeric;
  v_currency text;
  v_hash text;
  v_duplicate_id bigint;
  c_total integer:=0;
  c_valid integer:=0;
  c_invalid integer:=0;
  c_duplicate integer:=0;
  c_skipped integer:=0;
  c_warning integer:=0;
begin
  select * into v_batch from public.hotel_import_batches where id=p_batch_id for update;
  if not found then raise exception using errcode='P0002',message='Lote de importación no encontrado.'; end if;
  if auth.uid() is null or not private.hl_operational_property_role(v_batch.property_id,array['owner','manager','admin']) or not private.property_has_module(v_batch.property_id,'core_pms') then raise exception using errcode='42501',message='No tenés permisos para validar esta importación.'; end if;
  if v_batch.status not in ('draft','validated','ready') or v_batch.imported_at is not null then raise exception using errcode='55000',message='El lote ya fue cerrado.'; end if;
  select count(*) into c_total from public.hotel_import_rows where batch_id=p_batch_id and property_id=v_batch.property_id;
  if c_total=0 then raise exception using errcode='22023',message='El lote no tiene filas.'; end if;
  if c_total>2500 then raise exception using errcode='54000',message='El lote supera 2500 filas. Dividí el archivo en partes.'; end if;

  for r in select * from public.hotel_import_rows where batch_id=p_batch_id and property_id=v_batch.property_id order by row_number loop
    v_norm:=coalesce(r.normalized_data,'{}'::jsonb);
    v_errors:='[]'::jsonb;
    v_warnings:='[]'::jsonb;
    v_action:='import';
    v_guest:=trim(coalesce(v_norm->>'guest_name',''));
    v_external:=nullif(trim(coalesce(v_norm->>'external_ref','')),'');
    v_source_key:=case when v_external is null then null else 'MIG:'||left(lower(regexp_replace(coalesce(v_batch.source_system,'import'),'[^a-zA-Z0-9_-]+','-','g')),40)||':'||left(v_external,160) end;
    v_room_id:=null;v_room_capacity:=null;v_checkin:=null;v_checkout:=null;v_pax:=1;v_total:=0;v_paid:=0;v_currency:=upper(coalesce(nullif(trim(v_norm->>'currency'),''),'ARS'));v_duplicate_id:=null;

    -- Cancelled and historical records are deliberately not recreated as live bookings.
    if lower(trim(coalesce(v_norm->>'status',''))) in ('cancelada','cancelado','cancelled','canceled','anulada','anulado','void','no_show','no show','noshow','finalizada','finalizado','checked out','checked_out','checked-out','completed') then
      update public.hotel_import_rows set row_hash=null,validation=jsonb_build_object('valid',true,'action','skip_past','errors','[]'::jsonb,'warnings',jsonb_build_array('Reserva cancelada, finalizada o no-show: omitida.')),import_status='skipped',updated_at=now() where id=r.id;
      c_skipped:=c_skipped+1;c_warning:=c_warning+1;continue;
    end if;
    if lower(trim(coalesce(v_norm->>'status',''))) not in ('','confirmada','confirmado','confirmed','booked','reservada','reserved','pendiente','pending','tentative','tentativa','tentativo') then v_errors:=v_errors||jsonb_build_array('Estado no compatible. Revisá la reserva antes de importar.');end if;
    if length(coalesce(v_external,''))>160 then v_errors:=v_errors||jsonb_build_array('Referencia externa demasiado larga.');end if;
    if v_guest='' then v_errors:=v_errors||jsonb_build_array('Falta el nombre del huésped.'); end if;
    begin v_room_id:=nullif(v_norm->>'room_id','')::bigint; exception when others then v_room_id:=null; end;
    if v_room_id is null then
      v_errors:=v_errors||jsonb_build_array('Falta mapear la habitación.');
    else
      select capacidad into v_room_capacity from public.habitaciones where id=v_room_id and property_id=v_batch.property_id and coalesce(activa,true)=true;
      if not found then v_errors:=v_errors||jsonb_build_array('La habitación mapeada no pertenece al hotel o está inactiva.'); end if;
    end if;

    begin
      if coalesce(v_norm->>'check_in','')~'^\d{4}-\d{2}-\d{2}$' then v_checkin:=(v_norm->>'check_in')::date; end if;
    exception when others then v_checkin:=null; end;
    begin
      if coalesce(v_norm->>'check_out','')~'^\d{4}-\d{2}-\d{2}$' then v_checkout:=(v_norm->>'check_out')::date; end if;
    exception when others then v_checkout:=null; end;
    if v_checkin is not null and v_checkout is not null and v_checkout>v_checkin and v_checkout<=private.hl_night_audit_local_date(v_batch.property_id) then
      update public.hotel_import_rows set row_hash=null,validation=jsonb_build_object('valid',true,'action','skip_past','errors','[]'::jsonb,'warnings',jsonb_build_array('Estadía histórica: omitida.')),import_status='skipped',updated_at=now() where id=r.id;
      c_skipped:=c_skipped+1;c_warning:=c_warning+1;continue;
    end if;
    if v_checkin is null then v_errors:=v_errors||jsonb_build_array('Fecha de entrada inválida. Usá AAAA-MM-DD.'); end if;
    if v_checkout is null then v_errors:=v_errors||jsonb_build_array('Fecha de salida inválida. Usá AAAA-MM-DD.'); end if;
    if v_checkin is not null and v_checkout is not null and v_checkout<=v_checkin then v_errors:=v_errors||jsonb_build_array('La salida debe ser posterior a la entrada.'); end if;

    begin v_pax:=greatest(1,coalesce(nullif(v_norm->>'pax','')::integer,1)); exception when others then v_pax:=1;v_errors:=v_errors||jsonb_build_array('Cantidad de huéspedes inválida.'); end;
    if v_room_capacity is not null and v_pax>v_room_capacity then v_warnings:=v_warnings||jsonb_build_array('La cantidad de huéspedes supera la capacidad configurada de la habitación.'); end if;
    begin v_total:=coalesce(nullif(v_norm->>'total','')::numeric,0); exception when others then v_total:=0;v_errors:=v_errors||jsonb_build_array('Total inválido.'); end;
    begin v_paid:=coalesce(nullif(v_norm->>'paid_amount','')::numeric,0); exception when others then v_paid:=0;v_errors:=v_errors||jsonb_build_array('Saldo/pago migrado inválido.'); end;
    if nullif(v_norm->>'total','') is null then v_errors:=v_errors||jsonb_build_array('Falta el total contratado (impuestos incluidos).');end if;
    if v_total::text in ('NaN','Infinity','-Infinity') or v_total<>round(v_total,2) then v_errors:=v_errors||jsonb_build_array('Total inválido o con más de dos decimales.');end if;
    if v_paid<>0 then v_errors:=v_errors||jsonb_build_array('Tiene pagos anteriores. Requiere conciliación manual; no se crearán cobros nuevos.');end if;
    if nullif(v_norm->>'nightly_rate','') is not null then begin if (v_norm->>'nightly_rate')::numeric<0 then raise exception 'invalid';end if; exception when others then v_errors:=v_errors||jsonb_build_array('Tarifa nocturna inválida.');end;end if;
    if nullif(v_norm->>'birth_date','') is not null then begin perform (v_norm->>'birth_date')::date;exception when others then v_errors:=v_errors||jsonb_build_array('Fecha de nacimiento inválida.');end;end if;
    if v_total<0 then v_errors:=v_errors||jsonb_build_array('El total no puede ser negativo.'); end if;
    if v_paid<0 then v_errors:=v_errors||jsonb_build_array('El pago migrado no puede ser negativo.'); end if;
    if v_paid>v_total and v_total>0 then v_warnings:=v_warnings||jsonb_build_array('El pago migrado supera el total de la reserva.'); end if;
    if v_currency not in ('ARS','USD') then v_errors:=v_errors||jsonb_build_array('Moneda inválida. Usá ARS o USD.'); end if;

    if v_checkin is not null and v_checkout is not null and v_checkout<=private.hl_night_audit_local_date(v_batch.property_id) then
      v_action:='skip_past';
      v_warnings:=v_warnings||jsonb_build_array('Estadía histórica: queda fuera de la importación operativa.');
    elsif v_checkin is not null and v_checkin<private.hl_night_audit_local_date(v_batch.property_id) then
      v_errors:=v_errors||jsonb_build_array('La estadía ya comenzó. Cargala manualmente para conciliar el estado actual.');
    end if;

    v_hash:=md5(lower(v_guest)||'|'||coalesce(v_checkin::text,'')||'|'||coalesce(v_checkout::text,'')||'|'||coalesce(v_room_id::text,'')||'|'||lower(coalesce(v_external,'')));
    if exists(select 1 from public.hotel_import_rows x where x.batch_id=p_batch_id and x.row_number<r.row_number and x.row_hash=v_hash) then
      v_action:='duplicate';
      v_warnings:=v_warnings||jsonb_build_array('Fila duplicada dentro del mismo archivo.');
    end if;

    if jsonb_array_length(v_errors)=0 and v_action='import' then
      if v_source_key is not null then
        select id into v_duplicate_id from public.reservas where property_id=v_batch.property_id and codigo_canal=v_source_key limit 1;
      end if;
      if v_duplicate_id is null and v_room_id is not null and v_checkin is not null and v_checkout is not null then
        select id into v_duplicate_id from public.reservas
        where property_id=v_batch.property_id and lower(trim(nombre_huesped))=lower(v_guest)
          and fecha_entrada=v_checkin and fecha_salida=v_checkout
          and (habitacion_id=v_room_id or v_room_id=any(habitaciones_ids))
          and lower(coalesce(estado,''))<>'cancelada' and not coalesce(no_show,false)
        limit 1;
      end if;
      if v_duplicate_id is not null then
        v_action:='duplicate';
        v_warnings:=v_warnings||jsonb_build_array('Ya existe una reserva equivalente en Habitación Llena.');
      end if;
    end if;

    if jsonb_array_length(v_errors)=0 and v_action='import' and v_room_id is not null and v_checkin is not null and v_checkout is not null then
      if exists(select 1 from public.reservas q where q.property_id=v_batch.property_id
        and lower(coalesce(q.estado,''))<>'cancelada' and not coalesce(q.no_show,false)
        and (q.habitacion_id=v_room_id or v_room_id=any(q.habitaciones_ids))
        and daterange(q.fecha_entrada,q.fecha_salida,'[)') && daterange(v_checkin,v_checkout,'[)')) then
        v_errors:=v_errors||jsonb_build_array('La habitación ya tiene ocupación en esas fechas.');
      end if;
    end if;

    if v_action='import' and jsonb_array_length(v_errors)=0 and exists(select 1 from public.hotel_import_rows x where x.batch_id=p_batch_id and x.property_id=v_batch.property_id and x.row_number<r.row_number and x.import_status='valid' and ((v_source_key is not null and x.validation->>'source_key'=v_source_key) or ((x.validation->>'room_id')::bigint=v_room_id and daterange((x.normalized_data->>'check_in')::date,(x.normalized_data->>'check_out')::date,'[)')&&daterange(v_checkin,v_checkout,'[)')))) then v_errors:=v_errors||jsonb_build_array('Referencia repetida o fechas superpuestas dentro del archivo.');end if;
    if jsonb_array_length(v_errors)>0 then v_action:='invalid'; end if;
    update public.hotel_import_rows set
      row_hash=v_hash,
      validation=jsonb_build_object('valid',jsonb_array_length(v_errors)=0,'action',v_action,'errors',v_errors,'warnings',v_warnings,'room_id',v_room_id,'source_key',v_source_key,'duplicate_reservation_id',v_duplicate_id),
      import_status=case v_action when 'invalid' then 'invalid' when 'duplicate' then 'duplicate' when 'skip_past' then 'skipped' else 'valid' end,
      updated_at=now()
    where id=r.id;
    if jsonb_array_length(v_warnings)>0 then c_warning:=c_warning+1; end if;
    if v_action='invalid' then c_invalid:=c_invalid+1;
    elsif v_action='duplicate' then c_duplicate:=c_duplicate+1;
    elsif v_action='skip_past' then c_skipped:=c_skipped+1;
    else c_valid:=c_valid+1; end if;
  end loop;

  update public.hotel_import_batches set status=case when c_invalid=0 then 'ready' else 'validated' end,
    stats=jsonb_build_object('total',c_total,'valid',c_valid,'invalid',c_invalid,'duplicates',c_duplicate,'skipped',c_skipped,'warning_rows',c_warning),
    validated_at=now(),updated_at=now()
  where id=p_batch_id;
  return jsonb_build_object('batch_id',p_batch_id,'total',c_total,'valid',c_valid,'invalid',c_invalid,'duplicates',c_duplicate,'skipped',c_skipped,'warning_rows',c_warning,'ready',c_invalid=0);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hl_import_commit_batch(p_batch_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_batch public.hotel_import_batches%rowtype;
  r public.hotel_import_rows%rowtype;
  v_norm jsonb;
  v_room_id bigint;
  v_lodging_id bigint;
  v_checkin date;
  v_checkout date;
  v_nights integer;
  v_total numeric;
  v_paid numeric;
  v_rate numeric;
  v_tax_cfg jsonb;
  v_net numeric;
  v_currency text;
  v_partner_id uuid;
  v_partner_name text;
  v_partner_kind text;
  v_source_key text;
  v_payments jsonb;
  v_res public.reservas%rowtype;
  v_imported integer:=0;
  v_duplicates integer:=0;
  v_paid_rows integer:=0;
  v_skipped integer:=0;
begin
  select * into v_batch from public.hotel_import_batches where id=p_batch_id for update;
  if not found then raise exception using errcode='P0002',message='Lote de importación no encontrado.'; end if;
  if auth.uid() is null or not private.hl_operational_property_role(v_batch.property_id,array['owner','manager','admin']) or not private.property_has_module(v_batch.property_id,'core_pms') then raise exception using errcode='42501',message='No tenés permisos para ejecutar esta importación.'; end if;
  if v_batch.status not in('ready','validated') or v_batch.validated_at is null then raise exception using errcode='55000',message='Validá el lote antes de importarlo.'; end if;
  if coalesce((v_batch.stats->>'invalid')::integer,0)>0 then raise exception using errcode='22023',message='La importación tiene filas inválidas. Corregilas antes de continuar.'; end if;
  if v_batch.imported_at is not null or v_batch.status='completed' then raise exception using errcode='55000',message='Este lote ya fue importado.'; end if;

  perform pg_advisory_xact_lock(hashtextextended('hl_import:'||v_batch.property_id::text,0));
  if not coalesce((public.hl_import_validate_batch(p_batch_id)->>'ready')::boolean,false) then raise exception using errcode='22023',message='Los datos cambiaron. Volvé a validar el archivo.';end if;
  perform set_config('app.hl_import_mode','on',true);
  update public.hotel_import_batches set status='importing',updated_at=now() where id=p_batch_id;

  for r in select * from public.hotel_import_rows where batch_id=p_batch_id and property_id=v_batch.property_id order by row_number loop
    if r.import_status in('duplicate','skipped') then
      if r.import_status='duplicate' then v_duplicates:=v_duplicates+1; else v_skipped:=v_skipped+1; end if;
      continue;
    end if;
    if r.import_status<>'valid' then raise exception using errcode='22023',message='El lote cambió después de validarse. Volvé a validarlo.'; end if;
    v_norm:=r.normalized_data;
    v_room_id:=(r.validation->>'room_id')::bigint;
    v_source_key:=nullif(r.validation->>'source_key','');
    if v_source_key is not null and exists(select 1 from public.reservas where property_id=v_batch.property_id and codigo_canal=v_source_key) then
      update public.hotel_import_rows set import_status='duplicate',validation=validation||jsonb_build_object('action','duplicate'),updated_at=now() where id=r.id;
      v_duplicates:=v_duplicates+1;
      continue;
    end if;
    select alojamiento_id into v_lodging_id from public.habitaciones where id=v_room_id and property_id=v_batch.property_id and coalesce(activa,true)=true;
    if not found then raise exception using errcode='23503',message='Una habitación dejó de estar disponible desde la validación.'; end if;
    v_checkin:=(v_norm->>'check_in')::date;v_checkout:=(v_norm->>'check_out')::date;v_nights:=greatest(1,v_checkout-v_checkin);
    v_total:=coalesce(nullif(v_norm->>'total','')::numeric,0);v_paid:=coalesce(nullif(v_norm->>'paid_amount','')::numeric,0);v_currency:=upper(coalesce(nullif(v_norm->>'currency',''),'ARS'));
    select coalesce(settings->'taxes','{}'::jsonb) into v_tax_cfg from public.property_settings where property_id=v_batch.property_id;
    v_tax_cfg:=coalesce(v_tax_cfg,'{}'::jsonb);
    v_net:=case when coalesce(nullif(v_tax_cfg->>'enabled','')::boolean,true) then v_total/(1+greatest(0,coalesce(nullif(v_tax_cfg->>'vat_rate','')::numeric,21))/100) else v_total end;
    v_rate:=round(v_net/v_nights,6);
    v_partner_id:=null;v_partner_name:=nullif(trim(coalesce(v_norm->>'partner_name','')),'');v_partner_kind:=case when lower(v_norm->>'partner_kind')='agency' then 'agency' else 'company' end;
    if v_partner_name is not null then
      perform pg_advisory_xact_lock(hashtextextended(v_batch.property_id::text||':partner:'||lower(v_partner_name),0));
      select id into v_partner_id from public.hotel_partners where property_id=v_batch.property_id and kind=v_partner_kind and lower(trim(name))=lower(v_partner_name) order by created_at limit 1;
      if v_partner_id is null then
        insert into public.hotel_partners(property_id,kind,name,contact_name,email,phone,notes)
        values(v_batch.property_id,v_partner_kind,v_partner_name,nullif(v_norm->>'partner_contact',''),nullif(v_norm->>'partner_email',''),nullif(v_norm->>'partner_phone',''),'Creado por Import Center') returning id into v_partner_id;
      end if;
    end if;
    if v_paid<>0 then raise exception using errcode='22023',message='El saldo anterior requiere conciliación.';end if;v_payments:='[]'::jsonb;
    v_res:=public.hl_create_reservation_atomic(
      jsonb_build_object(
        'property_id',v_batch.property_id,'user_id',auth.uid(),'alojamiento_id',v_lodging_id,'habitacion_id',v_room_id,'habitaciones_ids',jsonb_build_array(v_room_id),
        'fecha_entrada',v_checkin,'fecha_salida',v_checkout,'tipo_estadia','overnight','nombre_huesped',trim(v_norm->>'guest_name'),
        'email_huesped',nullif(v_norm->>'email',''),'telefono_huesped',nullif(v_norm->>'phone',''),'dni_huesped',nullif(v_norm->>'document_number',''),
        'direccion_huesped',nullif(v_norm->>'address',''),'provincia_estado_huesped',nullif(v_norm->>'province',''),'pais_huesped',nullif(v_norm->>'country',''),
        'cantidad_huespedes',greatest(1,coalesce(nullif(v_norm->>'pax','')::integer,1)),'canal_reserva',coalesce(nullif(v_norm->>'channel',''),'Migración'),
        'codigo_canal',v_source_key,'tarifa_noche',v_rate,'noches',v_nights,'subtotal',v_net,'precio_total',v_total,'moneda',v_currency,
        'notas',concat_ws(E'\n',nullif(v_norm->>'notes',''),'Migrado desde '||coalesce(v_batch.source_system,'PMS anterior')),
        'partner_id',v_partner_id,'medio_pago_preferido',nullif(v_norm->>'payment_method',''),'estado',case when lower(trim(v_norm->>'status')) in ('pendiente','pending','tentative','tentativa','tentativo') then 'pendiente' else 'confirmada' end,'no_show',false
      ),v_payments
    );
    if v_res.precio_total is distinct from v_total or v_res.moneda is distinct from v_currency or (select round(coalesce(sum(i.total),0),2) from public.hotel_folio_items i where i.property_id=v_batch.property_id and i.reservation_id=v_res.id and i.status='active') is distinct from v_total then raise exception using errcode='22023',message='El total contratado no coincide con el total guardado. Se revirtió el lote.';end if;
    update public.reservas set
      tipo_documento_huesped=nullif(v_norm->>'document_type',''),
      fecha_nacimiento_huesped=case when coalesce(v_norm->>'birth_date','')~'^\d{4}-\d{2}-\d{2}$' then (v_norm->>'birth_date')::date else null end,
      nacionalidad_huesped=nullif(v_norm->>'nationality',''),ciudad_huesped=nullif(v_norm->>'city',''),idioma_huesped=nullif(v_norm->>'language','')
    where id=v_res.id and property_id=v_batch.property_id;
    update public.hotel_import_rows set import_status='imported',imported_reservation_id=v_res.id,updated_at=now() where id=r.id;
    v_imported:=v_imported+1;if v_paid>0 then v_paid_rows:=v_paid_rows+1; end if;
  end loop;

  update public.hotel_import_batches set status='completed',imported_at=now(),imported_by=auth.uid(),updated_at=now(),
    stats=coalesce(stats,'{}'::jsonb)||jsonb_build_object('imported',v_imported,'duplicates',v_duplicates,'skipped',v_skipped,'payments_imported',v_paid_rows)
  where id=p_batch_id;

  update public.hotel_onboarding_projects set
    checklist=jsonb_set(coalesce(checklist,'{}'::jsonb),'{data}',coalesce(checklist->'data','{}'::jsonb)||jsonb_build_object('mapping',true,'future_reservations',true,'guests',v_imported>0,'balances',v_paid_rows>0),true),
    status=case when status='live' then status else 'importing' end,updated_by=auth.uid(),updated_at=now()
  where property_id=v_batch.property_id;

  return jsonb_build_object('batch_id',p_batch_id,'imported',v_imported,'duplicates',v_duplicates,'skipped',v_skipped,'payments_imported',v_paid_rows,'completed',true);
exception when others then
  update public.hotel_import_batches set status='failed',updated_at=now() where id=p_batch_id;
  raise;
end;
$function$
;
create or replace function public.hl_import_stage_batch(p_property_id uuid,p_source text,p_file text,p_mapping jsonb,p_rows jsonb)
returns uuid language plpgsql security definer set search_path='' as $fn$
declare v_id uuid;
begin
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','manager','admin']),false) or not coalesce(private.property_has_module(p_property_id,'core_pms'),false) then raise exception using errcode='42501',message='No tenés permisos para importar.';end if;
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 2500 or octet_length(p_rows::text)>5000000 then raise exception using errcode='22023',message='El archivo debe tener entre 1 y 2500 filas y no superar el tamaño permitido.';end if;
 if exists(select 1 from jsonb_array_elements(p_rows)x where jsonb_typeof(x->'normalized') is distinct from 'object') then raise exception using errcode='22023',message='Filas inválidas.';end if;
 insert into public.hotel_import_batches(property_id,entity_type,source_system,file_name,mapping,created_by) values(p_property_id,'reservations',left(coalesce(nullif(trim(p_source),''),'PMS anterior'),120),left(coalesce(p_file,'import.csv'),180),coalesce(p_mapping,'{}'),auth.uid()) returning id into v_id;
 insert into public.hotel_import_rows(batch_id,property_id,row_number,raw_data,normalized_data)
 select v_id,p_property_id,ord,'{}'::jsonb,x->'normalized' from jsonb_array_elements(p_rows) with ordinality r(x,ord);
 perform public.hl_import_validate_batch(v_id);
 return v_id;
end $fn$;
revoke insert on public.hotel_import_batches,public.hotel_import_rows from authenticated,anon;
revoke all on function public.hl_import_stage_batch(uuid,text,text,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.hl_import_stage_batch(uuid,text,text,jsonb,jsonb) to authenticated;
grant execute on function public.hl_import_validate_batch(uuid),public.hl_import_commit_batch(uuid) to authenticated;
-- Management-only read access to staged personal information.
drop policy if exists hotel_import_batches_select_access on public.hotel_import_batches;
drop policy if exists hotel_import_rows_select_access on public.hotel_import_rows;
create policy hotel_import_batches_select_access on public.hotel_import_batches for select to authenticated using(private.hl_operational_property_role(property_id,array['owner','manager','admin']));
create policy hotel_import_rows_select_access on public.hotel_import_rows for select to authenticated using(private.hl_operational_property_role(property_id,array['owner','manager','admin']));
