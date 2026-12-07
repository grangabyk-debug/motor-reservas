-- Candidate operational RPC guards, disposable QA only until reviewed for release.
begin;
CREATE OR REPLACE FUNCTION public.hl_add_room_to_reservation_with_plan_atomic(p_reservation_id bigint, p_room jsonb)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  r public.reservas%rowtype;
  v_room_id bigint;
  v_guests integer;
  v_nights integer;
  v_basis text;
  v_configured_value numeric;
  v_booked_night numeric;
  v_final_night numeric;
  v_base_rate numeric;
  v_new_rate numeric;
  v_delta numeric;
  v_details jsonb;
  v_plan_count integer;
  v_detail_count integer;
  v_regimen text;
  v_next_net numeric;
  v_vat numeric;
begin
  if not exists (select 1 from public.reservas r_gate where r_gate.id=p_reservation_id and private.hl_operational_account_enabled(r_gate.property_id)) then raise exception using errcode='42501',message='La cuenta no tiene acceso operativo a esta reserva.'; end if;
  r:=public.hl_add_room_to_reservation_atomic(p_reservation_id,p_room);
  v_room_id:=nullif(p_room->>'roomId','')::bigint;
  if coalesce(nullif(p_room->>'ratePlanCode',''),'')='' then return r; end if;

  v_guests:=greatest(1,coalesce(nullif(p_room->>'guests','')::integer,1));
  v_nights:=greatest(1,coalesce(nullif(p_room->>'end','')::date-nullif(p_room->>'start','')::date,1));
  v_basis:=case when p_room->>'ratePlanAdjustmentBasis'='per_room' then 'per_room' else 'per_person' end;
  v_configured_value:=coalesce(nullif(p_room->>'ratePlanAdjustmentConfiguredValue','')::numeric,nullif(p_room->>'ratePlanAdjustmentConfiguredPerPerson','')::numeric,0);
  v_booked_night:=coalesce(nullif(p_room->>'ratePlanAdjustmentBookedPerNight','')::numeric,(coalesce(nullif(p_room->>'ratePlanAdjustmentBookedPerPerson','')::numeric,0)*v_guests));
  v_final_night:=coalesce(nullif(p_room->>'ratePlanAdjustmentFinalPerNight','')::numeric,(coalesce(nullif(p_room->>'ratePlanAdjustmentFinalPerPerson','')::numeric,0)*v_guests));

  select coalesce(nullif(e->>'tarifa_noche','')::numeric,0)
    into v_base_rate
  from jsonb_array_elements(coalesce(r.habitaciones_detalle,'[]'::jsonb)) e
  where coalesce(e->>'habitacion_id','')~'^[0-9]+$' and (e->>'habitacion_id')::bigint=v_room_id
  order by case when lower(coalesce(e->>'segment_role','active_room'))='active_room' then 0 else 1 end
  limit 1;

  v_new_rate:=greatest(0,coalesce(v_base_rate,0)+v_booked_night);
  v_delta:=round((v_new_rate-coalesce(v_base_rate,0))*v_nights,2);

  select coalesce(jsonb_agg(
    case when coalesce(e->>'habitacion_id','')~'^[0-9]+$' and (e->>'habitacion_id')::bigint=v_room_id
      then e||jsonb_build_object(
        'tarifa_base_noche',coalesce(v_base_rate,0),'tarifa_noche',v_new_rate,
        'rate_plan_code',p_room->>'ratePlanCode','rate_plan_name',p_room->>'ratePlanName',
        'rate_plan_meal',p_room->>'ratePlanMeal','rate_plan_regimen',p_room->>'ratePlanRegimen',
        'rate_plan_adjustment_currency',p_room->>'ratePlanCurrency',
        'rate_plan_adjustment_basis',v_basis,
        'rate_plan_adjustment_configured_value',v_configured_value,
        'rate_plan_adjustment_booked_per_night',v_new_rate-coalesce(v_base_rate,0),
        'rate_plan_adjustment_final_per_night',v_final_night,
        'rate_plan_adjustment_configured_per_person',case when v_basis='per_person' then v_configured_value else 0 end,
        'rate_plan_adjustment_booked_per_person',case when v_basis='per_person' and v_guests>0 then (v_new_rate-coalesce(v_base_rate,0))/v_guests else 0 end,
        'rate_plan_adjustment_final_per_person',case when v_basis='per_person' and v_guests>0 then v_final_night/v_guests else 0 end,
        'rate_plan_booked_guests',v_guests,
        'rate_plan_snapshot',jsonb_build_object(
          'code',p_room->>'ratePlanCode','name',p_room->>'ratePlanName','meal_plan',p_room->>'ratePlanMeal',
          'adjustment_basis',v_basis,'adjustment_value',v_configured_value,
          'adjustment_per_person',case when v_basis='per_person' then v_configured_value else 0 end,
          'booked_guests',v_guests,'captured_at',now()
        ),
        'rate_plan_snapshot_at',now()
      ) else e end order by ord
  ),'[]'::jsonb)
  into v_details
  from jsonb_array_elements(coalesce(r.habitaciones_detalle,'[]'::jsonb)) with ordinality x(e,ord);

  select count(*),count(*) filter(where coalesce(e->>'rate_plan_code','')<>'')
    into v_detail_count,v_plan_count
  from jsonb_array_elements(v_details) e
  where lower(coalesce(e->>'segment_role','active_room')) not in('previous_room','transient_room','cancelled_room','no_show_room');

  if v_detail_count>0 and v_plan_count=v_detail_count then
    select case when count(distinct e->>'rate_plan_regimen')=1 then max(e->>'rate_plan_regimen') else 'Mixto' end
      into v_regimen
    from jsonb_array_elements(v_details) e
    where lower(coalesce(e->>'segment_role','active_room')) not in('previous_room','transient_room','cancelled_room','no_show_room');
  else v_regimen:=r.regimen; end if;

  v_next_net:=greatest(0,round(coalesce(r.precio_sin_impuestos_nacionales,r.subtotal,r.precio_total,0)+v_delta,2));
  v_vat:=case when coalesce(r.impuestos_desglosados,false) then round(v_next_net*greatest(0,coalesce(r.iva_porcentaje,0))/100,2) else 0 end;

  update public.reservas set
    habitaciones_detalle=v_details,
    tarifa_noche=greatest(0,coalesce(r.tarifa_noche,0)+(v_new_rate-coalesce(v_base_rate,0))),
    subtotal=greatest(0,round(coalesce(r.subtotal,0)+v_delta,2)),
    precio_sin_impuestos_nacionales=v_next_net,iva_importe=v_vat,precio_total=round(v_next_net+v_vat,2),
    precio_total_usd=case when coalesce(tipo_cambio,0)>0 then round((v_next_net+v_vat)/tipo_cambio,2) else precio_total_usd end,
    regimen=v_regimen
  where id=r.id returning * into r;

  perform private.hl_sync_reservation_folios_internal(r.id);
  perform private.hl_rebuild_item_payment_allocations_from_folios(r.id);
  return r;
