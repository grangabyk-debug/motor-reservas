-- Prospective-only fiscal consistency: no historical rows are updated.
CREATE OR REPLACE FUNCTION public.hl_planning_move_reservation_priced_atomic(p_reserva_id bigint, p_habitacion_id bigint, p_fecha_entrada date, p_fecha_salida date DEFAULT NULL::date, p_reprice boolean DEFAULT false)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_before public.reservas%rowtype;
  v_after public.reservas%rowtype;
  v_room public.habitaciones%rowtype;
  v_group uuid:=gen_random_uuid();
  v_action text;
  v_room_changed boolean;
  v_date_changed boolean;
  v_should_reprice boolean;
  v_old_units integer;
  v_old_lodging numeric;
  v_non_room numeric;
  v_cal_nights integer;
  v_cal_net numeric;
  v_cal_avg numeric;
  v_subtotal numeric;
  v_discount numeric;
  v_net numeric;
  v_vat_rate numeric;
  v_vat numeric;
  v_total numeric;
  v_active_room_count integer:=0;
  v_stored_room_count integer:=0;
begin
  if auth.uid() is null then raise exception using errcode='42501',message='Tenés que iniciar sesión.'; end if;
  select * into v_before from public.reservas where id=p_reserva_id for update;
  if not found then raise exception using errcode='P0002',message='Reserva inexistente.'; end if;
  if not private.user_has_property_role(v_before.property_id,array['owner','admin','manager','reception']::text[]) then
    raise exception using errcode='42501',message='No tenés permisos para operar el Planning.';
  end if;
  if v_before.estado in('cancelada','finalizada','fusionada') or coalesce(v_before.no_show,false) then
    raise exception using errcode='P0001',message='La reserva ya no admite este cambio.';
  end if;
  v_stored_room_count:=coalesce(cardinality(v_before.habitaciones_ids),case when v_before.habitacion_id is null then 0 else 1 end);
  select count(*) into v_active_room_count
  from unnest(coalesce(v_before.habitaciones_ids,case when v_before.habitacion_id is null then array[]::bigint[] else array[v_before.habitacion_id]::bigint[] end)) rid
  where not (coalesce(v_before.room_checkout_dates,'{}'::jsonb) ? rid::text);
  if v_active_room_count>1 then
    raise exception using errcode='22023',message='La reserva tiene varias habitaciones activas. Modificá cada habitación desde la ficha grupal.';
  end if;
  if v_stored_room_count>v_active_room_count then
    if p_fecha_entrada is distinct from v_before.fecha_entrada or p_fecha_salida is distinct from v_before.fecha_salida then
      raise exception using errcode='22023',message='La reserva tiene historial de cambios de habitación. Modificá las fechas desde los tramos para no perder ese historial.';
    end if;
    if p_habitacion_id is distinct from v_before.habitacion_id then
      return public.hl_change_group_reservation_room_atomic(v_before.id,v_before.habitacion_id,p_habitacion_id,coalesce(p_reprice,false));
    end if;
  end if;
  if p_fecha_entrada is null or p_fecha_salida is null or p_fecha_salida<=p_fecha_entrada then
    raise exception using errcode='22007',message='La nueva estadía necesita entrada y salida válidas.';
  end if;

  if exists(
    select 1 from public.hotel_finance_documents d
    where d.property_id=v_before.property_id and d.reservation_id=v_before.id and coalesce(d.total,0)>0
      and lower(coalesce(d.document_type,'')) not like '%proforma%'
      and lower(coalesce(d.document_type,'')) not like '%presupuesto%'
      and lower(coalesce(d.status,'')) not in('draft','borrador','cancelled','canceled','cancelada','anulado','anulada','void')
      and (d.issued_at is not null or lower(coalesce(d.status,'')) in('issued','emitida','emitido','sent','enviada','enviado','paid','pagada','pagado','final','fiscal'))
  ) then raise exception using errcode='P0001',message='La estadía ya tiene un comprobante emitido. Rectificá la facturación antes de cambiar habitación, fechas o tarifa.'; end if;

  select * into v_room from public.habitaciones where id=p_habitacion_id and property_id=v_before.property_id and activa is distinct from false;
  if not found then raise exception using errcode='P0002',message='Habitación inexistente o inactiva.'; end if;

  v_room_changed:=p_habitacion_id is distinct from v_before.habitacion_id;
  v_date_changed:=p_fecha_entrada is distinct from v_before.fecha_entrada or p_fecha_salida is distinct from v_before.fecha_salida;
  v_should_reprice:=coalesce(p_reprice,false) or v_date_changed;
  v_action:=case when not v_room_changed and v_date_changed then 'resize' else 'move' end;

  v_old_units:=case when coalesce(v_before.tipo_estadia,'overnight')='day_use' then 1 else greatest(1,coalesce(v_before.noches,v_before.fecha_salida-v_before.fecha_entrada,1)) end;
  v_old_lodging:=greatest(0,coalesce(v_before.tarifa_noche,0)*v_old_units);
  -- Recover pre-discount subtotal from the fiscal snapshot rather than subtracting
  -- the discount again on legacy rows where subtotal was stored net.
  v_non_room:=greatest(0,case
    when coalesce(v_before.impuestos_desglosados,false) and v_before.precio_sin_impuestos_nacionales is not null
      then v_before.precio_sin_impuestos_nacionales+greatest(0,coalesce(v_before.descuento_importe,0))
    else coalesce(v_before.subtotal,0) end-v_old_lodging);

  v_after:=public.hl_move_reservation_atomic(p_reserva_id,p_habitacion_id,p_fecha_entrada,p_fecha_salida);

  if v_should_reprice then
    select q.nights,q.net_total,q.avg_rate into v_cal_nights,v_cal_net,v_cal_avg
    from private.hl_calendar_room_pricing(v_before.property_id,p_habitacion_id,p_fecha_entrada,p_fecha_salida) q;
    v_subtotal:=round(greatest(0,v_cal_net+v_non_room),2);
    if lower(coalesce(v_before.descuento_tipo,'')) in('percent','porcentaje','percentage') then
      v_discount:=round(v_subtotal*least(100,greatest(0,coalesce(v_before.descuento_valor,0)))/100,2);
    elsif lower(coalesce(v_before.descuento_tipo,'')) in('amount','importe','fixed','fijo') then
      v_discount:=least(v_subtotal,greatest(0,coalesce(v_before.descuento_importe,v_before.descuento_valor,0)));
    else
      v_discount:=least(v_subtotal,greatest(0,coalesce(v_before.descuento_importe,0)));
    end if;
    v_net:=round(greatest(0,v_subtotal-v_discount),2);
    v_vat_rate:=case when coalesce(v_before.impuestos_desglosados,false) then greatest(0,coalesce(v_before.iva_porcentaje,0)) else 0 end;
    v_vat:=case when coalesce(v_before.impuestos_desglosados,false) then round(v_net*v_vat_rate/100,2) else 0 end;
    v_total:=round(v_net+v_vat,2);

    update public.reservas
    set tarifa_noche=v_cal_avg,
        subtotal=v_subtotal,
        descuento_importe=v_discount,
        precio_sin_impuestos_nacionales=v_net,
        iva_importe=v_vat,
        precio_total=v_total,
        precio_total_usd=case when coalesce(tipo_cambio,0)>0 then round(v_total/tipo_cambio,2) else precio_total_usd end,
        habitaciones_detalle=case when jsonb_typeof(habitaciones_detalle)='array' then (
          select coalesce(jsonb_agg(
            case when coalesce(elem->>'habitacion_id','')~'^\d+$' and (elem->>'habitacion_id')::bigint=p_habitacion_id
              then elem||jsonb_build_object(
                'nombre',v_room.nombre,
                'categoria_asignada',coalesce(nullif(trim(v_room.tipo),''),'Habitación'),
                'fecha_entrada',p_fecha_entrada,
                'fecha_salida',p_fecha_salida,
                'noches',v_cal_nights,
                'tarifa_noche',v_cal_avg
              )
              else elem end order by ord
          ),'[]'::jsonb)
          from jsonb_array_elements(habitaciones_detalle) with ordinality t(elem,ord)
        ) else habitaciones_detalle end
    where id=v_after.id returning * into v_after;
  elsif v_room_changed then
    update public.reservas
    set habitaciones_detalle=case when jsonb_typeof(habitaciones_detalle)='array' then (
      select coalesce(jsonb_agg(
        case when coalesce(elem->>'habitacion_id','')~'^\d+$' and (elem->>'habitacion_id')::bigint=p_habitacion_id
          then elem||jsonb_build_object('nombre',v_room.nombre,'categoria_asignada',coalesce(nullif(trim(v_room.tipo),''),'Habitación'))
          else elem end order by ord
      ),'[]'::jsonb)
      from jsonb_array_elements(habitaciones_detalle) with ordinality t(elem,ord)
    ) else habitaciones_detalle end
    where id=v_after.id returning * into v_after;
  end if;

  perform private.hl_sync_reservation_folios_internal(v_after.id);
  insert into public.hotel_planning_operation_log(operation_group,property_id,action,reservation_id,before_state,after_state,meta,created_by)
  values(v_group,v_before.property_id,v_action,v_before.id,private.hl_planning_reservation_state(v_before),private.hl_planning_reservation_state(v_after),
    jsonb_build_object('guest',v_before.nombre_huesped,'code',v_before.numero_reserva,'reprice',v_should_reprice,'old_room_id',v_before.habitacion_id,'new_room_id',p_habitacion_id,'old_rate',v_before.tarifa_noche,'new_rate',v_after.tarifa_noche,'old_start',v_before.fecha_entrada,'old_end',v_before.fecha_salida,'new_start',p_fecha_entrada,'new_end',p_fecha_salida),auth.uid());
  return v_after;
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
  if new.fecha_entrada is not distinct from old.fecha_entrada
    and new.fecha_salida is not distinct from old.fecha_salida
    and new.noches is not distinct from old.noches
    and new.tarifa_noche is not distinct from old.tarifa_noche
    and new.subtotal is not distinct from old.subtotal
    and new.descuento_importe is not distinct from old.descuento_importe
    and new.impuestos_desglosados is not distinct from old.impuestos_desglosados
    and new.iva_porcentaje is not distinct from old.iva_porcentaje
    and new.servicios is not distinct from old.servicios
    and new.early_checkin_importe is not distinct from old.early_checkin_importe
    and new.late_checkout_importe is not distinct from old.late_checkout_importe
    and new.cochera_total is not distinct from old.cochera_total
    and new.mascotas_total is not distinct from old.mascotas_total
    and new.extra is not distinct from old.extra
    and new.moneda is not distinct from old.moneda
    and new.tipo_cambio is not distinct from old.tipo_cambio then
    new.precio_sin_impuestos_nacionales:=old.precio_sin_impuestos_nacionales;
    new.iva_importe:=old.iva_importe;
    new.precio_total:=old.precio_total;
    new.precio_total_usd:=old.precio_total_usd;
    return new;
  end if;

  -- subtotal is pre-discount for new records; some historical service updates stored net instead.
  if new.subtotal is not distinct from old.subtotal
    and new.descuento_importe is not distinct from old.descuento_importe
    and old.precio_sin_impuestos_nacionales is not null
    and abs(coalesce(old.subtotal,0)-old.precio_sin_impuestos_nacionales)<0.005 then
    v_net := greatest(0, old.precio_sin_impuestos_nacionales);
  else
    v_net := greatest(0, coalesce(new.subtotal, new.precio_sin_impuestos_nacionales, new.precio_total, 0) - greatest(0, coalesce(new.descuento_importe,0)));
  end if;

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

