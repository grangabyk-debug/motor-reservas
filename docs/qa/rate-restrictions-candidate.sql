create or replace function private.hl_rate_restriction_reason(p_property_id uuid,p_room_id bigint,p_start date,p_end date,p_sell_start date default null,p_check_arrival boolean default true)
returns text language sql stable security invoker set search_path=pg_catalog,public as $rule$
select case when p_end<=p_start then 'invalid'
 when coalesce(bool_or(stop_sell) filter(where stay_date>=coalesce(p_sell_start,p_start) and stay_date<p_end),false) then 'stop_sell'
 when p_check_arrival and coalesce(bool_or(closed_to_arrival) filter(where stay_date=p_start),false) then 'cta'
 when coalesce(max(min_stay) filter(where stay_date>=coalesce(p_sell_start,p_start) and stay_date<p_end),1)>p_end-p_start then 'min_stay'
 when coalesce(bool_or(closed_to_departure) filter(where stay_date=p_end),false) then 'ctd'
 else null end
from public.hotel_rate_calendar where property_id=p_property_id and habitacion_id=p_room_id and stay_date>=p_start and stay_date<=p_end
$rule$;
revoke all on function private.hl_rate_restriction_reason(uuid,bigint,date,date,date,boolean) from public,anon;
grant execute on function private.hl_rate_restriction_reason(uuid,bigint,date,date,date,boolean) to authenticated,service_role;
create or replace function private.hl_assert_rate_restrictions(p_property_id uuid,p_room_id bigint,p_start date,p_end date,p_sell_start date default null,p_check_arrival boolean default true)
returns void language plpgsql stable security invoker set search_path=pg_catalog,private as $rule$
declare v text;
begin
 v:=private.hl_rate_restriction_reason(p_property_id,p_room_id,p_start,p_end,p_sell_start,p_check_arrival);
 if v is not null then raise exception using errcode='P0001',message=case v when 'stop_sell' then 'Hay una restricción Stop Sell activa dentro de la estadía.' when 'cta' then 'La fecha de llegada está cerrada a arribos (CTA).' when 'ctd' then 'La fecha de salida está cerrada a partidas (CTD).' when 'min_stay' then 'No se cumple la estadía mínima del calendario.' else 'Rango de estadía inválido.' end; end if;
end $rule$;
revoke all on function private.hl_assert_rate_restrictions(uuid,bigint,date,date,date,boolean) from public,anon;
grant execute on function private.hl_assert_rate_restrictions(uuid,bigint,date,date,date,boolean) to authenticated,service_role;