end;
$function$;
revoke execute on function public.hl_add_room_to_reservation_with_plan_atomic(p_reservation_id bigint, p_room jsonb) from public,anon;
grant execute on function public.hl_add_room_to_reservation_with_plan_atomic(p_reservation_id bigint, p_room jsonb) to authenticated;

CREATE OR REPLACE FUNCTION public.hl_change_group_reservation_room_with_plan_atomic(p_reserva_id bigint, p_from_room_id bigint, p_to_room_id bigint, p_reprice boolean DEFAULT false)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  before_row public.reservas%rowtype; r public.reservas%rowtype; source_detail jsonb;
  guests integer:=0; booked_night numeric:=0; plan_total numeric:=0; start_date date; end_date date;
  nights integer:=1; details jsonb; next_subtotal numeric:=0; next_discount numeric:=0; next_net numeric:=0;
  next_vat numeric:=0; next_total numeric:=0;
begin
  if not exists (select 1 from public.reservas r_gate where r_gate.id=p_reserva_id and private.hl_operational_account_enabled(r_gate.property_id)) then raise exception using errcode='42501',message='La cuenta no tiene acceso operativo a esta reserva.'; end if;
  select * into before_row from public.reservas where id=p_reserva_id for update;
  if not found then raise exception using errcode='P0002',message='Reserva inexistente.'; end if;
  select e into source_detail from jsonb_array_elements(coalesce(before_row.habitaciones_detalle,'[]'::jsonb)) e
  where coalesce(e->>'habitacion_id','')~'^[0-9]+$' and (e->>'habitacion_id')::bigint=p_from_room_id
    and lower(coalesce(e->>'segment_role','active_room')) not in('previous_room','transient_room','cancelled_room','no_show_room')
  order by case when lower(coalesce(e->>'segment_role','active_room'))='active_room' then 0 else 1 end limit 1;

  r:=public.hl_change_group_reservation_room_atomic(p_reserva_id,p_from_room_id,p_to_room_id,p_reprice);
  if not coalesce(p_reprice,false) or coalesce(source_detail->>'rate_plan_code','')='' then return r; end if;
  guests:=greatest(0,coalesce(nullif(source_detail->>'rate_plan_booked_guests','')::integer,nullif(source_detail->>'huespedes','')::integer,0));
  booked_night:=coalesce(nullif(source_detail->>'rate_plan_adjustment_booked_per_night','')::numeric,coalesce(nullif(source_detail->>'rate_plan_adjustment_booked_per_person','')::numeric,0)*guests);
  if abs(booked_night)<0.000001 then return r; end if;
  start_date:=coalesce(nullif(source_detail->>'fecha_entrada','')::date,before_row.fecha_entrada);
  end_date:=coalesce(nullif(source_detail->>'fecha_salida','')::date,before_row.fecha_salida);
  nights:=greatest(1,end_date-start_date); plan_total:=round(booked_night*nights,2);

  select coalesce(jsonb_agg(case when coalesce(e->>'habitacion_id','')~'^[0-9]+$' and (e->>'habitacion_id')::bigint=p_to_room_id
    and lower(coalesce(e->>'segment_role','active_room')) not in('previous_room','transient_room','cancelled_room','no_show_room')
    then e||jsonb_build_object(
      'tarifa_base_noche',greatest(0,coalesce(nullif(e->>'tarifa_noche','')::numeric,0)),
      'tarifa_noche',greatest(0,coalesce(nullif(e->>'tarifa_noche','')::numeric,0)+booked_night),
      'rate_plan_code',source_detail->>'rate_plan_code','rate_plan_name',source_detail->>'rate_plan_name',
      'rate_plan_meal',source_detail->>'rate_plan_meal','rate_plan_regimen',source_detail->>'rate_plan_regimen',
      'rate_plan_adjustment_currency',source_detail->>'rate_plan_adjustment_currency',
      'rate_plan_adjustment_basis',coalesce(source_detail->>'rate_plan_adjustment_basis',source_detail->'rate_plan_snapshot'->>'adjustment_basis','per_person'),
      'rate_plan_adjustment_configured_value',coalesce(nullif(source_detail->>'rate_plan_adjustment_configured_value','')::numeric,nullif(source_detail->>'rate_plan_adjustment_configured_per_person','')::numeric,0),
      'rate_plan_adjustment_booked_per_night',booked_night,
      'rate_plan_adjustment_final_per_night',coalesce(nullif(source_detail->>'rate_plan_adjustment_final_per_night','')::numeric,0),
      'rate_plan_adjustment_configured_per_person',coalesce(nullif(source_detail->>'rate_plan_adjustment_configured_per_person','')::numeric,0),
      'rate_plan_adjustment_booked_per_person',coalesce(nullif(source_detail->>'rate_plan_adjustment_booked_per_person','')::numeric,0),
      'rate_plan_adjustment_final_per_person',coalesce(nullif(source_detail->>'rate_plan_adjustment_final_per_person','')::numeric,0),
      'rate_plan_booked_guests',guests,'rate_plan_snapshot',coalesce(source_detail->'rate_plan_snapshot','{}'::jsonb)
    ) else e end order by ord),'[]'::jsonb)
  into details from jsonb_array_elements(coalesce(r.habitaciones_detalle,'[]'::jsonb)) with ordinality x(e,ord);

  next_subtotal:=greatest(0,round(coalesce(r.subtotal,0)+plan_total,2));
  if lower(coalesce(r.descuento_tipo,'')) in('percent','porcentaje','percentage') then
    next_discount:=round(next_subtotal*least(100,greatest(0,coalesce(r.descuento_valor,0)))/100,2);
  elsif lower(coalesce(r.descuento_tipo,'')) in('amount','importe','fixed','fijo','monto') then
    next_discount:=least(next_subtotal,greatest(0,coalesce(r.descuento_valor,r.descuento_importe,0)));
  else next_discount:=least(next_subtotal,greatest(0,coalesce(r.descuento_importe,0))); end if;
  next_net:=round(greatest(0,next_subtotal-next_discount),2);
  next_vat:=case when coalesce(r.impuestos_desglosados,false) then round(next_net*greatest(0,coalesce(r.iva_porcentaje,0))/100,2) else 0 end;
  next_total:=round(next_net+next_vat,2);

  update public.reservas set habitaciones_detalle=details,tarifa_noche=greatest(0,coalesce(r.tarifa_noche,0)+booked_night),
    subtotal=next_subtotal,descuento_importe=next_discount,precio_sin_impuestos_nacionales=next_net,
    iva_importe=next_vat,precio_total=next_total,
    precio_total_usd=case when coalesce(tipo_cambio,0)>0 then round(next_total/tipo_cambio,2) else precio_total_usd end
  where id=r.id returning * into r;
  perform private.hl_sync_reservation_folios_internal(r.id);
  perform private.hl_rebuild_item_payment_allocations_from_folios(r.id);
  return r;
