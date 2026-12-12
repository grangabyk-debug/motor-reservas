-- Real bed inventory: room override, then category default. Unknown layouts never promise a bed type.
alter table public.hotel_room_types add column if not exists bed_configuration text;
create or replace function private.hl_booking_bed_options(p_config text,p_capacity integer)
returns jsonb language plpgsql immutable set search_path='' as $$
declare option_text text; part text; matches text[]; m integer; i integer; n integer; valid boolean; options jsonb:='[]'::jsonb; item jsonb;
begin
 if coalesce(p_capacity,0)<1 or nullif(trim(p_config),'') is null then return options;end if;
 foreach option_text in array string_to_array(lower(trim(p_config)),'|') loop
  m:=0;i:=0;valid:=true;
  if trim(option_text) in ('twins','twin','individual','individuales','singles') then
    i:=p_capacity;
  else
   foreach part in array string_to_array(option_text,'+') loop
    matches:=regexp_match(trim(part),'^([0-9]{1,2})?[[:space:]]*(?:camas?[[:space:]]*)?(matrimonial(?:es)?|mat|doble(?:s)?|queen(?:s)?|king(?:s)?|individual(?:es)?|twin(?:s)?|single(?:s)?)$');
    if matches is null then valid:=false;exit;end if;
    n:=coalesce(matches[1]::integer,1);
    if matches[2] ~ '^(mat|doble|queen|king)' then m:=m+n;else i:=i+n;end if;
   end loop;
  end if;
  if valid and m between 0 and 8 and i between 0 and 8 and m*2+i=p_capacity then
    item:=jsonb_build_object('matrimonial',m,'individual',i);
    if not options @> jsonb_build_array(item) then options:=options||jsonb_build_array(item);end if;
  end if;
 end loop;
 return options;
end $$;
create or replace function private.hl_booking_room_beds(p_room public.habitaciones)
returns jsonb language sql stable set search_path='' as $$
 select private.hl_booking_bed_options(coalesce(nullif(trim(p_room.bed_configuration),''),(select nullif(trim(t.bed_configuration),'') from public.hotel_room_types t where t.id=p_room.room_type_id and t.property_id=p_room.property_id)),coalesce(p_room.capacidad,1));
$$;
revoke all on function private.hl_booking_bed_options(text,integer),private.hl_booking_room_beds(public.habitaciones) from public,anon,authenticated;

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
      and not exists(
        select 1 from public.hotel_rate_calendar rc
        where rc.property_id=e.property_id and rc.habitacion_id=h.id
          and rc.stay_date>=p_check_in and rc.stay_date<p_check_out and rc.stop_sell=true
      )
      and coalesce((
        select max(rc.min_stay)
        from public.hotel_rate_calendar rc
        where rc.property_id=e.property_id and rc.habitacion_id=h.id
          and rc.stay_date>=p_check_in and rc.stay_date<p_check_out
      ),1)<=v_nights
      and coalesce((
        select bool_or(rc.closed_to_arrival)
        from public.hotel_rate_calendar rc
        where rc.property_id=e.property_id and rc.habitacion_id=h.id and rc.stay_date=p_check_in
      ),false)=false
      and coalesce((
        select bool_or(rc.closed_to_departure)
        from public.hotel_rate_calendar rc
        where rc.property_id=e.property_id and rc.habitacion_id=h.id and rc.stay_date=p_check_out-1
      ),false)=false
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
$function$
;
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
  where property_id=e.property_id and active=true
  order by is_default desc,created_at asc limit 1;
  if not found then
    perform public.hl_seed_cancellation_policies(e.property_id);
    select * into cp from public.hotel_cancellation_policies
    where property_id=e.property_id and active=true
    order by is_default desc,created_at asc limit 1;
  end if;

  v_policy_snapshot:=jsonb_build_object(
    'id',cp.id,'code',cp.code,'name',cp.name,'description',cp.description,'policy_type',cp.policy_type,'language',cp.language,'currency',cp.currency,
    'cancellation_rules',cp.cancellation_rules,'no_show_rule',cp.no_show_rule,'early_checkout_rule',cp.early_checkout_rule,
    'prepayment_required',cp.prepayment_required,'prepayment_percent',cp.prepayment_percent,'captured_at',now()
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
    and not exists(
      select 1 from public.hotel_rate_calendar rc
      where rc.property_id=e.property_id and rc.habitacion_id=h0.id
        and rc.stay_date>=v_in and rc.stay_date<v_out and rc.stop_sell=true
    )
    and coalesce((
      select max(rc.min_stay)
      from public.hotel_rate_calendar rc
      where rc.property_id=e.property_id and rc.habitacion_id=h0.id
        and rc.stay_date>=v_in and rc.stay_date<v_out
    ),1)<=v_nights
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
$function$
;

do $qa$ begin
 if private.hl_booking_bed_options('1 matrimonial + 1 individual',3) <> '[{"matrimonial":1,"individual":1}]'::jsonb then raise exception 'mixed layout failed';end if;
 if private.hl_booking_bed_options('1 matrimonial | 2 individuales',2) <> '[{"matrimonial":1,"individual":0},{"matrimonial":0,"individual":2}]'::jsonb then raise exception 'convertible failed';end if;
 if private.hl_booking_bed_options('twins',3) <> '[{"matrimonial":0,"individual":3}]'::jsonb then raise exception 'legacy twins failed';end if;
 if private.hl_booking_bed_options('MAT + TWIN',3) <> '[{"matrimonial":1,"individual":1}]'::jsonb then raise exception 'legacy mixed failed';end if;
 if private.hl_booking_bed_options('1 matrimonial',3) <> '[]'::jsonb then raise exception 'capacity mismatch not rejected';end if;
end $qa$;
notify pgrst,'reload schema';
;