CREATE OR REPLACE FUNCTION public.hl_public_booking_availability(p_slug text, p_check_in date, p_check_out date, p_guests integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  e public.hotel_booking_engines%rowtype;
  v_nights integer;
  v_contract jsonb;
  v_factor numeric;
  v_currency text;
  v_mode text;
  v_vat numeric;
  result jsonb;
begin
  select * into e
  from public.hotel_booking_engines
  where slug=lower(trim(p_slug)) and enabled=true;
  if not found then raise exception 'Motor no disponible'; end if;

  v_nights:=p_check_out-p_check_in;
  if p_check_in is null or p_check_out is null or v_nights<e.min_nights then raise exception 'Fechas inválidas'; end if;
  if p_check_in<current_date+e.min_advance_days then raise exception 'La fecha de entrada no está disponible'; end if;
  if p_check_in>current_date+e.max_advance_days then raise exception 'La fecha supera el máximo de anticipación'; end if;
  if coalesce(p_guests,1)<1 then raise exception 'Cantidad de huéspedes inválida'; end if;

  v_contract:=private.hl_property_pricing_contract(e.property_id);
  v_factor:=coalesce((v_contract->>'final_multiplier')::numeric,1);
  v_currency:=coalesce(v_contract->>'rate_currency','ARS');
  v_mode:=coalesce(v_contract->>'price_tax_mode','tax_included');
  v_vat:=coalesce((v_contract->>'vat_rate')::numeric,0);

  with available_units as (
    select h.id,
           coalesce(nullif(trim(h.tipo),''),'Habitación') room_type,
           coalesce(h.capacidad,1) capacity,
           nullif(trim(h.descripcion),'') description,
           private.hl_booking_room_beds(h) bed_options,
           round(sum(n.price),6) net_total
    from public.habitaciones h
    cross join lateral private.hl_calendar_room_nightly_pricing(
      e.property_id,h.id,p_check_in,p_check_out
    ) n
    where h.property_id=e.property_id
      and coalesce(h.activa,true)=true
      and coalesce(h.online_bookable,true)=true
      and coalesce(h.capacidad,1)>=coalesce(p_guests,1)
      and h.estado<>'mantenimiento'
      and coalesce(h.descripcion,'') not like '[QA-PLANNING-LOAD-%'
      and coalesce((e.room_type_rules->coalesce(nullif(trim(h.tipo),''),'Habitación')->>'enabled')::boolean,true)=true
      and not exists(
        select 1 from public.reservas r
        where r.property_id=e.property_id
          and coalesce(r.no_show,false)=false
          and coalesce(r.estado,'') not in ('cancelada','finalizada')
          and (r.habitacion_id=h.id or h.id=any(coalesce(r.habitaciones_ids,'{}'::bigint[])))
          and public.hl_reservation_room_start_date(r.habitaciones_detalle,h.id,r.fecha_entrada)<p_check_out
          and public.hl_reservation_room_effective_end_date(r.habitaciones_detalle,r.room_checkout_dates,h.id,r.fecha_salida)>p_check_in
      )
      and not exists(
        select 1 from public.bloqueos b
        where b.property_id=e.property_id and b.habitacion_id=h.id
          and b.fecha_desde<p_check_out and b.fecha_hasta>p_check_in
      )
      and private.hl_rate_restriction_reason(e.property_id,h.id,p_check_in,p_check_out) is null
    group by h.id,h.tipo,h.capacidad,h.descripcion
    having count(n.price)=v_nights and bool_and(n.price is not null)
  ),
  grouped as (
    select room_type,bed.rooming,min(net_total) net_total,max(capacity) capacity,count(*)::integer available_count,
           max(description) filter(where description is not null) description
    from available_units
    cross join lateral jsonb_array_elements(case when jsonb_array_length(bed_options)=0 then '[null]'::jsonb else bed_options end) bed(rooming)
    group by room_type,bed.rooming
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'key',room_type||':'||coalesce(rooming->>'matrimonial','unknown')||':'||coalesce(rooming->>'individual','unknown'),
    'rooming',rooming,
    'type',room_type,
    'price',round((net_total/v_nights)*v_factor,2),
    'net_price',round(net_total/v_nights,2),
    'final_price',round((net_total/v_nights)*v_factor,2),
    'total',round(net_total*v_factor,2),
    'net_total',round(net_total,2),
    'tax_amount',round(net_total*(v_factor-1),2),
    'vat_rate',v_vat,
    'price_tax_mode',v_mode,
    'tax_included',v_mode='tax_included',
    'capacity',capacity,
    'available_count',available_count,
    'description',description
  ) order by net_total,room_type,rooming),'[]'::jsonb)
    into result
  from grouped;

  return jsonb_build_object(
    'rooms',result,
    'nights',v_nights,
    'currency',v_currency,
    'pricing',v_contract
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.hl_public_booking_create(p_slug text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  e public.hotel_booking_engines%rowtype;
  h public.habitaciones%rowtype;
  r public.reservas%rowtype;
  cp public.hotel_cancellation_policies%rowtype;
  v public.hotel_vouchers%rowtype;
  v_in date; v_out date; v_guests integer; v_nights integer;
  v_total numeric; v_subtotal numeric; v_tax numeric:=0; v_regular_total numeric; v_nightly numeric;
  v_name text; v_email text; v_phone text; v_type text; v_request text; v_existing bigint; v_channel_code text; v_manage uuid;
  v_rooming jsonb; v_matrimonial integer; v_individual integer; v_policy_snapshot jsonb;
  v_voucher_slug text; v_voucher_snapshot jsonb; v_voucher_used integer:=0; v_currency text;
  v_contract jsonb; v_tax_enabled boolean:=false; v_tax_rate numeric:=0; v_applied_tax_rate numeric:=0;
begin
  select * into e from public.hotel_booking_engines where slug=lower(trim(p_slug)) and enabled=true;
  if not found then raise exception 'Motor no disponible'; end if;

  v_contract:=private.hl_property_pricing_contract(e.property_id);
  v_tax_enabled:=coalesce((v_contract->>'taxes_enabled')::boolean,false);
  v_tax_rate:=coalesce((v_contract->>'vat_rate')::numeric,0);

  select * into cp from public.hotel_cancellation_policies
  where property_id=e.property_id and active=true and visible_in_booking_engine=true and archived_at is null
  order by is_default desc,created_at asc,id asc limit 1;

  v_policy_snapshot:=jsonb_build_object(
    'id',cp.id,'code',cp.code,'name',cp.name,'description',case when cp.id is null then e.cancellation_policy else cp.description end,'policy_type',cp.policy_type,'language',cp.language,'currency',cp.currency,
    'cancellation_rules',cp.cancellation_rules,'no_show_rule',cp.no_show_rule,'early_checkout_rule',cp.early_checkout_rule,
    'prepayment_required',cp.prepayment_required,'prepayment_percent',cp.prepayment_percent,'captured_at',now(),'accepted_terms',coalesce(p_payload->'accepted_terms'='true'::jsonb,false),'accepted_at',case when p_payload->'accepted_terms'='true'::jsonb then now() else null end
  );

  v_request:=coalesce(nullif(trim(coalesce(p_payload->>'request_id','')),''),gen_random_uuid()::text);
  perform pg_advisory_xact_lock(hashtextextended(e.id::text||':'||v_request,0));

  select reservation_id,manage_token into v_existing,v_manage
  from public.hotel_public_booking_requests
  where engine_id=e.id and request_key=v_request;
  if found then
    select * into r from public.reservas where id=v_existing;
    return jsonb_build_object(
      'id',r.id,'numero_reserva',r.numero_reserva,'status',r.estado,'property_id',r.property_id,
      'room_type',coalesce((r.habitaciones_detalle->0->>'categoria_vendida'),'Habitación'),
      'rooming',coalesce(r.habitaciones_detalle->0->'rooming',jsonb_build_object('matrimonial',0,'individual',0)),
      'check_in',r.fecha_entrada,'check_out',r.fecha_salida,'nights',r.noches,'subtotal',r.subtotal,'total',r.precio_total,'currency',r.moneda,
      'manage_token',v_manage,'cancellation_policy',r.cancellation_policy_snapshot,'voucher',r.voucher_snapshot,'idempotent_replay',true
    );
  end if;

  v_in:=nullif(p_payload->>'check_in','')::date;
  v_out:=nullif(p_payload->>'check_out','')::date;
  v_guests:=greatest(1,coalesce(nullif(p_payload->>'guests','')::integer,1));
  v_name:=trim(coalesce(p_payload->>'name',''));
  v_email:=nullif(trim(coalesce(p_payload->>'email','')),'');
  v_phone:=nullif(trim(coalesce(p_payload->>'phone','')),'');
  v_type:=nullif(trim(coalesce(p_payload->>'room_type','')),'');
  v_voucher_slug:=nullif(lower(trim(coalesce(p_payload->>'voucher_slug',''))),'');
  v_matrimonial:=greatest(0,least(8,coalesce(nullif(p_payload->'rooming'->>'matrimonial','')::integer,0)));
  v_individual:=greatest(0,least(8,coalesce(nullif(p_payload->'rooming'->>'individual','')::integer,0)));
  v_rooming:=jsonb_build_object('matrimonial',v_matrimonial,'individual',v_individual);

  if v_name='' then raise exception 'Falta el nombre del huésped'; end if;
  if v_email is null then raise exception 'Falta el email del huésped'; end if;
  if v_type is null then raise exception 'Falta el tipo de habitación'; end if;
  if v_in is null or v_out is null then raise exception 'Faltan fechas'; end if;

  v_nights:=v_out-v_in;
  if v_nights<e.min_nights then raise exception 'Estadía mínima de % noche(s)',e.min_nights; end if;
  if v_in<current_date+e.min_advance_days or v_in>current_date+e.max_advance_days then raise exception 'Fecha de entrada no disponible'; end if;
  if coalesce((e.room_type_rules->v_type->>'enabled')::boolean,true)=false then raise exception 'Ese tipo de habitación no se vende online'; end if;

  if v_voucher_slug is not null then
    select * into v from public.hotel_vouchers
    where property_id=e.property_id and slug=v_voucher_slug and active=true
      and coalesce((visibility->>'booking_engine')::boolean,true)=true;
    if not found then raise exception 'Voucher no disponible'; end if;
    if v.stay_type<>'overnight' then raise exception 'Este voucher no genera una reserva con noches'; end if;
    if v.nights>0 and v_nights<>v.nights then raise exception 'Este voucher requiere % noche(s)',v.nights; end if;
    if v.validity_mode='limited' and (v_in<v.valid_from or (v_out-1)>v.valid_to) then raise exception 'Las fechas están fuera de la vigencia del voucher'; end if;
    if v.room_type is not null and trim(v.room_type)<>'' and lower(v_type)<>lower(trim(v.room_type)) then raise exception 'El voucher no aplica al tipo de habitación elegido'; end if;

    perform pg_advisory_xact_lock(hashtextextended('voucher:'||v.id::text,0));
    if v.inventory_mode='total' then
      select count(*)::integer into v_voucher_used from public.reservas x
      where x.voucher_id=v.id and coalesce(x.estado,'') not in ('cancelada','finalizada');
      if v_voucher_used>=coalesce(v.inventory_quantity,0) then raise exception 'El voucher está agotado'; end if;
    elsif v.inventory_mode='daily' then
      select count(*)::integer into v_voucher_used from public.reservas x
      where x.voucher_id=v.id and x.fecha_entrada=v_in and coalesce(x.estado,'') not in ('cancelada','finalizada');
      if v_voucher_used>=coalesce(v.inventory_quantity,0) then raise exception 'No queda inventario de voucher para esa fecha'; end if;
    end if;

    v_voucher_snapshot:=jsonb_build_object(
      'id',v.id,'name',v.name,'slug',v.slug,'description',v.description,'commercial_conditions',v.commercial_conditions,
      'price_mode',v.price_mode,'price',v.price,'currency',v.currency,'tax_included',v.tax_included,'tax_percent',v.tax_percent,
      'date_mode',v.date_mode,'stay_type',v.stay_type,'nights',v.nights,'room_type',v.room_type,
      'inventory_mode',v.inventory_mode,'inventory_quantity',v.inventory_quantity,'validity_mode',v.validity_mode,
      'valid_from',v.valid_from,'valid_to',v.valid_to,'captured_at',now()
    );
  end if;

  select h0.* into h
  from public.habitaciones h0
  where h0.property_id=e.property_id
    and coalesce(h0.activa,true)=true
    and coalesce(h0.online_bookable,true)=true
    and h0.estado<>'mantenimiento'
    and coalesce(h0.descripcion,'') not like '[QA-PLANNING-LOAD-%'
    and coalesce(h0.capacidad,1)>=v_guests
    and lower(coalesce(nullif(trim(h0.tipo),''),'Habitación'))=lower(v_type)
    and (case when coalesce((p_payload->>'bed_layout_unspecified')::boolean,false) then jsonb_array_length(private.hl_booking_room_beds(h0))=0 when v_matrimonial+v_individual>0 then private.hl_booking_room_beds(h0) @> jsonb_build_array(v_rooming) else true end)
    and not exists(
      select 1 from public.reservas x
      where x.property_id=e.property_id
        and coalesce(x.no_show,false)=false
        and coalesce(x.estado,'') not in ('cancelada','finalizada')
        and (x.habitacion_id=h0.id or h0.id=any(coalesce(x.habitaciones_ids,'{}'::bigint[])))
        and public.hl_reservation_room_start_date(x.habitaciones_detalle,h0.id,x.fecha_entrada)<v_out
        and public.hl_reservation_room_effective_end_date(x.habitaciones_detalle,x.room_checkout_dates,h0.id,x.fecha_salida)>v_in
    )
    and not exists(
      select 1 from public.bloqueos b
      where b.property_id=e.property_id and b.habitacion_id=h0.id
        and b.fecha_desde<v_out and b.fecha_hasta>v_in
    )
    and private.hl_rate_restriction_reason(e.property_id,h0.id,v_in,v_out) is null
    and not exists(select 1 from private.hl_calendar_room_nightly_pricing(e.property_id,h0.id,v_in,v_out) n where n.price is null)
  order by (select q.net_total from private.hl_calendar_room_pricing(e.property_id,h0.id,v_in,v_out) q),h0.id
  limit 1
  for update of h0;
  if not found then raise exception 'Ese tipo de habitación o configuración de camas acaba de dejar de estar disponible'; end if;
  if v_matrimonial+v_individual=0 and jsonb_array_length(private.hl_booking_room_beds(h))>0 then v_rooming:=private.hl_booking_room_beds(h)->0;end if;

  select q.net_total into v_regular_total
  from private.hl_calendar_room_pricing(e.property_id,h.id,v_in,v_out) q;

  if v_voucher_slug is null then
    v_subtotal:=round(v_regular_total,2);
    v_applied_tax_rate:=case when v_tax_enabled then v_tax_rate else 0 end;
    v_tax:=case when v_tax_enabled then round(v_subtotal*v_applied_tax_rate/100,2) else 0 end;
    v_total:=round(v_subtotal+v_tax,2);
    v_currency:=coalesce(v_contract->>'rate_currency','ARS');
  elsif v.price_mode='free' then
    v_subtotal:=0;v_total:=0;v_tax:=0;v_applied_tax_rate:=0;v_currency:=v.currency;
  elsif v.tax_included and v.tax_percent>0 then
    v_total:=round(v.price,2);
    v_subtotal:=round(v_total/(1+(v.tax_percent/100)),2);
    v_tax:=round(v_total-v_subtotal,2);
    v_applied_tax_rate:=v.tax_percent;
    v_currency:=v.currency;
  elsif not v.tax_included and v.tax_percent>0 then
    v_subtotal:=round(v.price,2);
    v_tax:=round(v_subtotal*(v.tax_percent/100),2);
    v_total:=round(v_subtotal+v_tax,2);
    v_applied_tax_rate:=v.tax_percent;
    v_currency:=v.currency;
  else
    v_subtotal:=round(v.price,2);v_total:=round(v.price,2);v_tax:=0;v_applied_tax_rate:=0;v_currency:=v.currency;
  end if;

  v_nightly:=case when v_nights>0 then round(v_subtotal/v_nights,6) else 0 end;
  v_channel_code:='motor:'||e.slug||':'||left(v_request,36);

  insert into public.reservas(
    property_id,habitacion_id,habitaciones_ids,habitaciones_detalle,nombre_huesped,email_huesped,telefono_huesped,
    fecha_entrada,fecha_salida,cantidad_huespedes,estado,tarifa_noche,noches,subtotal,
    precio_sin_impuestos_nacionales,iva_porcentaje,iva_importe,impuestos_desglosados,
    precio_total,moneda,canal_reserva,codigo_canal,tipo_estadia,notas,
    cancellation_policy_id,cancellation_policy_snapshot,voucher_id,voucher_snapshot
  ) values(
    e.property_id,h.id,array[h.id],
    jsonb_build_array(jsonb_build_object(
      'habitacion_id',h.id,
      'nombre',h.nombre,
      'categoria_asignada',coalesce(nullif(trim(h.tipo),''),'Habitación'),
      'categoria_vendida',v_type,
      'huespedes',v_guests,
      'tarifa_noche',v_nightly,
      'tarifa_fuente','calendar_room',
      'tarifa_manual',false,
      'rooming',v_rooming
    )),
    v_name,v_email,v_phone,v_in,v_out,v_guests,'confirmada',v_nightly,v_nights,v_subtotal,
    v_subtotal,v_applied_tax_rate,v_tax,v_applied_tax_rate>0,
    v_total,v_currency,'Motor web',v_channel_code,'overnight',
    case when v_voucher_slug is null then 'Reserva creada desde motor web' else 'Reserva creada desde motor web · Voucher '||v.name end,
    cp.id,v_policy_snapshot,case when v_voucher_slug is null then null else v.id end,v_voucher_snapshot
  ) returning * into r;

  insert into public.hotel_public_booking_requests(engine_id,request_key,reservation_id)
  values(e.id,v_request,r.id)
  returning manage_token into v_manage;

  return jsonb_build_object(
    'id',r.id,'numero_reserva',r.numero_reserva,'status',r.estado,'property_id',r.property_id,
    'room_type',v_type,'rooming',v_rooming,'check_in',r.fecha_entrada,'check_out',r.fecha_salida,'nights',r.noches,
    'regular_total',round(v_regular_total,2),'subtotal',r.subtotal,'tax_amount',r.iva_importe,
    'total',r.precio_total,'currency',r.moneda,'payment_mode',e.payment_mode,
    'deposit_percent',e.deposit_percent,'manage_token',v_manage,'cancellation_policy',v_policy_snapshot,
    'voucher',v_voucher_snapshot,'idempotent_replay',false
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.hl_public_booking_voucher_availability(p_slug text, p_voucher_slug text, p_check_in date, p_check_out date, p_guests integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  e public.hotel_booking_engines%rowtype; v public.hotel_vouchers%rowtype; v_nights integer; v_used integer:=0; v_subtotal numeric:=0; v_total numeric:=0; v_tax numeric:=0; result jsonb;
begin
  select * into e from public.hotel_booking_engines where slug=lower(trim(p_slug)) and enabled=true;
  if not found then raise exception 'Motor no disponible'; end if;
  select * into v from public.hotel_vouchers where property_id=e.property_id and slug=lower(trim(p_voucher_slug)) and active=true and coalesce((visibility->>'booking_engine')::boolean,true)=true;
  if not found then raise exception 'Voucher no disponible'; end if;
  if v.stay_type<>'overnight' then raise exception 'Este voucher no corresponde a una estadía con noches'; end if;
  v_nights:=p_check_out-p_check_in;
  if p_check_in is null or p_check_out is null or v_nights<1 then raise exception 'Fechas inválidas'; end if;
  if v.nights>0 and v_nights<>v.nights then raise exception 'Este voucher requiere % noche(s)',v.nights; end if;
  if p_check_in<current_date+e.min_advance_days or p_check_in>current_date+e.max_advance_days then raise exception 'La fecha de entrada no está disponible'; end if;
  if v.validity_mode='limited' and (p_check_in<v.valid_from or (p_check_out-1)>v.valid_to) then raise exception 'Las fechas están fuera de la vigencia del voucher'; end if;
  if coalesce(p_guests,1)<1 then raise exception 'Cantidad de huéspedes inválida'; end if;
  if v.inventory_mode='total' then select count(*)::integer into v_used from public.reservas r where r.voucher_id=v.id and coalesce(r.estado,'')<>'cancelada'; if v_used>=coalesce(v.inventory_quantity,0) then raise exception 'El voucher está agotado'; end if;
  elsif v.inventory_mode='daily' then select count(*)::integer into v_used from public.reservas r where r.voucher_id=v.id and r.fecha_entrada=p_check_in and coalesce(r.estado,'')<>'cancelada'; if v_used>=coalesce(v.inventory_quantity,0) then raise exception 'No queda inventario de voucher para esa fecha'; end if; end if;
  if v.price_mode='free' then v_subtotal:=0;v_total:=0;v_tax:=0;
  elsif v.tax_included and v.tax_percent>0 then v_total:=round(v.price,2);v_subtotal:=round(v_total/(1+(v.tax_percent/100)),2);v_tax:=round(v_total-v_subtotal,2);
  elsif not v.tax_included and v.tax_percent>0 then v_subtotal:=round(v.price,2);v_tax:=round(v_subtotal*(v.tax_percent/100),2);v_total:=round(v_subtotal+v_tax,2);
  else v_subtotal:=round(v.price,2);v_total:=round(v.price,2);v_tax:=0; end if;
  with available_units as (
    select h.id,coalesce(nullif(trim(h.tipo),''),'Habitación') room_type,coalesce(h.capacidad,1) capacity,nullif(trim(h.descripcion),'') description,
      (select sum(coalesce(rc.price,h.precio,0)) from generate_series(p_check_in,p_check_out-1,interval '1 day') g(day) left join public.hotel_rate_calendar rc on rc.property_id=e.property_id and rc.habitacion_id=h.id and rc.stay_date=g.day::date) regular_total
    from public.habitaciones h
    where h.property_id=e.property_id and coalesce(h.activa,true)=true and coalesce(h.online_bookable,true)=true and coalesce(h.capacidad,1)>=coalesce(p_guests,1) and h.estado<>'mantenimiento' and coalesce(h.descripcion,'') not like '[QA-PLANNING-LOAD-%'
      and coalesce((e.room_type_rules->coalesce(nullif(trim(h.tipo),''),'Habitación')->>'enabled')::boolean,true)=true
      and (v.room_type is null or trim(v.room_type)='' or lower(coalesce(nullif(trim(h.tipo),''),'Habitación'))=lower(trim(v.room_type)))
      and not exists(select 1 from public.reservas r where r.property_id=e.property_id and coalesce(r.no_show,false)=false and coalesce(r.estado,'')<>'cancelada' and (r.habitacion_id=h.id or h.id=any(coalesce(r.habitaciones_ids,'{}'::bigint[]))) and r.fecha_entrada<p_check_out and public.hl_reservation_room_end_date(r.room_checkout_dates,h.id,r.fecha_salida)>p_check_in)
      and not exists(select 1 from public.bloqueos b where b.property_id=e.property_id and b.habitacion_id=h.id and b.fecha_desde<p_check_out and b.fecha_hasta>p_check_in)
      and private.hl_rate_restriction_reason(e.property_id,h.id,p_check_in,p_check_out) is null
  ), grouped as (
    select room_type,min(regular_total) regular_total,max(capacity) capacity,count(*)::integer available_count,max(description) filter(where description is not null) description from available_units group by room_type
  )
  select coalesce(jsonb_agg(jsonb_build_object('key',room_type,'type',room_type,'price',case when v_nights>0 then round(v_total/v_nights,2) else v_total end,'total',v_total,'subtotal',v_subtotal,'tax_amount',v_tax,'regular_total',regular_total,'capacity',capacity,'available_count',available_count,'description',description) order by regular_total,room_type),'[]'::jsonb) into result from grouped;
  return jsonb_build_object('rooms',result,'nights',v_nights,'currency',v.currency,'voucher',jsonb_build_object('id',v.id,'name',v.name,'slug',v.slug,'description',v.description,'commercial_conditions',v.commercial_conditions,'price_mode',v.price_mode,'price',v.price,'currency',v.currency,'tax_included',v.tax_included,'tax_percent',v.tax_percent,'date_mode',v.date_mode,'stay_type',v.stay_type,'nights',v.nights,'room_type',v.room_type,'inventory_mode',v.inventory_mode,'inventory_quantity',v.inventory_quantity,'validity_mode',v.validity_mode,'valid_from',v.valid_from,'valid_to',v.valid_to));
end;
$function$;

CREATE OR REPLACE FUNCTION public.hl_add_room_to_reservation_atomic(p_reservation_id bigint, p_room jsonb)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare v_before public.reservas%rowtype; v_after public.reservas%rowtype; v_room public.habitaciones%rowtype; v_policy public.hotel_cancellation_policies%rowtype; v_room_id bigint; v_start date; v_end date; v_guests integer; v_rate numeric; v_nights integer; v_policy_id uuid; v_policy_snapshot jsonb; v_detail jsonb; v_details jsonb:='[]'::jsonb; v_existing jsonb; v_id bigint; v_new_start date; v_new_end date; v_added_net numeric; v_current_net numeric; v_new_net numeric; v_new_vat numeric; v_vat_rate numeric; v_total_rate numeric; v_quote jsonb; v_min_stay integer; v_cta boolean; v_ctd boolean; v_guest_profile_id uuid;
begin
 if auth.uid() is null then raise exception using errcode='42501',message='Tenés que iniciar sesión.'; end if; if p_room is null or jsonb_typeof(p_room)<>'object' then raise exception using errcode='22023',message='Datos de la habitación inválidos.'; end if; select * into v_before from public.reservas where id=p_reservation_id for update; if not found then raise exception using errcode='P0002',message='Reserva inexistente.'; end if; if not private.user_has_property_role(v_before.property_id,array['owner','admin','manager','reception']::text[]) then raise exception using errcode='42501',message='No tenés permisos para modificar esta reserva.'; end if; if v_before.estado in('cancelada','finalizada') or coalesce(v_before.no_show,false) then raise exception using errcode='P0001',message='Esta reserva ya no admite nuevas habitaciones.'; end if;
 if exists(select 1 from public.hotel_finance_documents d where d.property_id=v_before.property_id and d.reservation_id=v_before.id and coalesce(d.total,0)>0 and lower(coalesce(d.document_type,'')) not like '%proforma%' and lower(coalesce(d.document_type,'')) not like '%presupuesto%' and lower(coalesce(d.status,'')) not in('draft','borrador','cancelled','canceled','cancelada','anulado','anulada','void') and (d.issued_at is not null or lower(coalesce(d.status,'')) in('issued','emitida','emitido','sent','enviada','enviado','paid','pagada','pagado','final','fiscal'))) then raise exception using errcode='P0001',message='La reserva ya tiene un comprobante emitido. Rectificá el comprobante antes de sumar alojamiento.'; end if;
 v_room_id:=nullif(p_room->>'roomId','')::bigint; v_start:=nullif(p_room->>'start','')::date; v_end:=nullif(p_room->>'end','')::date; v_guests:=greatest(1,coalesce(nullif(p_room->>'guests','')::integer,1)); v_policy_id:=nullif(p_room->>'cancellationPolicyId','')::uuid; v_guest_profile_id:=nullif(p_room->>'guestProfileId','')::uuid; if v_room_id is null or v_start is null or v_end is null or v_end<=v_start then raise exception using errcode='22023',message='Elegí habitación, entrada y salida válidas.'; end if;
 if v_guest_profile_id is not null and not exists(
    select 1 from public.hotel_guest_profiles gp
    where gp.id=v_guest_profile_id
      and gp.property_id=v_before.property_id
      and gp.status='active'
      and gp.merged_into_id is null
  ) then raise exception using errcode='22023',message='El huésped frecuente seleccionado ya no está disponible.'; end if; select * into v_room from public.habitaciones where id=v_room_id and property_id=v_before.property_id and activa is distinct from false; if not found then raise exception using errcode='P0002',message='Habitación inexistente o inactiva.'; end if; if lower(coalesce(v_room.estado,'')) in('mantenimiento','fuera_servicio') then raise exception using errcode='P0001',message='La habitación seleccionada está fuera de servicio.'; end if; if v_guests>greatest(1,coalesce(v_room.capacidad,1)) then raise exception using errcode='22023',message='La cantidad de huéspedes supera la capacidad de la habitación.'; end if; if v_room_id=any(coalesce(v_before.habitaciones_ids,array[]::bigint[])||array[v_before.habitacion_id]) then raise exception using errcode='22023',message='Esa habitación ya forma parte de la reserva.'; end if;
 select * into v_policy from public.hotel_cancellation_policies where id=v_policy_id and property_id=v_before.property_id and active=true; if not found then raise exception using errcode='22023',message='Seleccioná una política de cancelación activa.'; end if; v_nights:=greatest(1,v_end-v_start); v_quote:=private.hl_room_addition_pricing_quote(v_before.id,v_room_id,v_start,v_end); v_rate:=greatest(0,coalesce((v_quote->>'reservation_booked_avg_rate')::numeric,0));
 perform private.hl_assert_rate_restrictions(v_before.property_id,v_room_id,v_start,v_end);
  perform pg_advisory_xact_lock(hashtextextended(v_before.property_id::text||':'||v_room_id::text,0)); if exists(select 1 from public.reservas r where r.property_id=v_before.property_id and r.id<>v_before.id and r.estado<>'cancelada' and coalesce(r.no_show,false)=false and v_room_id=any(coalesce(r.habitaciones_ids,array[]::bigint[])||array[r.habitacion_id]) and public.hl_reservation_room_start_date(r.habitaciones_detalle,v_room_id,r.fecha_entrada)<v_end and public.hl_reservation_room_effective_end_date(r.habitaciones_detalle,r.room_checkout_dates,v_room_id,r.fecha_salida)>v_start) then raise exception using errcode='23P01',message=format('La habitación %s está ocupada entre %s y %s.',coalesce(v_room.nombre,v_room_id::text),v_start,v_end); end if; if exists(select 1 from public.bloqueos b where b.property_id=v_before.property_id and b.habitacion_id=v_room_id and b.fecha_desde<v_end and b.fecha_hasta>v_start) then raise exception using errcode='23P01',message=format('La habitación %s tiene un bloqueo operativo en esas fechas.',coalesce(v_room.nombre,v_room_id::text)); end if;
 v_policy_snapshot:=jsonb_build_object('id',v_policy.id,'code',v_policy.code,'name',v_policy.name,'description',v_policy.description,'policy_type',v_policy.policy_type,'language',v_policy.language,'currency',v_policy.currency,'cancellation_rules',coalesce(v_policy.cancellation_rules,'[]'::jsonb),'no_show_rule',coalesce(v_policy.no_show_rule,jsonb_build_object('charge_type','none','value',0)),'early_checkout_rule',coalesce(v_policy.early_checkout_rule,jsonb_build_object('charge_type','none','value',0)),'prepayment_required',coalesce(v_policy.prepayment_required,false),'prepayment_percent',coalesce(v_policy.prepayment_percent,0),'captured_at',now());
 foreach v_id in array coalesce(v_before.habitaciones_ids,array[v_before.habitacion_id]::bigint[]) loop select e into v_existing from jsonb_array_elements(coalesce(v_before.habitaciones_detalle,'[]'::jsonb)) e where coalesce(e->>'habitacion_id','') ~ '^\d+$' and (e->>'habitacion_id')::bigint=v_id limit 1; if v_existing is null then select jsonb_build_object('habitacion_id',h.id,'nombre',h.nombre,'categoria_asignada',coalesce(h.tipo,'Habitación'),'categoria_vendida',coalesce(h.tipo,'Habitación'),'huespedes',case when h.id=v_before.habitacion_id then greatest(1,coalesce(v_before.cantidad_huespedes,1)) else 0 end,'tarifa_noche',case when h.id=v_before.habitacion_id then coalesce(v_before.tarifa_noche,h.precio,0) else coalesce(h.precio,0) end,'rooming',jsonb_build_object('matrimonial',0,'individual',0)) into v_existing from public.habitaciones h where h.id=v_id; end if; v_existing:=coalesce(v_existing,'{}'::jsonb)||jsonb_build_object('fecha_entrada',public.hl_reservation_room_start_date(v_before.habitaciones_detalle,v_id,v_before.fecha_entrada),'fecha_salida',public.hl_reservation_room_planned_end_date(v_before.habitaciones_detalle,v_id,v_before.fecha_salida)); v_details:=v_details||jsonb_build_array(v_existing); v_existing:=null; end loop;
 v_detail:=jsonb_build_object('habitacion_id',v_room_id,'nombre',v_room.nombre,'categoria_asignada',coalesce(v_room.tipo,'Habitación'),'categoria_vendida',coalesce(nullif(trim(p_room->>'soldAs'),''),v_room.tipo,'Habitación'),'huespedes',v_guests,'tarifa_noche',v_rate,'fecha_entrada',v_start,'fecha_salida',v_end,'titular_nombre',coalesce(nullif(trim(p_room->>'holderName'),''),v_before.nombre_huesped),'titular_telefono',nullif(trim(p_room->>'phone'),''),'titular_email',nullif(trim(p_room->>'email'),''),'titular_guest_profile_id',v_guest_profile_id,'canal_reserva',coalesce(nullif(trim(p_room->>'channel'),''),'Walk-in'),'codigo_canal',nullif(trim(p_room->>'voucher'),''),'cancellation_policy_id',v_policy.id,'cancellation_policy_snapshot',v_policy_snapshot,'notas',nullif(trim(p_room->>'notes'),''),'rooming',jsonb_build_object('matrimonial',greatest(0,coalesce(nullif(p_room->>'matrimonial','')::integer,0)),'individual',greatest(0,coalesce(nullif(p_room->>'individual','')::integer,0))),'tarifa_fuente','calendar_room','tarifa_manual',false,'tarifas_por_noche',coalesce(v_quote->'nightly_rates','[]'::jsonb),'tarifa_snapshot_at',now()); v_details:=v_details||jsonb_build_array(v_detail);
 select min(public.hl_reservation_room_start_date(v_details,x,v_before.fecha_entrada)),max(public.hl_reservation_room_planned_end_date(v_details,x,v_before.fecha_salida)) into v_new_start,v_new_end from unnest(coalesce(v_before.habitaciones_ids,array[v_before.habitacion_id]::bigint[])||array[v_room_id]) x; select coalesce(sum(coalesce(nullif(e->>'tarifa_noche','')::numeric,0)),0) into v_total_rate from jsonb_array_elements(v_details) e; v_added_net:=round(coalesce((v_quote->>'reservation_booked_total')::numeric,v_rate*v_nights),2); v_vat_rate:=case when coalesce(v_before.impuestos_desglosados,false) then greatest(0,coalesce(v_before.iva_porcentaje,0)) else 0 end; v_current_net:=greatest(0,case when coalesce(v_before.precio_sin_impuestos_nacionales,0)>0 then v_before.precio_sin_impuestos_nacionales when coalesce(v_before.impuestos_desglosados,false) then greatest(0,coalesce(v_before.precio_total,0)-coalesce(v_before.iva_importe,0)) when coalesce(v_before.precio_total,0)>0 then v_before.precio_total else coalesce(v_before.subtotal,0) end); v_new_net:=round(v_current_net+v_added_net,2); v_new_vat:=case when coalesce(v_before.impuestos_desglosados,false) then round(coalesce(v_before.iva_importe,0)+v_added_net*v_vat_rate/100,2) else 0 end;
 update public.reservas set habitaciones_ids=(select array_agg(distinct x order by x) from unnest(coalesce(v_before.habitaciones_ids,array[v_before.habitacion_id]::bigint[])||array[v_room_id]) x),habitaciones_detalle=v_details,fecha_entrada=v_new_start,fecha_salida=v_new_end,cantidad_huespedes=greatest(1,coalesce(v_before.cantidad_huespedes,1))+v_guests,tarifa_noche=v_total_rate,subtotal=v_new_net,precio_sin_impuestos_nacionales=v_new_net,iva_importe=v_new_vat,precio_total=round(v_new_net+v_new_vat,2) where id=v_before.id returning * into v_after;
 perform private.hl_materialize_added_room_guests(v_after.id,v_room_id,v_start,v_end,v_guests,coalesce(nullif(trim(p_room->>'holderName'),''),v_before.nombre_huesped),nullif(trim(p_room->>'phone'),''),nullif(trim(p_room->>'email'),''));
  if v_guest_profile_id is not null then
    update public.hotel_reservation_guests g
       set guest_profile_id=v_guest_profile_id
     where g.id=(
       select x.id
       from public.hotel_reservation_guests x
       where x.property_id=v_after.property_id
         and x.reservation_id=v_after.id
         and x.room_id=v_room_id
         and x.checked_out_at is null
       order by x.sort_order,x.created_at,x.id
       limit 1
     );
  end if;
 return v_after;
end $function$;

CREATE OR REPLACE FUNCTION public.hl_change_group_reservation_room_atomic(p_reserva_id bigint, p_from_room_id bigint, p_to_room_id bigint, p_reprice boolean DEFAULT false)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_before public.reservas%rowtype;
  v_after public.reservas%rowtype;
  v_target public.habitaciones%rowtype;
  v_source public.habitaciones%rowtype;
  v_source_detail jsonb;
  v_new_details jsonb;
  v_new_ids bigint[];
  v_start date;
  v_end date;
  v_nights integer;
  v_old_rate numeric := 0;
  v_new_rate numeric := 0;
  v_rate_delta numeric := 0;
  v_calendar_total numeric := 0;
  v_pricing_quote jsonb;
  v_total_rate numeric := 0;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_net numeric := 0;
  v_vat_rate numeric := 0;
  v_vat numeric := 0;
  v_total numeric := 0;
  v_operation_group uuid := gen_random_uuid();
begin
  if v_actor is null then
    raise exception using errcode='42501',message='Tenés que iniciar sesión.';
  end if;

  if p_from_room_id is null or p_to_room_id is null or p_from_room_id=p_to_room_id then
    raise exception using errcode='22023',message='Elegí una habitación de origen y otra de destino.';
  end if;

  select * into v_before
  from public.reservas
  where id=p_reserva_id
  for update;
  if not found then
    raise exception using errcode='P0002',message='Reserva inexistente.';
  end if;

  if not private.user_has_property_role(v_before.property_id,array['owner','admin','manager','reception']::text[]) then
    raise exception using errcode='42501',message='No tenés permisos para modificar esta reserva.';
  end if;

  if v_before.estado in ('cancelada','finalizada') or coalesce(v_before.no_show,false) then
    raise exception using errcode='P0001',message='Esta reserva ya no admite cambios de habitación.';
  end if;

  if coalesce(cardinality(v_before.habitaciones_ids),case when v_before.habitacion_id is null then 0 else 1 end)<=1 then
    raise exception using errcode='22023',message='Esta operación es para reservas con varias habitaciones.';
  end if;

  if not (p_from_room_id=any(coalesce(v_before.habitaciones_ids,array[]::bigint[])||array[v_before.habitacion_id])) then
    raise exception using errcode='22023',message='La habitación de origen no pertenece a esta reserva.';
  end if;

  if p_to_room_id=any(coalesce(v_before.habitaciones_ids,array[]::bigint[])||array[v_before.habitacion_id]) then
    raise exception using errcode='22023',message='La habitación de destino ya forma parte de esta reserva.';
  end if;

  if exists(
    select 1 from public.hotel_finance_documents d
    where d.property_id=v_before.property_id
      and d.reservation_id=v_before.id
      and coalesce(d.total,0)>0
      and lower(coalesce(d.document_type,'')) not like '%proforma%'
      and lower(coalesce(d.document_type,'')) not like '%presupuesto%'
      and lower(coalesce(d.status,'')) not in ('draft','borrador','cancelled','canceled','cancelada','anulado','anulada','void')
      and (d.issued_at is not null or lower(coalesce(d.status,'')) in ('issued','emitida','emitido','sent','enviada','enviado','paid','pagada','pagado','final','fiscal'))
  ) then
    raise exception using errcode='P0001',message='La reserva ya tiene un comprobante emitido. Rectificá el comprobante antes de cambiar la habitación.';
  end if;

  select e into v_source_detail
  from jsonb_array_elements(coalesce(v_before.habitaciones_detalle,'[]'::jsonb)) e
  where coalesce(e->>'habitacion_id','') ~ '^\d+$'
    and (e->>'habitacion_id')::bigint=p_from_room_id
  limit 1;
  if v_source_detail is null then
    raise exception using errcode='P0002',message='No encontramos el detalle de esa habitación dentro del grupo.';
  end if;

  if lower(coalesce(v_source_detail->>'movement_locked','false'))='true' then
    raise exception using errcode='P0001',message='Esta habitación tiene bloqueado el movimiento. Desbloqueala antes de reasignarla.';
  end if;

  if coalesce(v_before.room_checkout_dates,'{}'::jsonb) ? p_from_room_id::text then
    raise exception using errcode='P0001',message='La habitación ya fue liberada mediante check-out individual y no se puede reasignar.';
  end if;

  select * into v_source
  from public.habitaciones
  where id=p_from_room_id and property_id=v_before.property_id;

  select * into v_target
  from public.habitaciones
  where id=p_to_room_id and property_id=v_before.property_id and activa is distinct from false;
  if not found then
    raise exception using errcode='P0002',message='Habitación de destino inexistente o inactiva.';
  end if;
  if lower(coalesce(v_target.estado,'')) in ('mantenimiento','fuera_servicio') then
    raise exception using errcode='23P01',message='La habitación de destino está fuera de servicio.';
  end if;

  v_start:=public.hl_reservation_room_start_date(v_before.habitaciones_detalle,p_from_room_id,v_before.fecha_entrada);
  v_end:=public.hl_reservation_room_planned_end_date(v_before.habitaciones_detalle,p_from_room_id,v_before.fecha_salida);
  perform private.hl_assert_rate_restrictions(v_before.property_id,p_to_room_id,v_start,v_end);
  if v_start is null or v_end is null or v_end<=v_start then
    raise exception using errcode='22007',message='La habitación de origen no tiene una estadía válida.';
  end if;
  v_nights:=greatest(1,v_end-v_start);

  perform pg_advisory_xact_lock(hashtextextended(v_before.property_id::text||':'||least(p_from_room_id,p_to_room_id)::text,0));
  perform pg_advisory_xact_lock(hashtextextended(v_before.property_id::text||':'||greatest(p_from_room_id,p_to_room_id)::text,0));

  if exists(
    select 1
    from public.reservas r
    where r.property_id=v_before.property_id
      and r.id<>v_before.id
      and r.estado not in('cancelada','fusionada')
      and coalesce(r.no_show,false)=false
      and p_to_room_id=any(coalesce(r.habitaciones_ids,array[]::bigint[])||array[r.habitacion_id])
      and public.hl_reservation_room_start_date(r.habitaciones_detalle,p_to_room_id,r.fecha_entrada)<v_end
      and public.hl_reservation_room_effective_end_date(r.habitaciones_detalle,r.room_checkout_dates,p_to_room_id,r.fecha_salida)>v_start
  ) then
    raise exception using errcode='23P01',message=format('La habitación %s está ocupada durante parte de %s → %s.',coalesce(v_target.nombre,p_to_room_id::text),v_start,v_end);
  end if;

  if exists(
    select 1 from public.bloqueos b
    where b.property_id=v_before.property_id
      and b.habitacion_id=p_to_room_id
      and b.fecha_desde<v_end
      and b.fecha_hasta>v_start
  ) then
    raise exception using errcode='23P01',message=format('La habitación %s tiene un bloqueo operativo durante esas fechas.',coalesce(v_target.nombre,p_to_room_id::text));
  end if;

  if exists(
    select 1 from public.hotel_folios f
    where f.reservation_id=v_before.id
      and f.room_id=p_to_room_id
      and f.folio_type='room'
  ) then
    raise exception using errcode='23505',message='La reserva ya tiene un folio vinculado a la habitación de destino.';
  end if;

  v_old_rate:=greatest(0,coalesce(nullif(v_source_detail->>'tarifa_noche','')::numeric,v_source.precio,0));
  if coalesce(p_reprice,false) then
    v_pricing_quote:=private.hl_room_change_pricing_quote(v_before.id,p_from_room_id,p_to_room_id,v_start,v_end);
    v_new_rate:=coalesce((v_pricing_quote->>'target_booked_rate')::numeric,v_old_rate);
    v_rate_delta:=coalesce((v_pricing_quote->>'reservation_delta')::numeric,0);
  else
    v_new_rate:=v_old_rate;
    v_rate_delta:=0;
  end if;

  select coalesce(jsonb_agg(
    case
      when coalesce(d->>'habitacion_id','') ~ '^\d+$' and (d->>'habitacion_id')::bigint=p_from_room_id then
        d || jsonb_build_object(
          'habitacion_id',p_to_room_id,
          'nombre',v_target.nombre,
          'categoria_asignada',coalesce(nullif(trim(v_target.tipo),''),'Habitación'),
          'tarifa_noche',v_new_rate,
          'fecha_entrada',v_start,
          'fecha_salida',v_end
        )
      else d
    end
    order by ord
  ),'[]'::jsonb)
  into v_new_details
  from jsonb_array_elements(coalesce(v_before.habitaciones_detalle,'[]'::jsonb)) with ordinality as t(d,ord);

  select array_agg(case when x=p_from_room_id then p_to_room_id else x end order by ord)
  into v_new_ids
  from unnest(coalesce(v_before.habitaciones_ids,array[v_before.habitacion_id]::bigint[])) with ordinality as t(x,ord);

  select coalesce(sum(greatest(0,coalesce(nullif(e->>'tarifa_noche','')::numeric,0))),0)
  into v_total_rate
  from jsonb_array_elements(v_new_details) e
  where not (coalesce(v_before.room_checkout_dates,'{}'::jsonb) ? coalesce(e->>'habitacion_id',''));

  if coalesce(p_reprice,false) then
    v_subtotal:=greatest(0,coalesce(v_before.subtotal,0)+v_rate_delta);
    if lower(coalesce(v_before.descuento_tipo,'')) in ('percent','porcentaje','percentage') then
      v_discount:=round(v_subtotal*least(100,greatest(0,coalesce(v_before.descuento_valor,0)))/100,2);
    elsif lower(coalesce(v_before.descuento_tipo,'')) in ('amount','importe','fixed','fijo') then
      v_discount:=least(v_subtotal,greatest(0,coalesce(v_before.descuento_importe,v_before.descuento_valor,0)));
    else
      v_discount:=least(v_subtotal,greatest(0,coalesce(v_before.descuento_importe,0)));
    end if;
    v_net:=round(greatest(0,v_subtotal-v_discount),2);
    v_vat_rate:=case when coalesce(v_before.impuestos_desglosados,false) then greatest(0,coalesce(v_before.iva_porcentaje,0)) else 0 end;
    v_vat:=case when coalesce(v_before.impuestos_desglosados,false) then round(v_net*v_vat_rate/100,2) else 0 end;
    v_total:=round(v_net+v_vat,2);
  else
    v_subtotal:=v_before.subtotal;
    v_discount:=v_before.descuento_importe;
    v_net:=coalesce(v_before.precio_sin_impuestos_nacionales,case when coalesce(v_before.impuestos_desglosados,false) then greatest(0,coalesce(v_before.precio_total,0)-coalesce(v_before.iva_importe,0)) else v_before.precio_total end);
    v_vat:=coalesce(v_before.iva_importe,0);
    v_total:=v_before.precio_total;
  end if;

  update public.hotel_folios
  set room_id=p_to_room_id,
      label='Habitación '||coalesce(v_target.nombre,p_to_room_id::text),
      updated_at=now()
  where property_id=v_before.property_id
    and reservation_id=v_before.id
    and room_id=p_from_room_id
    and folio_type='room';

  update public.hotel_folio_items
  set room_id=p_to_room_id,
      source_key=case when source_type='lodging' and source_key='lodging:'||p_from_room_id::text then 'lodging:'||p_to_room_id::text else source_key end,
      updated_at=now()
  where property_id=v_before.property_id
    and reservation_id=v_before.id
    and room_id=p_from_room_id
    and invoice_document_id is null;

  update public.hotel_reservation_guests
  set room_id=p_to_room_id,updated_at=now()
  where property_id=v_before.property_id
    and reservation_id=v_before.id
    and room_id=p_from_room_id
    and checked_out_at is null;

  update public.hotel_group_rooming
  set room_id=p_to_room_id,updated_at=now()
  where property_id=v_before.property_id
    and reservation_id=v_before.id
    and room_id=p_from_room_id;

  update public.reservas
  set habitacion_id=case when habitacion_id=p_from_room_id then p_to_room_id else habitacion_id end,
      alojamiento_id=case when habitacion_id=p_from_room_id then coalesce(v_target.alojamiento_id,alojamiento_id) else alojamiento_id end,
      habitaciones_ids=v_new_ids,
      habitaciones_detalle=v_new_details,
      tarifa_noche=v_total_rate,
      subtotal=case when p_reprice then v_subtotal else subtotal end,
      descuento_importe=case when p_reprice then v_discount else descuento_importe end,
      precio_sin_impuestos_nacionales=case when p_reprice then v_net else precio_sin_impuestos_nacionales end,
      iva_importe=case when p_reprice then v_vat else iva_importe end,
      precio_total=case when p_reprice then v_total else precio_total end,
      precio_total_usd=case when p_reprice and coalesce(tipo_cambio,0)>0 then round(v_total/tipo_cambio,2) else precio_total_usd end
  where id=v_before.id
  returning * into v_after;

  perform private.hl_sync_reservation_folios_internal(v_after.id);

  insert into public.hotel_reservation_events(
    property_id,reservation_id,event_type,title,detail,payload,actor_user_id,actor_name
  ) values (
    v_before.property_id,
    v_before.id,
    'room',
    case when (select count(*) from unnest(v_new_ids) x where not (coalesce(v_before.room_checkout_dates,'{}'::jsonb) ? x::text))<=1 then 'Cambio de habitación del tramo activo' else 'Cambio de habitación en reserva grupal' end,
    format('Habitación %s → %s · %s → %s%s',coalesce(v_source.nombre,p_from_room_id::text),coalesce(v_target.nombre,p_to_room_id::text),v_start,v_end,case when p_reprice then format(' · tarifa %s → %s',v_old_rate,v_new_rate) else ' · tarifa original mantenida' end),
    jsonb_build_object(
      'group_room_move',true,
      'from_room_id',p_from_room_id,
      'to_room_id',p_to_room_id,
      'before_room_name',coalesce(v_source.nombre,p_from_room_id::text),
      'after_room_name',coalesce(v_target.nombre,p_to_room_id::text),
      'before_category',v_source.tipo,
      'after_category',v_target.tipo,
      'before_rate',v_old_rate,
      'after_rate',v_new_rate,
      'reprice',coalesce(p_reprice,false),
      'room_start',v_start,
      'room_end',v_end
    ),
    v_actor,
    null
  );

  insert into public.hotel_planning_operation_log(
    operation_group,property_id,action,reservation_id,before_state,after_state,meta,created_by
  ) values (
    v_operation_group,v_before.property_id,'change_room',v_before.id,
    private.hl_planning_reservation_state(v_before),private.hl_planning_reservation_state(v_after),
    jsonb_build_object('group_room_move',true,'from_room_id',p_from_room_id,'to_room_id',p_to_room_id,'from_room_name',v_source.nombre,'to_room_name',v_target.nombre,'reprice',coalesce(p_reprice,false),'old_rate',v_old_rate,'new_rate',v_new_rate,'room_start',v_start,'room_end',v_end),
    v_actor
  );

  return v_after;
end;
$function$;

CREATE OR REPLACE FUNCTION public.hl_extend_reservation_room_atomic(p_reserva_id bigint, p_room_id bigint, p_new_end date)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v public.reservas%rowtype;
  v_room public.habitaciones%rowtype;
  v_detail jsonb;
  v_old_start date;
  v_old_end date;
  v_old_rate numeric;
  v_old_nights integer;
  v_new_nights integer;
  v_extra_nights integer;
  v_extra_net numeric;
  v_extra_avg numeric;
  v_new_room_total numeric;
  v_new_avg numeric;
  v_details jsonb;
  v_new_global_end date;
  v_new_net numeric;
  v_vat numeric;
  v_total numeric;
  v_total_rate numeric;
  v_guest_rows integer:=0;
begin
  if auth.uid() is null then raise exception using errcode='42501',message='Tenés que iniciar sesión.'; end if;
  select * into v from public.reservas where id=p_reserva_id for update;
  if not found then raise exception using errcode='P0002',message='Reserva inexistente.'; end if;
  if not private.user_has_property_role(v.property_id,array['owner','admin','manager','reception']::text[]) then raise exception using errcode='42501',message='No tenés permisos para extender esta habitación.'; end if;
  if v.estado in('cancelada','finalizada','fusionada') or coalesce(v.no_show,false) then raise exception using errcode='P0001',message='La reserva ya no admite extensiones.'; end if;
  if not(p_room_id=any(coalesce(v.habitaciones_ids,array[]::bigint[])||array[v.habitacion_id])) then raise exception using errcode='22023',message='La habitación no pertenece a la reserva.'; end if;
  if exists(select 1 from public.hotel_finance_documents d where d.property_id=v.property_id and d.reservation_id=v.id and coalesce(d.total,0)>0 and lower(coalesce(d.status,'')) not in('draft','borrador','cancelled','canceled','cancelada','anulado','anulada','void') and d.issued_at is not null) then raise exception using errcode='P0001',message='La reserva tiene comprobantes emitidos. Rectificá la facturación antes de extenderla.'; end if;

  select * into v_room from public.habitaciones where id=p_room_id and property_id=v.property_id and activa is distinct from false;
  if not found then raise exception using errcode='P0002',message='Habitación inexistente.'; end if;
  v_old_start:=public.hl_reservation_room_start_date(v.habitaciones_detalle,p_room_id,v.fecha_entrada);
  v_old_end:=public.hl_reservation_room_planned_end_date(v.habitaciones_detalle,p_room_id,v.fecha_salida);
  if p_new_end is null or p_new_end<=v_old_end then raise exception using errcode='22023',message='La nueva salida debe ser posterior a la salida actual de la habitación.'; end if;

  if exists(select 1 from public.reservas r where r.property_id=v.property_id and r.id<>v.id and r.estado not in('cancelada','fusionada') and coalesce(r.no_show,false)=false and p_room_id=any(coalesce(r.habitaciones_ids,array[]::bigint[])||array[r.habitacion_id]) and public.hl_reservation_room_start_date(r.habitaciones_detalle,p_room_id,r.fecha_entrada)<p_new_end and public.hl_reservation_room_effective_end_date(r.habitaciones_detalle,r.room_checkout_dates,p_room_id,r.fecha_salida)>v_old_end) then raise exception using errcode='23P01',message=format('La habitación %s no está disponible para toda la extensión.',coalesce(v_room.nombre,p_room_id::text)); end if;
  if exists(select 1 from public.bloqueos b where b.property_id=v.property_id and b.habitacion_id=p_room_id and b.fecha_desde<p_new_end and b.fecha_hasta>v_old_end) then raise exception using errcode='23P01',message=format('La habitación %s tiene un bloqueo durante la extensión.',coalesce(v_room.nombre,p_room_id::text)); end if;

  perform private.hl_assert_rate_restrictions(v.property_id,p_room_id,v_old_start,p_new_end,v_old_end,false);
  perform private.hl_prepare_checkout_maintenance_ack(p_reserva_id,p_room_id,p_new_end);

  select q.nights,q.net_total,q.avg_rate into v_extra_nights,v_extra_net,v_extra_avg from private.hl_calendar_room_pricing(v.property_id,p_room_id,v_old_end,p_new_end) q;
  select e into v_detail from jsonb_array_elements(coalesce(v.habitaciones_detalle,'[]'::jsonb)) e where coalesce(e->>'habitacion_id','')~'^\d+$' and (e->>'habitacion_id')::bigint=p_room_id order by coalesce(nullif(e->>'fecha_salida','')::date,v.fecha_salida) desc limit 1;
  v_old_rate:=greatest(0,coalesce(nullif(v_detail->>'tarifa_noche','')::numeric,v.tarifa_noche,v_room.precio,0));
  v_old_nights:=greatest(1,v_old_end-v_old_start);
  v_new_nights:=greatest(1,p_new_end-v_old_start);
  v_new_room_total:=round(v_old_rate*v_old_nights+v_extra_net,2);
  v_new_avg:=round(v_new_room_total/v_new_nights,6);

  select coalesce(jsonb_agg(case when ord=target_ord then e||jsonb_build_object('fecha_salida',p_new_end,'noches',v_new_nights,'tarifa_noche',v_new_avg,'extension_from',v_old_end,'extension_nights',v_extra_nights,'extension_rate_net',v_extra_avg,'extension_net_total',v_extra_net,'rate_segments',coalesce(e->'rate_segments','[]'::jsonb)||jsonb_build_array(jsonb_build_object('kind','extension','from',v_old_end,'to',p_new_end,'nights',v_extra_nights,'avg_rate_net',v_extra_avg,'net_total',v_extra_net))) else e end order by ord),'[]'::jsonb) into v_details
  from (
    select e,ord,max(ord) filter(where coalesce(e->>'habitacion_id','')~'^\d+$' and (e->>'habitacion_id')::bigint=p_room_id) over() target_ord
    from jsonb_array_elements(coalesce((select habitaciones_detalle from public.reservas where id=v.id),'[]'::jsonb)) with ordinality t(e,ord)
  ) q;

  select coalesce(sum(case when coalesce(e->>'segment_role','') in('previous_room','cancelled_room') then 0 else greatest(0,coalesce(nullif(e->>'tarifa_noche','')::numeric,0)) end),0) into v_total_rate from jsonb_array_elements(v_details) e;
  v_new_global_end:=greatest(v.fecha_salida,p_new_end);
  v_new_net:=round(coalesce(v.precio_sin_impuestos_nacionales,v.subtotal,v.precio_total,0)+v_extra_net,2);
  v_vat:=case when coalesce(v.impuestos_desglosados,false) then round(v_new_net*greatest(0,coalesce(v.iva_porcentaje,0))/100,2) else 0 end;
  v_total:=round(v_new_net+v_vat,2);
  update public.reservas set habitaciones_detalle=v_details,fecha_salida=v_new_global_end,tarifa_noche=v_total_rate,subtotal=v_new_net,precio_sin_impuestos_nacionales=v_new_net,iva_importe=v_vat,precio_total=v_total,precio_total_usd=case when coalesce(tipo_cambio,0)>0 then round(v_total/tipo_cambio,2) else precio_total_usd end where id=v.id returning * into v;
  update public.hotel_reservation_guests
  set stay_to=p_new_end,updated_at=now()
  where property_id=v.property_id and reservation_id=v.id and room_id=p_room_id and checked_out_at is null
    and (stay_to is null or stay_to>=v_old_end);
  get diagnostics v_guest_rows=row_count;
  perform private.hl_sync_reservation_folios_internal(v.id);
  insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id) values(v.property_id,v.id,'room_extension','Extensión de habitación',format('Hab. %s · %s → %s · %s noche(s) nuevas con tarifa vigente',coalesce(v_room.nombre,p_room_id::text),v_old_end,p_new_end,v_extra_nights),jsonb_build_object('room_id',p_room_id,'old_end',v_old_end,'new_end',p_new_end,'extra_nights',v_extra_nights,'extra_net',v_extra_net,'extra_avg_rate',v_extra_avg,'guest_rows_extended',v_guest_rows),auth.uid());
  return v;
end;
$function$;

CREATE OR REPLACE FUNCTION public.hl_enforce_rate_calendar_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_nights integer; v_min_stay integer; v_cta boolean; v_ctd boolean; v_ops jsonb:='{}'::jsonb; v_arrival time:='14:00'; v_cutoff time:='05:00'; v_business_date date; v_inventory_end date; v_start_date date; v_end_date date;
begin
 if new.habitacion_id is null or new.property_id is null or new.fecha_entrada is null or new.fecha_salida is null then return new; end if; if new.estado='cancelada' or coalesce(new.no_show,false) then return new; end if; v_start_date:=public.hl_reservation_room_start_date(new.habitaciones_detalle,new.habitacion_id,new.fecha_entrada); v_end_date:=public.hl_reservation_room_planned_end_date(new.habitaciones_detalle,new.habitacion_id,new.fecha_salida);
 if tg_op='UPDATE' and new.habitacion_id is not distinct from old.habitacion_id and v_start_date is not distinct from public.hl_reservation_room_start_date(old.habitaciones_detalle,old.habitacion_id,old.fecha_entrada) and v_end_date is not distinct from public.hl_reservation_room_planned_end_date(old.habitaciones_detalle,old.habitacion_id,old.fecha_salida) and coalesce(new.tipo_estadia,'overnight') is not distinct from coalesce(old.tipo_estadia,'overnight') and new.hora_llegada_estimada is not distinct from old.hora_llegada_estimada then return new; end if;
 select coalesce(operational_settings,'{}'::jsonb) into v_ops from public.hotel_os_settings where property_id=new.property_id; v_ops:=coalesce(v_ops,'{}'::jsonb); v_arrival:=private.hl_safe_time(new.hora_llegada_estimada,private.hl_safe_time(v_ops->>'checkin_time','14:00'::time)); v_cutoff:=private.hl_safe_time(v_ops->>'business_day_cutoff','05:00'::time); v_business_date:=case when coalesce(new.tipo_estadia,'overnight')='overnight' and v_arrival<v_cutoff then v_start_date-1 else v_start_date end;
 if coalesce(new.tipo_estadia,'overnight')='day_use' then if exists(select 1 from public.hotel_rate_calendar rc where rc.property_id=new.property_id and rc.habitacion_id=new.habitacion_id and rc.stay_date=v_start_date and rc.stop_sell=true) then raise exception using errcode='P0001',message='Hay una restricción Stop Sell activa para ese Day Use.'; end if; select coalesce(closed_to_arrival,false) into v_cta from public.hotel_rate_calendar where property_id=new.property_id and habitacion_id=new.habitacion_id and stay_date=v_start_date; if coalesce(v_cta,false) then raise exception using errcode='P0001',message='La fecha está cerrada a arribos (CTA).'; end if; return new; end if;
 if tg_op='UPDATE' and new.habitacion_id is not distinct from old.habitacion_id and v_start_date is not distinct from public.hl_reservation_room_start_date(old.habitaciones_detalle,old.habitacion_id,old.fecha_entrada) and v_end_date>public.hl_reservation_room_planned_end_date(old.habitaciones_detalle,old.habitacion_id,old.fecha_salida) then
  perform private.hl_assert_rate_restrictions(new.property_id,new.habitacion_id,v_business_date,v_end_date,public.hl_reservation_room_planned_end_date(old.habitaciones_detalle,old.habitacion_id,old.fecha_salida),false);
 else
  perform private.hl_assert_rate_restrictions(new.property_id,new.habitacion_id,v_business_date,v_end_date);
 end if;
 return new;
end $function$;