end;
$function$;
revoke execute on function public.hl_change_group_reservation_room_with_plan_atomic(p_reserva_id bigint, p_from_room_id bigint, p_to_room_id bigint, p_reprice boolean) from public,anon;
grant execute on function public.hl_change_group_reservation_room_with_plan_atomic(p_reserva_id bigint, p_from_room_id bigint, p_to_room_id bigint, p_reprice boolean) to authenticated;

CREATE OR REPLACE FUNCTION public.hl_change_reservation_room_atomic(p_reserva_id bigint, p_habitacion_id bigint, p_reprice boolean DEFAULT false)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare v public.reservas%rowtype;
begin
  if not exists (select 1 from public.reservas r_gate where r_gate.id=p_reserva_id and private.hl_operational_account_enabled(r_gate.property_id)) then raise exception using errcode='42501',message='La cuenta no tiene acceso operativo a esta reserva.'; end if;
  if auth.uid() is null then raise exception using errcode='42501',message='Tenés que iniciar sesión.'; end if;
  select * into v from public.reservas where id=p_reserva_id;
  if not found then raise exception using errcode='P0002',message='Reserva inexistente.'; end if;
  if coalesce(cardinality(v.habitaciones_ids),case when v.habitacion_id is null then 0 else 1 end)>1 then
    raise exception using errcode='22023',message='La reserva ocupa varias habitaciones. Usá una operación grupal.';
  end if;
  return public.hl_planning_move_reservation_priced_atomic(v.id,p_habitacion_id,v.fecha_entrada,v.fecha_salida,p_reprice);
end;
$function$;
revoke execute on function public.hl_change_reservation_room_atomic(p_reserva_id bigint, p_habitacion_id bigint, p_reprice boolean) from public,anon;
grant execute on function public.hl_change_reservation_room_atomic(p_reserva_id bigint, p_habitacion_id bigint, p_reprice boolean) to authenticated;

CREATE OR REPLACE FUNCTION public.hl_extend_group_rooms_with_custom_discount_atomic(p_reserva_id bigint, p_room_ids bigint[], p_new_end date, p_discount_type text DEFAULT NULL::text, p_discount_value numeric DEFAULT 0, p_discount_reason text DEFAULT NULL::text)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  before_row public.reservas%rowtype;
  r public.reservas%rowtype;
  dtype text:=lower(trim(coalesce(p_discount_type,'')));
  dvalue numeric:=greatest(0,coalesce(p_discount_value,0));
  extension_net numeric:=0;
  extension_final numeric:=0;
  discount_net numeric:=0;
  discount_final numeric:=0;
  vat_rate numeric:=0;
  next_net numeric:=0;
  next_vat numeric:=0;
  next_total numeric:=0;
  start_date date;
  discount_id uuid;
begin
  if not exists (select 1 from public.reservas r_gate where r_gate.id=p_reserva_id and private.hl_operational_account_enabled(r_gate.property_id)) then raise exception using errcode='42501',message='La cuenta no tiene acceso operativo a esta reserva.'; end if;
  if auth.uid() is null then raise exception using errcode='42501',message='Tenés que iniciar sesión.'; end if;

  select * into before_row from public.reservas where id=p_reserva_id for update;
  if not found then raise exception using errcode='P0002',message='Reserva inexistente.'; end if;

  if dtype not in('','none','percent','amount') then
    raise exception using errcode='22023',message='Tipo de descuento inválido.';
  end if;

  select min(public.hl_reservation_room_planned_end_date(
      before_row.habitaciones_detalle,x,before_row.fecha_salida
    ))
  into start_date
  from unnest(coalesce(p_room_ids,array[]::bigint[])) x;

  r:=public.hl_extend_group_rooms_with_plan_atomic(p_reserva_id,p_room_ids,p_new_end);

  if dtype in('','none') or dvalue<=0 then
    return r;
  end if;

  select coalesce(sum(greatest(0,coalesce(nullif(e->>'extension_net_total','')::numeric,0))),0)
  into extension_net
  from jsonb_array_elements(coalesce(r.habitaciones_detalle,'[]'::jsonb)) e
  where coalesce(e->>'habitacion_id','')~'^[0-9]+$'
    and (e->>'habitacion_id')::bigint=any(coalesce(p_room_ids,array[]::bigint[]))
    and lower(coalesce(e->>'segment_role','active_room')) not in('previous_room','transient_room','cancelled_room','no_show_room');

  vat_rate:=case when coalesce(r.impuestos_desglosados,false) then greatest(0,coalesce(r.iva_porcentaje,0)) else 0 end;
  extension_final:=round(extension_net*(1+vat_rate/100),2);

  if extension_net<=0 then
    raise exception using errcode='22023',message='No se pudo calcular el importe de las noches nuevas.';
  end if;

  if dtype='percent' then
    if dvalue>100 then raise exception using errcode='22023',message='El descuento porcentual no puede superar 100%.'; end if;
    discount_net:=round(extension_net*dvalue/100,6);
    discount_final:=round(extension_final*dvalue/100,2);
  else
    discount_final:=least(extension_final,round(dvalue,2));
    discount_net:=case when vat_rate>0 then round(discount_final/(1+vat_rate/100),6) else discount_final end;
  end if;

  if discount_final<=0 or discount_final>extension_final then
    raise exception using errcode='22023',message='El descuento supera el importe de la extensión.';
  end if;

  next_net:=greatest(0,round(coalesce(r.precio_sin_impuestos_nacionales,r.subtotal,r.precio_total,0)-discount_net,2));
  next_vat:=case when vat_rate>0 then round(next_net*vat_rate/100,2) else 0 end;
  next_total:=round(next_net+next_vat,2);

  update public.reservas
  set subtotal=next_net,
      precio_sin_impuestos_nacionales=next_net,
      iva_importe=next_vat,
      precio_total=next_total,
      precio_total_usd=case when coalesce(tipo_cambio,0)>0 then round(next_total/tipo_cambio,2) else precio_total_usd end
  where id=r.id
  returning * into r;

  insert into public.hotel_reservation_operation_discounts(
    property_id,reservation_id,operation_type,discount_type,discount_value,
    net_amount,final_amount,reason,room_ids,start_date,end_date,currency,metadata,created_by
  ) values(
    r.property_id,r.id,'extension',dtype,dvalue,discount_net,discount_final,
    coalesce(nullif(trim(p_discount_reason),''),'Descuento en extensión'),
    coalesce(p_room_ids,array[]::bigint[]),start_date,p_new_end,r.moneda,
    jsonb_build_object('extension_net',extension_net,'extension_final',extension_final),
    auth.uid()
  ) returning id into discount_id;

  perform private.hl_sync_reservation_folios_internal(r.id);
  perform private.hl_rebuild_item_payment_allocations_from_folios(r.id);

  insert into public.hotel_reservation_events(
    property_id,reservation_id,event_type,title,detail,payload,actor_user_id
  ) values(
    r.property_id,r.id,'extension_discount','Descuento en extensión',
    format('%s aplicado sobre las noches nuevas.',
      case when dtype='percent' then trim(to_char(dvalue,'FM999990.##'))||'%' else r.moneda||' '||trim(to_char(discount_final,'FM999999990.00')) end),
    jsonb_build_object(
      'discount_id',discount_id,'discount_type',dtype,'discount_value',dvalue,
      'discount_net',discount_net,'discount_final',discount_final,
      'extension_final',extension_final,'room_ids',coalesce(p_room_ids,array[]::bigint[]),
      'start_date',start_date,'end_date',p_new_end,'currency',r.moneda
    ),auth.uid()
  );

  return r;
