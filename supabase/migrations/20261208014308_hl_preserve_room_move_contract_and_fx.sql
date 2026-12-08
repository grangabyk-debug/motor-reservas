set local lock_timeout='3s';
do $guard$ begin
if md5(pg_get_functiondef('public.hl_move_reservation_atomic(bigint,bigint,date,date)'::regprocedure)) is distinct from 'd3c36dcb98cce0222191c6a0b88e5256' then raise exception 'Function changed since QA'; end if;
if md5(pg_get_functiondef('private.hl_keep_single_room_move_consistent()'::regprocedure)) is distinct from '6f3703fc20f17ba4bc7b744a16a4aead' then raise exception 'Function changed since QA'; end if;
end $guard$;
CREATE OR REPLACE FUNCTION public.hl_move_reservation_atomic(p_reserva_id bigint, p_habitacion_id bigint, p_fecha_entrada date, p_fecha_salida date DEFAULT NULL::date)
 RETURNS reservas
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_reserva public.reservas%rowtype; v_habitacion public.habitaciones%rowtype; v_old_room_id bigint; v_old_start date; v_old_end date; v_salida date; v_span integer; v_nights integer; v_units integer; v_subtotal numeric; v_descuento numeric; v_total numeric; v_ops jsonb:='{}'::jsonb; v_arrival time; v_departure time; v_cutoff time; v_business_date date; v_start timestamp; v_end timestamp;
begin
  select * into v_reserva from public.reservas where id=p_reserva_id for update; if not found then raise exception 'Reserva inexistente' using errcode='P0002'; end if; if v_reserva.estado='cancelada' then raise exception 'La reserva no se puede mover'; end if; v_old_room_id:=v_reserva.habitacion_id; v_old_start:=v_reserva.fecha_entrada; v_old_end:=v_reserva.fecha_salida;
  select * into v_habitacion from public.habitaciones where id=p_habitacion_id and property_id=v_reserva.property_id and activa is distinct from false; if not found then raise exception 'Habitación no disponible'; end if; if lower(coalesce(v_habitacion.estado,'')) in ('mantenimiento','fuera_servicio') then raise exception 'Habitación fuera de servicio'; end if;
  v_span:=greatest(0,v_reserva.fecha_salida-v_reserva.fecha_entrada); v_salida:=coalesce(p_fecha_salida,p_fecha_entrada+v_span); if v_salida<p_fecha_entrada then raise exception 'La salida no puede ser anterior a la entrada'; end if;
  select coalesce(operational_settings,'{}'::jsonb) into v_ops from public.hotel_os_settings where property_id=v_reserva.property_id; v_ops:=coalesce(v_ops,'{}'::jsonb); v_arrival:=private.hl_safe_time(v_reserva.hora_llegada_estimada,private.hl_safe_time(v_ops->>'checkin_time','14:00'::time)); v_departure:=private.hl_safe_time(v_reserva.hora_salida_estimada,private.hl_safe_time(v_ops->>'checkout_time','10:00'::time)); v_cutoff:=private.hl_safe_time(v_ops->>'business_day_cutoff','05:00'::time); v_start:=p_fecha_entrada::timestamp+v_arrival; v_end:=v_salida::timestamp+v_departure; if v_end<=v_start then raise exception 'La hora de salida debe ser posterior a la hora de entrada'; end if; if coalesce(v_reserva.tipo_estadia,'overnight')='day_use' and v_salida<>p_fecha_entrada then raise exception 'Day Use debe comenzar y terminar el mismo día'; end if; v_business_date:=case when coalesce(v_reserva.tipo_estadia,'overnight')='overnight' and v_arrival<v_cutoff then p_fecha_entrada-1 else p_fecha_entrada end; v_nights:=case when coalesce(v_reserva.tipo_estadia,'overnight')='day_use' then 0 else greatest(1,v_salida-v_business_date) end; v_units:=case when coalesce(v_reserva.tipo_estadia,'overnight')='day_use' then 1 else v_nights end;

  perform private.hl_prepare_checkout_maintenance_ack(p_reserva_id,p_habitacion_id,v_salida);

  if exists(
    select 1 from public.bloqueos b
    where b.habitacion_id=p_habitacion_id
      and b.property_id=v_reserva.property_id
      and tsrange(b.fecha_desde::timestamp,b.fecha_hasta::timestamp,'[)') && tsrange(v_start,v_end,'[)')
      and not (b.fecha_desde=v_salida and lower(trim(coalesce(b.motivo,''))) like 'manten%' and coalesce(v_reserva.late_checkout,false)=false)
  ) then raise exception 'La habitación está bloqueada durante ese horario' using errcode='23P01'; end if;
  if exists(select 1 from public.reservas r where r.id<>v_reserva.id and r.property_id=v_reserva.property_id and r.estado<>'cancelada' and coalesce(r.no_show,false)=false and (r.habitacion_id=p_habitacion_id or p_habitacion_id=any(coalesce(r.habitaciones_ids,array[]::bigint[]))) and tsrange(coalesce(r.ocupacion_desde_local,r.fecha_entrada::timestamp+private.hl_safe_time(r.hora_llegada_estimada,'14:00'::time)),coalesce(r.ocupacion_hasta_local,r.fecha_salida::timestamp+private.hl_safe_time(r.hora_salida_estimada,'10:00'::time)),'[)') && tsrange(v_start,v_end,'[)')) then raise exception 'La habitación ya tiene una reserva durante parte de ese horario' using errcode='23P01'; end if;
  v_subtotal:=greatest(0,coalesce(v_reserva.tarifa_noche,0)*v_units+coalesce(v_reserva.cochera_total,0)+coalesce(v_reserva.extra,0)+coalesce(v_reserva.early_checkin_importe,0)+coalesce(v_reserva.late_checkout_importe,0)); v_descuento:=case when v_reserva.descuento_tipo='porcentaje' then v_subtotal*coalesce(v_reserva.descuento_valor,0)/100 else coalesce(v_reserva.descuento_importe,v_reserva.descuento_valor,0) end; v_total:=greatest(0,v_subtotal-v_descuento);
  -- Room-only changes must not recalculate the agreed monetary snapshot.
  if p_fecha_entrada=v_old_start and v_salida=v_old_end then
    v_subtotal:=v_reserva.subtotal;
    v_descuento:=v_reserva.descuento_importe;
    v_total:=v_reserva.precio_total;
  end if;

  update public.reservas set habitacion_id=p_habitacion_id,alojamiento_id=coalesce(v_habitacion.alojamiento_id,alojamiento_id),fecha_entrada=p_fecha_entrada,fecha_salida=v_salida,noches=v_nights,subtotal=v_subtotal,descuento_importe=v_descuento,precio_total=v_total,precio_total_usd=case when p_fecha_entrada=v_old_start and v_salida=v_old_end then v_reserva.precio_total_usd when upper(coalesce(v_reserva.moneda,'ARS'))='USD' then round(v_total,2) when coalesce(tipo_cambio,0)>1 then round(v_total/tipo_cambio,2) else precio_total_usd end,habitaciones_ids=case when habitaciones_ids is null or cardinality(habitaciones_ids)=0 then array[p_habitacion_id] when v_reserva.habitacion_id=any(habitaciones_ids) then array_replace(habitaciones_ids,v_reserva.habitacion_id,p_habitacion_id) else habitaciones_ids end,habitaciones_detalle=case when jsonb_typeof(habitaciones_detalle)='array' then (select coalesce(jsonb_agg(case when nullif(elem->>'habitacion_id','')::bigint=v_reserva.habitacion_id then elem || jsonb_build_object('habitacion_id',p_habitacion_id,'nombre',v_habitacion.nombre,'categoria_asignada',coalesce(nullif(trim(v_habitacion.tipo),''),'Habitación'),'noches',v_nights) else elem end),'[]'::jsonb) from jsonb_array_elements(habitaciones_detalle) elem) else habitaciones_detalle end where id=v_reserva.id returning * into v_reserva;
  update public.hotel_reservation_guests
  set room_id=case when room_id is null or room_id=v_old_room_id then p_habitacion_id else room_id end,
      stay_from=case when stay_from is null or stay_from=v_old_start or stay_from<v_reserva.fecha_entrada or stay_from>=v_reserva.fecha_salida then v_reserva.fecha_entrada else stay_from end,
      stay_to=case when stay_to is null or stay_to=v_old_end or stay_to<=v_reserva.fecha_entrada or stay_to>v_reserva.fecha_salida then v_reserva.fecha_salida else stay_to end,
      updated_at=now()
  where property_id=v_reserva.property_id
    and reservation_id=v_reserva.id
    and checked_out_at is null
    and (room_id is null or room_id=v_old_room_id);
  return v_reserva;