CREATE OR REPLACE FUNCTION private.hl_reconcile_reservation_service_tax_totals()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_old_services numeric := 0;
  v_new_services numeric := 0;
  v_delta numeric := 0;
  v_old_net numeric := 0;
  v_new_net numeric := 0;
  v_corrected_net numeric := 0;
  v_rate numeric := 0;
  v_old_tax numeric := 0;
  v_corrected_tax numeric := 0;
begin
  if new.servicios is not distinct from old.servicios then
    return new;
  end if;

  if not coalesce(new.impuestos_desglosados,false) then
    return new;
  end if;

  v_old_services := private.hl_services_base_total(old.servicios);
  v_new_services := private.hl_services_base_total(new.servicios);
  v_delta := v_new_services - v_old_services;

  if abs(v_delta) < 0.005 then
    return new;
  end if;

  v_old_net := coalesce(
    old.precio_sin_impuestos_nacionales,
    old.subtotal,
    greatest(coalesce(old.precio_total,0)-coalesce(old.iva_importe,0),0),
    0
  );
  v_new_net := coalesce(new.precio_sin_impuestos_nacionales,new.subtotal,v_old_net);
  v_rate := greatest(0,coalesce(new.iva_porcentaje,0));
  v_old_tax := greatest(0,coalesce(old.iva_importe,0));

  if abs(v_new_net-v_old_net) < 0.005 then
    v_corrected_net := greatest(0,v_old_net+v_delta);
    v_corrected_tax := greatest(0,round(v_old_tax + round(v_delta*v_rate/100,2),2));
  elsif abs((v_new_net-v_old_net)-v_delta) < 0.005 then
    -- El caller ya incorporó exactamente el cambio de servicios al neto.
    -- Conservamos el redondeo fiscal acumulado y aplicamos sólo el IVA incremental.
    v_corrected_net := greatest(0,v_new_net);
    v_corrected_tax := greatest(0,round(v_old_tax + round(v_delta*v_rate/100,2),2));
  else
    -- Hay además un cambio comercial ajeno a servicios: recalcular desde la nueva base.
    v_corrected_net := greatest(0,v_new_net);
    v_corrected_tax := round(v_corrected_net*v_rate/100,2);
  end if;

  -- Preserve the pre-discount subtotal expected by planning and room operations.
  new.subtotal := round(v_corrected_net+greatest(0,coalesce(new.descuento_importe,0)),2);
  new.precio_sin_impuestos_nacionales := round(v_corrected_net,2);
  new.iva_importe := round(v_corrected_tax,2);
  new.precio_total := round(v_corrected_net+v_corrected_tax,2);

  return new;
end;
$function$;