end;
$function$;
revoke execute on function public.hl_extend_group_rooms_with_custom_discount_atomic(p_reserva_id bigint, p_room_ids bigint[], p_new_end date, p_discount_type text, p_discount_value numeric, p_discount_reason text) from public,anon;
grant execute on function public.hl_extend_group_rooms_with_custom_discount_atomic(p_reserva_id bigint, p_room_ids bigint[], p_new_end date, p_discount_type text, p_discount_value numeric, p_discount_reason text) to authenticated;

CREATE OR REPLACE FUNCTION public.hl_extend_group_rooms_with_plan_atomic(p_reserva_id bigint, p_room_ids bigint[], p_new_end date)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  before_row public.reservas%rowtype;
  r public.reservas%rowtype;
  rid bigint;
  before_detail jsonb;
  after_detail jsonb;
  details jsonb;
  old_end date;
  start_date date;
  extra_nights integer;
  total_nights integer;
  extension_guests integer;
  basis text;
  booked_pp numeric;
  booked_night numeric;
  base_extension numeric;
  raw_delta numeric;
  delta numeric;
  total_delta numeric:=0;
  old_room_total numeric;
  new_room_total numeric;
  new_rate numeric;
  next_net numeric;
  next_vat numeric;
  total_rate numeric;
  occupancy jsonb;
  extension_occupancy jsonb;
  all_occupancy jsonb;
  segment jsonb;
  night_date date;
  base_night numeric;
  net_night numeric;
  final_night numeric;
  factor numeric;
  avg_adj_net numeric;
  avg_adj_final numeric;
  max_guests integer;
  variable_guests integer;
  variable_plans integer;
  last_adjustment numeric;
  extension_plan_code text;
  extension_plan_name text;
  extension_plan_meal text;
  extension_plan_regimen text;
  extension_plan_basis text;
  has_occupancy boolean;