end;
$function$;

CREATE OR REPLACE FUNCTION private.hl_keep_single_room_move_consistent()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_room_ids bigint[];
  v_room_id bigint;
  v_units integer;
  v_net numeric;
  v_vat numeric;
  v_rate numeric;
  v_final numeric;
begin
  v_room_ids := array(
    select distinct x
    from unnest(coalesce(new.habitaciones_ids, '{}'::bigint[]) || array[new.habitacion_id]::bigint[]) as q(x)
    where x is not null
  );

  if cardinality(coalesce(v_room_ids, '{}'::bigint[])) <> 1 then
    return new;
  end if;

  v_room_id := v_room_ids[1];
  v_units := case
    when coalesce(new.tipo_estadia, 'overnight') = 'day_use' then 0
    else greatest(1, coalesce(new.noches, new.fecha_salida - new.fecha_entrada, 1))
  end;

  if jsonb_typeof(coalesce(new.habitaciones_detalle, '[]'::jsonb)) = 'array' then
    select coalesce(jsonb_agg(
      case
        when coalesce(elem->>'habitacion_id','') ~ '^\d+$'
          and (elem->>'habitacion_id')::bigint = v_room_id
        then elem || jsonb_build_object(
          'habitacion_id', v_room_id,
          'fecha_entrada', new.fecha_entrada,
          'fecha_salida', new.fecha_salida,
          'noches', v_units
        )
        else elem
      end
      order by ord
    ), '[]'::jsonb)
    into new.habitaciones_detalle
    from jsonb_array_elements(coalesce(new.habitaciones_detalle, '[]'::jsonb)) with ordinality as t(elem,ord);
  end if;

  -- Preserve fiscal rounding and FX snapshot if only assignment changed.
  if new.habitacion_id is distinct from old.habitacion_id
    and new.fecha_entrada is not distinct from old.fecha_entrada
    and new.fecha_salida is not distinct from old.fecha_salida
    and new.noches is not distinct from old.noches
    and new.tarifa_noche is not distinct from old.tarifa_noche
    and new.subtotal is not distinct from old.subtotal
    and new.descuento_importe is not distinct from old.descuento_importe
    and new.impuestos_desglosados is not distinct from old.impuestos_desglosados
    and new.iva_porcentaje is not distinct from old.iva_porcentaje
    and new.servicios is not distinct from old.servicios
    and new.moneda is not distinct from old.moneda
    and new.tipo_cambio is not distinct from old.tipo_cambio then
    new.precio_sin_impuestos_nacionales:=old.precio_sin_impuestos_nacionales;
    new.iva_importe:=old.iva_importe;
    new.precio_total:=old.precio_total;
    new.precio_total_usd:=old.precio_total_usd;
    return new;
  end if;

  v_net := greatest(0, coalesce(new.subtotal, new.precio_sin_impuestos_nacionales, new.precio_total, 0) - greatest(0, coalesce(new.descuento_importe,0)));

  if coalesce(new.impuestos_desglosados,false) then
    v_rate := greatest(0, coalesce(new.iva_porcentaje,0));
    v_vat := round(v_net * v_rate / 100, 2);
  else
    v_rate := 0;
    v_vat := 0;
  end if;

  v_final := round(v_net + v_vat, 2);
  new.precio_sin_impuestos_nacionales := round(v_net,2);
  new.iva_importe := v_vat;
  new.precio_total := v_final;
  if upper(coalesce(new.moneda,'ARS'))='USD' then
    new.precio_total_usd:=v_final;
  elsif coalesce(new.tipo_cambio,0) > 1 then
    new.precio_total_usd := round(v_final / new.tipo_cambio,2);
  end if;

  return new;
end;
$function$;