begin
  if not exists (select 1 from public.reservas r_gate where r_gate.id=p_reserva_id and private.hl_operational_account_enabled(r_gate.property_id)) then raise exception using errcode='42501',message='La cuenta no tiene acceso operativo a esta reserva.'; end if;
  select * into before_row from public.reservas where id=p_reserva_id for update;
  if not found then raise exception using errcode='P0002',message='Reserva inexistente.'; end if;

  r:=public.hl_extend_group_rooms_atomic(p_reserva_id,p_room_ids,p_new_end);
  details:=coalesce(r.habitaciones_detalle,'[]'::jsonb);
  factor:=case when coalesce(r.impuestos_desglosados,false) then 1+greatest(0,coalesce(r.iva_porcentaje,0))/100 else 1 end;

  foreach rid in array coalesce(p_room_ids,array[]::bigint[]) loop
    select e into before_detail
    from jsonb_array_elements(coalesce(before_row.habitaciones_detalle,'[]'::jsonb)) e
    where coalesce(e->>'habitacion_id','')~'^[0-9]+$'
      and (e->>'habitacion_id')::bigint=rid
      and lower(coalesce(e->>'segment_role','active_room')) not in('previous_room','transient_room','cancelled_room','no_show_room')
    order by case when lower(coalesce(e->>'segment_role','active_room'))='active_room' then 0 else 1 end
    limit 1;

    old_end:=coalesce(nullif(before_detail->>'fecha_salida','')::date,before_row.fecha_salida);
    start_date:=coalesce(nullif(before_detail->>'fecha_entrada','')::date,before_row.fecha_entrada);
    extra_nights:=greatest(0,p_new_end-old_end);
    total_nights:=greatest(1,p_new_end-start_date);
    if extra_nights=0 then continue; end if;

    occupancy:=case when jsonb_typeof(before_detail->'occupancy_nights')='array' then before_detail->'occupancy_nights' else '[]'::jsonb end;
    has_occupancy:=jsonb_array_length(occupancy)>0;
    select greatest(1,coalesce(nullif(n->>'guests','')::integer,1)),
           nullif(n->>'adjustment_net','')::numeric,
           nullif(n->>'rate_plan_code',''),
           nullif(n->>'rate_plan_name',''),
           nullif(n->>'rate_plan_meal',''),
           nullif(n->>'rate_plan_regimen',''),
           lower(nullif(n->>'rate_plan_basis',''))
      into extension_guests,last_adjustment,extension_plan_code,extension_plan_name,extension_plan_meal,extension_plan_regimen,extension_plan_basis
    from jsonb_array_elements(occupancy) n
    where coalesce(n->>'date','')~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    order by (n->>'date')::date desc
    limit 1;
    extension_guests:=coalesce(extension_guests,greatest(1,coalesce(nullif(before_detail->>'huespedes','')::integer,1)));
    extension_plan_code:=coalesce(extension_plan_code,nullif(before_detail->>'rate_plan_code',''));
    extension_plan_name:=coalesce(extension_plan_name,nullif(before_detail->>'rate_plan_name',''));
    extension_plan_meal:=coalesce(extension_plan_meal,nullif(before_detail->>'rate_plan_meal',''));
    extension_plan_regimen:=coalesce(extension_plan_regimen,nullif(before_detail->>'rate_plan_regimen',''));

    basis:=coalesce(extension_plan_basis,lower(coalesce(before_detail->>'rate_plan_adjustment_basis','per_person')));
    booked_pp:=coalesce(nullif(before_detail->>'rate_plan_adjustment_booked_per_person','')::numeric,0);
    booked_night:=coalesce(last_adjustment,case when basis='per_person'
      then booked_pp*extension_guests
      else coalesce(nullif(before_detail->>'rate_plan_adjustment_booked_per_night','')::numeric,0)
    end);

    select e into after_detail
    from jsonb_array_elements(details) e
    where coalesce(e->>'habitacion_id','')~'^[0-9]+$'
      and (e->>'habitacion_id')::bigint=rid
      and lower(coalesce(e->>'segment_role','active_room')) not in('previous_room','transient_room','cancelled_room','no_show_room')
    order by case when lower(coalesce(e->>'segment_role','active_room'))='active_room' then 0 else 1 end
    limit 1;

    base_extension:=greatest(0,coalesce(nullif(after_detail->>'extension_net_total','')::numeric,0));
    raw_delta:=booked_night*extra_nights;
    delta:=greatest(-base_extension,raw_delta);
    old_room_total:=case
      when has_occupancy and coalesce(nullif(before_detail->>'stay_net_total','')::numeric,0)>0
        then coalesce(nullif(before_detail->>'stay_net_total','')::numeric,0)
      else greatest(0,coalesce(nullif(before_detail->>'tarifa_noche','')::numeric,0))*greatest(1,old_end-start_date)
    end;
    new_room_total:=greatest(0,round(old_room_total+base_extension+delta,2));
    new_rate:=round(new_room_total/total_nights,6);

    all_occupancy:=occupancy;
    if has_occupancy then
      extension_occupancy:='[]'::jsonb;
      for night_date in select generate_series(old_end,p_new_end-1,interval '1 day')::date loop
        select coalesce(nullif(e->>'tarifa_neta','')::numeric,nullif(e->>'price','')::numeric,nullif(e->>'tarifa','')::numeric)
          into base_night
        from jsonb_array_elements(case when jsonb_typeof(after_detail->'tarifas_por_noche')='array' then after_detail->'tarifas_por_noche' else '[]'::jsonb end) e
        where coalesce(e->>'fecha',e->>'stay_date','')=night_date::text
        order by 1 desc nulls last
        limit 1;
        base_night:=coalesce(base_night,case when extra_nights>0 then base_extension/extra_nights else 0 end);
        net_night:=greatest(0,round(base_night+booked_night,2));
        final_night:=round(net_night*factor,2);
        extension_occupancy:=extension_occupancy||jsonb_build_array(jsonb_build_object(
          'date',night_date,'guests',extension_guests,'net_rate',net_night,'final_rate',final_night,
          'adjustment_net',round(booked_night,6),'adjustment_final',round(booked_night*factor,2),
          'rate_plan_code',extension_plan_code,'rate_plan_name',extension_plan_name,'rate_plan_meal',extension_plan_meal,
          'rate_plan_regimen',extension_plan_regimen,'rate_plan_basis',basis
        ));
      end loop;
      all_occupancy:=occupancy||extension_occupancy;

      select round(coalesce(avg(coalesce(nullif(n->>'adjustment_net','')::numeric,0)),0),2),
             round(coalesce(avg(coalesce(nullif(n->>'adjustment_final','')::numeric,0)),0),2),
             coalesce(max(greatest(1,coalesce(nullif(n->>'guests','')::integer,1))),extension_guests),
             count(distinct greatest(1,coalesce(nullif(n->>'guests','')::integer,1))),
             count(distinct coalesce(nullif(n->>'rate_plan_code',''),nullif(before_detail->>'rate_plan_code','')))
        into avg_adj_net,avg_adj_final,max_guests,variable_guests,variable_plans
      from jsonb_array_elements(all_occupancy) n;

      segment:=jsonb_build_object(
        'from',old_end,'to',p_new_end,'guests',extension_guests,'nights',extra_nights,
        'rate_plan_code',extension_plan_code,'rate_plan_name',extension_plan_name,
        'net_total',round(base_extension+delta,2),'final_total',round((base_extension+delta)*factor,2)
      );
    end if;

    select coalesce(jsonb_agg(
      case when coalesce(e->>'habitacion_id','')~'^[0-9]+$'
             and (e->>'habitacion_id')::bigint=rid
             and lower(coalesce(e->>'segment_role','active_room')) not in('previous_room','transient_room','cancelled_room','no_show_room')
        then e||jsonb_build_object(
          'tarifa_noche',new_rate,
          'extension_net_total',round(base_extension+delta,2),
          'rate_plan_extension_net_total',round(delta,2),
          'stay_net_total',case when has_occupancy then to_jsonb(new_room_total) else e->'stay_net_total' end,
          'occupancy_nights',case when has_occupancy then all_occupancy else e->'occupancy_nights' end,
          'occupancy_segments',case when has_occupancy then
            (case when jsonb_typeof(before_detail->'occupancy_segments')='array' then before_detail->'occupancy_segments' else '[]'::jsonb end)||jsonb_build_array(segment)
            else e->'occupancy_segments' end,
          'variable_occupancy',case when has_occupancy then variable_guests>1 else coalesce((e->>'variable_occupancy')::boolean,false) end,
          'rate_plan_variable',case when has_occupancy then variable_plans>1 else coalesce((e->>'rate_plan_variable')::boolean,false) end,
          'rate_plan_name',case when has_occupancy and variable_plans>1 then 'Régimen variable' else coalesce(e->>'rate_plan_name',extension_plan_name) end,
          'rate_plan_regimen',case when has_occupancy and variable_plans>1 then 'Mixto' else coalesce(e->>'rate_plan_regimen',extension_plan_regimen) end,
          'rate_plan_meal',case when has_occupancy and variable_plans>1 then 'variable' else coalesce(e->>'rate_plan_meal',extension_plan_meal) end,
          'huespedes',case when has_occupancy then greatest(coalesce(nullif(e->>'huespedes','')::integer,1),max_guests) else coalesce(nullif(e->>'huespedes','')::integer,1) end,
          'rate_plan_booked_guests',case when has_occupancy then greatest(coalesce(nullif(e->>'rate_plan_booked_guests','')::integer,1),max_guests) else coalesce(nullif(e->>'rate_plan_booked_guests','')::integer,1) end,
          'rate_plan_adjustment_booked_per_night',case when has_occupancy then avg_adj_net else coalesce(nullif(e->>'rate_plan_adjustment_booked_per_night','')::numeric,booked_night) end,
          'rate_plan_adjustment_final_per_night',case when has_occupancy then avg_adj_final else coalesce(nullif(e->>'rate_plan_adjustment_final_per_night','')::numeric,round(booked_night*factor,2)) end
        )
        else e end order by ord
    ),'[]'::jsonb)
    into details
    from jsonb_array_elements(details) with ordinality x(e,ord);

    total_delta:=total_delta+delta;
  end loop;

  select coalesce(sum(greatest(0,coalesce(nullif(e->>'tarifa_noche','')::numeric,0))),0)
    into total_rate
  from jsonb_array_elements(details) e
  where lower(coalesce(e->>'segment_role','active_room')) not in('previous_room','transient_room','cancelled_room','no_show_room')
    and not (coalesce(r.room_checkout_dates,'{}'::jsonb) ? coalesce(e->>'habitacion_id',''));

  next_net:=greatest(0,round(coalesce(r.precio_sin_impuestos_nacionales,r.subtotal,r.precio_total,0)+total_delta,2));
  next_vat:=case when coalesce(r.impuestos_desglosados,false) then round(next_net*greatest(0,coalesce(r.iva_porcentaje,0))/100,2) else 0 end;

  update public.reservas
     set habitaciones_detalle=details,
         tarifa_noche=total_rate,
         subtotal=greatest(0,round(coalesce(r.subtotal,0)+total_delta,2)),
         precio_sin_impuestos_nacionales=next_net,
         iva_importe=next_vat,
         precio_total=round(next_net+next_vat,2),
         precio_total_usd=case when coalesce(tipo_cambio,0)>0 then round((next_net+next_vat)/tipo_cambio,2) else precio_total_usd end
   where id=r.id
   returning * into r;

  perform private.hl_sync_reservation_folios_internal(r.id);
  perform private.hl_rebuild_item_payment_allocations_from_folios(r.id);
  return r;
end;
$function$;
revoke execute on function public.hl_extend_group_rooms_with_plan_atomic(p_reserva_id bigint, p_room_ids bigint[], p_new_end date) from public,anon;
grant execute on function public.hl_extend_group_rooms_with_plan_atomic(p_reserva_id bigint, p_room_ids bigint[], p_new_end date) to authenticated;

CREATE OR REPLACE FUNCTION public.hl_merge_reservations_atomic(p_primary_id bigint, p_secondary_id bigint)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_result public.reservas%rowtype;
begin
  if not exists (select 1 from public.reservas r_gate where r_gate.id=p_primary_id and private.hl_operational_account_enabled(r_gate.property_id)) then raise exception using errcode='42501',message='La cuenta no tiene acceso operativo a esta reserva.'; end if;
  if not exists (select 1 from public.reservas r_gate where r_gate.id=p_secondary_id and private.hl_operational_account_enabled(r_gate.property_id)) then raise exception using errcode='42501',message='La cuenta no tiene acceso operativo a esta reserva.'; end if;
  create temporary table if not exists pg_temp.hl_merge_folio_map(
    kind text not null,
    record_id text not null,
    room_id bigint
  ) on commit drop;
  truncate pg_temp.hl_merge_folio_map;

  insert into pg_temp.hl_merge_folio_map(kind,record_id,room_id)
  select 'payment',p.id::text,f.room_id
  from public.pagos p join public.hotel_folios f on f.id=p.folio_id
  where p.reserva_id=p_secondary_id and f.room_id is not null;

  insert into pg_temp.hl_merge_folio_map(kind,record_id,room_id)
  select 'doc',d.id::text,f.room_id
  from public.hotel_finance_documents d join public.hotel_folios f on f.id=d.folio_id
  where d.reservation_id=p_secondary_id and f.room_id is not null;

  insert into pg_temp.hl_merge_folio_map(kind,record_id,room_id)
  select 'allocation',a.id::text,f.room_id
  from public.hotel_folio_payment_allocations a join public.hotel_folios f on f.id=a.folio_id
  where a.reservation_id=p_secondary_id and f.room_id is not null;

  insert into pg_temp.hl_merge_folio_map(kind,record_id,room_id)
  select 'item_allocation',a.id::text,f.room_id
  from public.hotel_folio_item_payment_allocations a join public.hotel_folios f on f.id=a.folio_id
  where a.reservation_id=p_secondary_id and f.room_id is not null;

  perform set_config('app.hl_merge_secondary_id',p_secondary_id::text,true);
  v_result:=public.hl_merge_reservations_atomic_impl_v1(p_primary_id,p_secondary_id);
  perform set_config('app.hl_merge_secondary_id','',true);

  perform private.hl_sync_reservation_folios_internal(p_primary_id);

  update public.pagos p
  set folio_id=(
        select f2.id from public.hotel_folios f2
        where f2.reservation_id=p_primary_id and f2.room_id=m.room_id and f2.folio_type='room' and f2.status<>'void'
        order by f2.sort_order,f2.created_at limit 1
      ),
      updated_at=now()
  from pg_temp.hl_merge_folio_map m
  where m.kind='payment' and p.id::text=m.record_id
    and exists(select 1 from public.hotel_folios f2 where f2.reservation_id=p_primary_id and f2.room_id=m.room_id and f2.folio_type='room' and f2.status<>'void');

  update public.hotel_finance_documents d
  set folio_id=(
        select f2.id from public.hotel_folios f2
        where f2.reservation_id=p_primary_id and f2.room_id=m.room_id and f2.folio_type='room' and f2.status<>'void'
        order by f2.sort_order,f2.created_at limit 1
      ),
      updated_at=now()
  from pg_temp.hl_merge_folio_map m
  where m.kind='doc' and d.id::text=m.record_id
    and exists(select 1 from public.hotel_folios f2 where f2.reservation_id=p_primary_id and f2.room_id=m.room_id and f2.folio_type='room' and f2.status<>'void');

  update public.hotel_folio_payment_allocations a
  set folio_id=(
        select f2.id from public.hotel_folios f2
        where f2.reservation_id=p_primary_id and f2.room_id=m.room_id and f2.folio_type='room' and f2.status<>'void'
        order by f2.sort_order,f2.created_at limit 1
      ),
      updated_at=now()
  from pg_temp.hl_merge_folio_map m
  where m.kind='allocation' and a.id::text=m.record_id
    and exists(select 1 from public.hotel_folios f2 where f2.reservation_id=p_primary_id and f2.room_id=m.room_id and f2.folio_type='room' and f2.status<>'void');

  update public.hotel_folio_item_payment_allocations a
  set folio_id=(
        select f2.id from public.hotel_folios f2
        where f2.reservation_id=p_primary_id and f2.room_id=m.room_id and f2.folio_type='room' and f2.status<>'void'
        order by f2.sort_order,f2.created_at limit 1
      )
  from pg_temp.hl_merge_folio_map m
  where m.kind='item_allocation' and a.id::text=m.record_id
    and exists(select 1 from public.hotel_folios f2 where f2.reservation_id=p_primary_id and f2.room_id=m.room_id and f2.folio_type='room' and f2.status<>'void');

  perform private.hl_rehome_auto_room_folio_items(p_primary_id);
  select * into v_result from public.reservas where id=p_primary_id;
  return v_result;
exception when others then
  perform set_config('app.hl_merge_secondary_id','',true);
  raise;
end
$function$;
revoke execute on function public.hl_merge_reservations_atomic(p_primary_id bigint, p_secondary_id bigint) from public,anon;
grant execute on function public.hl_merge_reservations_atomic(p_primary_id bigint, p_secondary_id bigint) to authenticated;

CREATE OR REPLACE FUNCTION public.hl_move_inhouse_group_room_segment_atomic(p_reserva_id bigint, p_from_room_id bigint, p_to_room_id bigint, p_effective_date date, p_reprice boolean DEFAULT false)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_before public.reservas%rowtype;
  v_after public.reservas%rowtype;
  v_source_folio uuid;
  v_target_folio uuid;
  v_delta numeric;
  v_key text;
  v_target_name text;
  v_source_name text;
  v_move_at timestamptz:=now();
begin
  if not exists (select 1 from public.reservas r_gate where r_gate.id=p_reserva_id and private.hl_operational_account_enabled(r_gate.property_id)) then raise exception using errcode='42501',message='La cuenta no tiene acceso operativo a esta reserva.'; end if;
  select * into v_before from public.reservas where id=p_reserva_id;
  if not found then
    raise exception using errcode='P0002',message='Reserva inexistente.';
  end if;

  v_source_folio:=private.hl_freeze_room_change_source_folio(p_reserva_id,p_from_room_id);

  select * into v_after
  from public.hl_move_inhouse_group_room_segment_atomic_legacy_folios_v1(
    p_reserva_id,p_from_room_id,p_to_room_id,p_effective_date,p_reprice
  );

  v_delta:=round(coalesce(v_after.precio_total,0)-coalesce(v_before.precio_total,0),2);
  v_key:='room-change-delta:'||p_from_room_id::text||':'||p_to_room_id::text||':'||
    replace(replace(v_move_at::text,' ','T'),'+','_');

  select nombre into v_target_name from public.habitaciones where id=p_to_room_id;
  select nombre into v_source_name from public.habitaciones where id=p_from_room_id;

  select id into v_target_folio
  from public.hotel_folios
  where reservation_id=p_reserva_id
    and room_id=p_to_room_id
    and folio_type='room'
    and status<>'void'
  order by created_at
  limit 1;

  if v_target_folio is null then
    insert into public.hotel_folios(
      property_id,reservation_id,room_id,folio_type,label,payer_type,payer_name,
      currency,status,is_primary,sort_order
    )
    values(
      v_after.property_id,v_after.id,p_to_room_id,'room',
      'Habitación '||coalesce(v_target_name,p_to_room_id::text),'guest',
      v_after.nombre_huesped,v_after.moneda,'open',true,
      coalesce((select max(sort_order)+1 from public.hotel_folios where reservation_id=v_after.id),1)
    )
    returning id into v_target_folio;
  end if;

  update public.hotel_folios
  set is_primary=false,updated_at=now()
  where reservation_id=p_reserva_id and folio_type='room' and id<>v_target_folio;
  update public.hotel_folios
  set is_primary=true,label='Habitación '||coalesce(v_target_name,p_to_room_id::text),updated_at=now()
  where id=v_target_folio;

  update public.reservas r
  set habitaciones_detalle=(
    select coalesce(jsonb_agg(
      case
        when coalesce(d->>'habitacion_id','')=p_to_room_id::text then
          d || jsonb_build_object(
            'financial_component_only',true,
            'financial_delta',v_delta,
            'financial_delta_source_key',v_key,
            'financial_from_room_name',coalesce(v_source_name,p_from_room_id::text),
            'financial_effective_date',p_effective_date,
            'financial_folio_id',v_target_folio
          )
        when coalesce(d->>'habitacion_id','')=p_from_room_id::text then
          d || jsonb_build_object(
            'financial_folio_id',v_source_folio,
            'financial_base_frozen',true
          )
        else d
      end
      order by ord
    ),'[]'::jsonb)
    from jsonb_array_elements(coalesce(r.habitaciones_detalle,'[]'::jsonb)) with ordinality x(d,ord)
  )
  where r.id=p_reserva_id
  returning * into v_after;

  perform private.hl_apply_room_change_financial_folios_internal(p_reserva_id);
  perform private.hl_reconcile_reservation_rounding(p_reserva_id);
  perform private.hl_apply_room_change_financial_folios_internal(p_reserva_id);
  perform private.hl_rebuild_item_payment_allocations_from_folios(p_reserva_id);

  update public.hotel_reservation_events
  set payload=coalesce(payload,'{}'::jsonb)||jsonb_build_object(
    'source_folio_id',v_source_folio,
    'target_folio_id',v_target_folio,
    'financial_delta_only',true,
    'financial_delta',v_delta,
    'source_folio_preserved',true
  )
  where id=(
    select id from public.hotel_reservation_events
    where reservation_id=p_reserva_id and event_type='room'
    order by created_at desc limit 1
  );

  select * into v_after from public.reservas where id=p_reserva_id;
  return v_after;
end;
$function$;
revoke execute on function public.hl_move_inhouse_group_room_segment_atomic(p_reserva_id bigint, p_from_room_id bigint, p_to_room_id bigint, p_effective_date date, p_reprice boolean) from public,anon;
grant execute on function public.hl_move_inhouse_group_room_segment_atomic(p_reserva_id bigint, p_from_room_id bigint, p_to_room_id bigint, p_effective_date date, p_reprice boolean) to authenticated;

CREATE OR REPLACE FUNCTION public.hl_planning_move_reservation_with_plan_atomic(p_reserva_id bigint, p_habitacion_id bigint, p_fecha_entrada date, p_fecha_salida date DEFAULT NULL::date, p_reprice boolean DEFAULT false)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  before_row public.reservas%rowtype; r public.reservas%rowtype; source_detail jsonb;
  plan_code text; guests integer:=0; booked_night numeric:=0; units integer:=1;
  base_rate numeric:=0; new_rate numeric:=0; plan_delta numeric:=0; next_subtotal numeric:=0;
  next_discount numeric:=0; next_net numeric:=0; next_vat numeric:=0; next_total numeric:=0;
  details jsonb; should_reprice boolean:=false;
begin
  if not exists (select 1 from public.reservas r_gate where r_gate.id=p_reserva_id and private.hl_operational_account_enabled(r_gate.property_id)) then raise exception using errcode='42501',message='La cuenta no tiene acceso operativo a esta reserva.'; end if;
  select * into before_row from public.reservas where id=p_reserva_id for update;
  if not found then raise exception using errcode='P0002',message='Reserva inexistente.'; end if;
  select e into source_detail from jsonb_array_elements(coalesce(before_row.habitaciones_detalle,'[]'::jsonb)) e
  where coalesce(e->>'habitacion_id','')~'^[0-9]+$' and (e->>'habitacion_id')::bigint=before_row.habitacion_id
    and lower(coalesce(e->>'segment_role','active_room')) not in('previous_room','transient_room','cancelled_room','no_show_room')
  order by case when lower(coalesce(e->>'segment_role','active_room'))='active_room' then 0 else 1 end limit 1;

  plan_code:=nullif(source_detail->>'rate_plan_code','');
  guests:=greatest(0,coalesce(nullif(source_detail->>'huespedes','')::integer,before_row.cantidad_huespedes,0));
  booked_night:=coalesce(nullif(source_detail->>'rate_plan_adjustment_booked_per_night','')::numeric,coalesce(nullif(source_detail->>'rate_plan_adjustment_booked_per_person','')::numeric,0)*guests);
  should_reprice:=coalesce(p_reprice,false) or p_fecha_entrada is distinct from before_row.fecha_entrada or p_fecha_salida is distinct from before_row.fecha_salida;
  r:=public.hl_planning_move_reservation_priced_atomic(p_reserva_id,p_habitacion_id,p_fecha_entrada,p_fecha_salida,p_reprice);
  if plan_code is null or not should_reprice then return r; end if;

  units:=case when coalesce(r.tipo_estadia,'overnight')='day_use' then 1 else greatest(1,coalesce(r.noches,p_fecha_salida-p_fecha_entrada,1)) end;
  base_rate:=greatest(0,coalesce(r.tarifa_noche,0)); new_rate:=greatest(0,base_rate+booked_night);
  plan_delta:=round((new_rate-base_rate)*units,2); next_subtotal:=greatest(0,round(coalesce(r.subtotal,0)+plan_delta,2));
  if lower(coalesce(r.descuento_tipo,'')) in('percent','porcentaje','percentage') then
    next_discount:=round(next_subtotal*least(100,greatest(0,coalesce(r.descuento_valor,0)))/100,2);
  elsif lower(coalesce(r.descuento_tipo,'')) in('amount','importe','fixed','fijo') then
    next_discount:=least(next_subtotal,greatest(0,coalesce(r.descuento_valor,r.descuento_importe,0)));
  else next_discount:=least(next_subtotal,greatest(0,coalesce(r.descuento_importe,0))); end if;
  next_net:=round(greatest(0,next_subtotal-next_discount),2);
  next_vat:=case when coalesce(r.impuestos_desglosados,false) then round(next_net*greatest(0,coalesce(r.iva_porcentaje,0))/100,2) else 0 end;
  next_total:=round(next_net+next_vat,2);

  select coalesce(jsonb_agg(case when coalesce(e->>'habitacion_id','')~'^[0-9]+$' and (e->>'habitacion_id')::bigint=p_habitacion_id
    and lower(coalesce(e->>'segment_role','active_room')) not in('previous_room','transient_room','cancelled_room','no_show_room')
    then e||jsonb_build_object('tarifa_base_noche',base_rate,'tarifa_noche',new_rate,'rate_plan_adjustment_booked_per_night',new_rate-base_rate)
    else e end order by ord),'[]'::jsonb)
  into details from jsonb_array_elements(coalesce(r.habitaciones_detalle,'[]'::jsonb)) with ordinality x(e,ord);

  update public.reservas set habitaciones_detalle=details,tarifa_noche=new_rate,subtotal=next_subtotal,
    descuento_importe=next_discount,precio_sin_impuestos_nacionales=next_net,iva_importe=next_vat,precio_total=next_total,
    precio_total_usd=case when coalesce(tipo_cambio,0)>0 then round(next_total/tipo_cambio,2) else precio_total_usd end
  where id=r.id returning * into r;
  perform private.hl_sync_reservation_folios_internal(r.id);
  perform private.hl_rebuild_item_payment_allocations_from_folios(r.id);
  return r;
end;
$function$;
revoke execute on function public.hl_planning_move_reservation_with_plan_atomic(p_reserva_id bigint, p_habitacion_id bigint, p_fecha_entrada date, p_fecha_salida date, p_reprice boolean) from public,anon;
grant execute on function public.hl_planning_move_reservation_with_plan_atomic(p_reserva_id bigint, p_habitacion_id bigint, p_fecha_entrada date, p_fecha_salida date, p_reprice boolean) to authenticated;
commit;
