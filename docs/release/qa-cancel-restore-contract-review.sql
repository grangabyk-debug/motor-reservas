-- Candidate: same dates/rooms, waived or no penalty. Not applied to hosted DB.
CREATE OR REPLACE FUNCTION public.hl_cancel_reservation_policy_atomic(p_reserva_id bigint, p_penalty_status text DEFAULT 'none'::text, p_note text DEFAULT NULL::text)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v public.reservas%rowtype;
  v_policy jsonb;
  v_rule jsonb:='{}'::jsonb;
  v_days integer:=0;
  v_type text:='none';
  v_value numeric:=0;
  v_penalty_gross numeric:=0;
  v_penalty_net numeric:=0;
  v_penalty_tax numeric:=0;
  v_obligation_gross numeric:=0;
  v_obligation_net numeric:=0;
  v_obligation_tax numeric:=0;
  v_paid numeric:=0;
  v_status text:=lower(coalesce(p_penalty_status,'none'));
  v_timezone text:='America/Argentina/Buenos_Aires';
  v_local_date date;
  v_vat_rate numeric:=0;
  v_discount_factor numeric:=1;
  v_penalty_folio uuid;
  v_original_snapshot jsonb;
begin
  if auth.uid() is null then
    raise exception using errcode='42501',message='Tenés que iniciar sesión.';
  end if;

  select * into v from public.reservas where id=p_reserva_id for update;
  if not found then raise exception using errcode='P0002',message='Reserva inexistente.'; end if;
  if not private.user_has_property_role(v.property_id,array['owner','admin','manager','reception']::text[]) then
    raise exception using errcode='42501',message='No tenés permisos para cancelar reservas.';
  end if;
  if v.estado='cancelada' then return v; end if;
  if v.estado in ('alojado','finalizada') or coalesce(v.no_show,false) then
    raise exception using errcode='P0001',message='Este estado no admite cancelación. Para un huésped alojado usá check-out; si no se presentó usá No Show.';
  end if;

  if exists(
    select 1 from public.hotel_finance_documents d
    where d.property_id=v.property_id and d.reservation_id=v.id and coalesce(d.total,0)>0
      and lower(coalesce(d.document_type,'')) not like '%proforma%'
      and lower(coalesce(d.document_type,'')) not like '%presupuesto%'
      and lower(coalesce(d.status,'')) not in ('draft','borrador','cancelled','canceled','cancelada','anulado','anulada','void')
      and (d.issued_at is not null or lower(coalesce(d.status,'')) in ('issued','emitida','emitido','sent','enviada','enviado','paid','pagada','pagado','final','fiscal'))
  ) then
    raise exception using errcode='P0001',message='La reserva tiene un comprobante emitido. Rectificá la facturación antes de cancelarla.';
  end if;

  select coalesce(nullif(settings->'preferences'->>'timezone',''),'America/Argentina/Buenos_Aires')
  into v_timezone
  from public.property_settings where property_id=v.property_id;
  v_timezone:=coalesce(v_timezone,'America/Argentina/Buenos_Aires');
  begin
    v_local_date:=(now() at time zone v_timezone)::date;
  exception when others then
    v_local_date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date;
  end;

  v_local_date:=public.hl_operational_date(v.property_id);
   perform private.hl_sync_reservation_folios_internal(v.id);

  v_policy:=coalesce(v.cancellation_policy_snapshot,'{}'::jsonb);
  v_days:=greatest(0,v.fecha_entrada-v_local_date);
  select x into v_rule
  from jsonb_array_elements(coalesce(v_policy->'cancellation_rules','[]'::jsonb)) x
  where v_days>=coalesce(nullif(x->>'min_days_before','')::integer,0)
  order by coalesce(nullif(x->>'min_days_before','')::integer,0) desc
  limit 1;
  v_rule:=coalesce(v_rule,'{"charge_type":"none","value":0}'::jsonb);
  v_type:=lower(coalesce(v_rule->>'charge_type','none'));
  v_value:=greatest(0,coalesce(nullif(v_rule->>'value','')::numeric,0));

  if v_type='nights' and v_value>0 then
    select coalesce(sum(
      case when coalesce(i.quantity,0)>0
        then (coalesce(i.total,0)/i.quantity)*least(v_value,i.quantity)
        else 0 end
    ),0)
    into v_penalty_gross
    from public.hotel_folio_items i
    where i.property_id=v.property_id
      and i.reservation_id=v.id
      and i.status='active'
      and i.source_type='lodging';

    if coalesce(v.subtotal,0)>0 and coalesce(v.descuento_importe,0)>0 then
      v_discount_factor:=greatest(0,least(1,(v.subtotal-v.descuento_importe)/v.subtotal));
      v_penalty_gross:=v_penalty_gross*v_discount_factor;
    end if;
  elsif v_type='percent' then
    v_penalty_gross:=coalesce(v.precio_total,0)*v_value/100;
  elsif v_type='fixed' then
    v_penalty_gross:=v_value;
  else
    v_penalty_gross:=0;
  end if;
  v_penalty_gross:=round(greatest(0,v_penalty_gross),2);

  if v_status not in ('none','charged','waived') then
    raise exception using errcode='22023',message='Estado de penalidad inválido.';
  end if;
  if v_penalty_gross<=0.01 then
    v_status:='none';
  elsif v_status='none' then
    raise exception using errcode='P0001',message='La política de cancelación prevé una penalidad de '||v_penalty_gross::text||' '||coalesce(v.moneda,'ARS')||'. Indicá si fue cobrada o eximida.';
  end if;

  if v_penalty_gross>0.01 and v_status='charged' then
    select coalesce(sum(greatest(0,coalesce(p.monto,0)-coalesce(p.refunded_amount,0))),0)
    into v_paid
    from public.pagos p
    where p.property_id=v.property_id and p.reserva_id=v.id
      and lower(coalesce(p.estado,'')) not in ('void','anulado','anulada','cancelado','cancelada','cancelled','rejected','rechazado','rechazada');
    if v_paid+0.01<v_penalty_gross then
      raise exception using errcode='P0001',message='Primero registrá el cobro de la penalidad antes de cancelar la reserva.';
    end if;
  end if;

  v_vat_rate:=case when coalesce(v.impuestos_desglosados,false) then greatest(0,coalesce(v.iva_porcentaje,0)) else 0 end;
  if v_penalty_gross>0 and v_vat_rate>0 then
    v_penalty_net:=round(v_penalty_gross/(1+v_vat_rate/100),2);
    v_penalty_tax:=round(v_penalty_gross-v_penalty_net,2);
  else
    v_penalty_net:=v_penalty_gross;
    v_penalty_tax:=0;
  end if;

  if v_status='charged' then
    v_obligation_gross:=v_penalty_gross;
    v_obligation_net:=v_penalty_net;
    v_obligation_tax:=v_penalty_tax;
  else
    v_obligation_gross:=0;
    v_obligation_net:=0;
    v_obligation_tax:=0;
  end if;

  v_original_snapshot:=jsonb_build_object(
    'estado',v.estado,'fecha_entrada',v.fecha_entrada,'fecha_salida',v.fecha_salida,'noches',v.noches,
    'tarifa_noche',v.tarifa_noche,'subtotal',v.subtotal,'descuento_tipo',v.descuento_tipo,
    'descuento_valor',v.descuento_valor,'descuento_importe',v.descuento_importe,
    'precio_sin_impuestos_nacionales',v.precio_sin_impuestos_nacionales,'iva_porcentaje',v.iva_porcentaje,
    'iva_importe',v.iva_importe,'precio_total',v.precio_total,'habitacion_id',v.habitacion_id,
    'descuento_motivo',v.descuento_motivo,'descuento_origen',v.descuento_origen,'descuento_scope',v.descuento_scope,
    'precio_total_usd',v.precio_total_usd,'moneda',v.moneda,'tipo_cambio',v.tipo_cambio,
    'habitaciones_ids',to_jsonb(v.habitaciones_ids),'habitaciones_detalle',v.habitaciones_detalle
  );

  update public.hotel_finance_documents
  set status='void',adjustment_reason=coalesce(adjustment_reason,'Reserva cancelada antes de emitir el borrador.'),updated_at=now()
  where property_id=v.property_id and reservation_id=v.id
    and lower(coalesce(status,'')) in ('draft','borrador') and issued_at is null;

  update public.reservas
  set estado='cancelada',cancelled_at=now(),cancellation_penalty_amount=v_penalty_gross,
      cancellation_penalty_status=v_status,cancellation_note=nullif(trim(coalesce(p_note,'')),''),
      subtotal=v_obligation_net,precio_sin_impuestos_nacionales=v_obligation_net,iva_importe=v_obligation_tax,
      precio_total=v_obligation_gross,
      precio_total_usd=case when coalesce(tipo_cambio,0)>0 then round(v_obligation_gross/tipo_cambio,2) else precio_total_usd end,
      descuento_tipo='none',descuento_valor=0,descuento_importe=0,descuento_motivo=null,descuento_origen=null
  where id=v.id returning * into v;

  v_local_date:=public.hl_operational_date(v.property_id);
   perform private.hl_sync_reservation_folios_internal(v.id);

  select f.id into v_penalty_folio
  from public.hotel_folios f
  where f.reservation_id=v.id and f.status<>'void'
  order by case when f.folio_type='master' then 0 when f.is_primary then 1 when f.folio_type='room' then 2 else 3 end,
           f.sort_order,f.created_at limit 1;

  if v_penalty_gross>0 and v_status='charged' then
    if v_penalty_folio is null then
      insert into public.hotel_folios(property_id,reservation_id,room_id,folio_type,label,payer_type,payer_name,currency,status,is_primary,sort_order)
      values(v.property_id,v.id,v.habitacion_id,'guest','Penalidad de cancelación','guest',v.nombre_huesped,v.moneda,'open',true,1)
      returning id into v_penalty_folio;
    end if;

    insert into public.hotel_folio_items(
      property_id,folio_id,reservation_id,room_id,source_type,source_key,description,detail,service_date,quantity,
      unit_price,discount,tax_rate,tax,subtotal,total,currency,status,metadata
    ) values(
      v.property_id,v_penalty_folio,v.id,null,'fee','cancellation:penalty','Penalidad por cancelación',
      'Política '||coalesce(v_policy->>'name',v_policy->>'code','de cancelación')||' · '||
        case when v_type='nights' then trim(to_char(v_value,'FM999999990.##'))||' noche(s)'
             when v_type='percent' then trim(to_char(v_value,'FM999999990.##'))||'%'
             when v_type='fixed' then 'importe fijo' else 'sin cargo' end,
      v_local_date,1,v_penalty_net,0,v_vat_rate,v_penalty_tax,v_penalty_net,v_penalty_gross,
      coalesce(v.moneda,'ARS'),'active',jsonb_build_object(
        'auto_synced',false,'cancellation_penalty',true,'charge_type',v_type,'rule_value',v_value,
        'gross_amount',v_penalty_gross,'net_amount',v_penalty_net,'tax_amount',v_penalty_tax,'policy',v_policy
      )
    )
    on conflict (reservation_id,source_key) where source_key is not null do update
    set folio_id=excluded.folio_id,room_id=excluded.room_id,description=excluded.description,detail=excluded.detail,
        service_date=excluded.service_date,quantity=excluded.quantity,unit_price=excluded.unit_price,tax_rate=excluded.tax_rate,
        tax=excluded.tax,subtotal=excluded.subtotal,total=excluded.total,currency=excluded.currency,status='active',
        metadata=excluded.metadata,updated_at=now()
    where public.hotel_folio_items.invoice_document_id is null;
  else
    update public.hotel_folio_items set status='void',updated_at=now()
    where reservation_id=v.id and source_key='cancellation:penalty' and invoice_document_id is null;
  end if;

  insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id)
  values(v.property_id,v.id,'cancellation','Reserva cancelada',
    case when v_penalty_gross>0 then case when v_status='waived' then 'Cancelación procesada. La penalidad prevista por política fue eximida.' else 'Cancelación procesada con penalidad según la política asignada.' end
         else 'Cancelación procesada sin cargo según la política asignada.' end,
    jsonb_build_object('cancellation_policy',v_policy,'days_before',v_days,'rule',v_rule,'penalty_amount',v_penalty_gross,
      'penalty_net',v_penalty_net,'penalty_tax',v_penalty_tax,'penalty_status',v_status,'note',p_note,'original_contract',v_original_snapshot),auth.uid());
  return v;
end;
$function$;

CREATE OR REPLACE FUNCTION public.hl_restore_cancelled_reservation_priced_atomic(p_reserva_id bigint, p_fecha_entrada date, p_fecha_salida date, p_habitaciones_ids bigint[], p_confirm_duplicate boolean, p_reprice boolean)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_before public.reservas%rowtype;
  v_after public.reservas%rowtype;
  v_ops jsonb:='{}'::jsonb;
  v_arrival time;
  v_departure time;
  v_cutoff time;
  v_business_date date;
  v_start timestamp;
  v_end timestamp;
  v_nights integer;
  v_old_rooms bigint[];
  v_room_count integer;
  v_selected_count integer;
  v_duplicate public.reservas%rowtype;
  v_dates_changed boolean:=false;
  v_rooms_changed boolean:=false;
  v_recalculate_total boolean:=false;
  v_old_units integer;
  v_new_units integer;
  v_old_lodging numeric:=0;
  v_new_lodging numeric:=0;
  v_non_room numeric:=0;
  v_subtotal numeric;
  v_discount numeric;
  v_net numeric;
  v_vat_rate numeric;
  v_vat numeric;
  v_total numeric;
  v_contract jsonb;
  v_recover_contract boolean:=false;
begin
  if auth.uid() is null then raise exception using errcode='42501',message='Tenés que iniciar sesión.'; end if;
  select * into v_before from public.reservas where id=p_reserva_id for update;
  if not found then raise exception using errcode='P0002',message='Reserva inexistente.'; end if;
  if not private.user_has_property_role(v_before.property_id,array['owner','admin','manager','reception']::text[]) then
    raise exception using errcode='42501',message='No tenés permisos para restaurar reservas.';
  end if;
  if v_before.estado<>'cancelada' then raise exception using errcode='22023',message='Esta reserva ya no está cancelada.'; end if;
  if p_fecha_entrada is null or p_fecha_salida is null or p_fecha_salida<=p_fecha_entrada then
    raise exception using errcode='22007',message='Elegí una fecha de entrada y salida válidas.';
  end if;
  if coalesce(cardinality(p_habitaciones_ids),0)=0 then raise exception using errcode='22023',message='Elegí al menos una habitación.'; end if;

  select coalesce(array_agg(room_id order by first_ord),array[]::bigint[]) into v_old_rooms
  from (
    select room_id,min(ord) first_ord
    from unnest(coalesce(nullif(v_before.habitaciones_ids,array[]::bigint[]),case when v_before.habitacion_id is null then array[]::bigint[] else array[v_before.habitacion_id] end)) with ordinality t(room_id,ord)
    where room_id is not null group by room_id
  ) q;
  if cardinality(v_old_rooms)=0 and v_before.habitacion_id is not null then v_old_rooms:=array[v_before.habitacion_id]; end if;
  v_room_count:=greatest(1,cardinality(v_old_rooms));
  v_selected_count:=cardinality(p_habitaciones_ids);
  if v_selected_count<>v_room_count then raise exception using errcode='22023',message=format('Esta reserva necesita %s habitación(es).',v_room_count); end if;
  if (select count(distinct x) from unnest(p_habitaciones_ids) x)<>v_selected_count then
    raise exception using errcode='22023',message='No podés asignar la misma habitación dos veces.';
  end if;

  select coalesce(operational_settings,'{}'::jsonb) into v_ops from public.hotel_os_settings where property_id=v_before.property_id;
  v_ops:=coalesce(v_ops,'{}'::jsonb);
  v_arrival:=private.hl_safe_time(v_before.hora_llegada_estimada,private.hl_safe_time(v_ops->>'checkin_time','14:00'::time));
  v_departure:=private.hl_safe_time(v_before.hora_salida_estimada,private.hl_safe_time(v_ops->>'checkout_time','10:00'::time));
  v_cutoff:=private.hl_safe_time(v_ops->>'business_day_cutoff','05:00'::time);
  v_start:=p_fecha_entrada::timestamp+v_arrival;
  v_end:=p_fecha_salida::timestamp+v_departure;
  if v_end<=v_start then raise exception using errcode='22007',message='La salida debe ser posterior a la entrada.'; end if;
  v_business_date:=case when coalesce(v_before.tipo_estadia,'overnight')='overnight' and v_arrival<v_cutoff then p_fecha_entrada-1 else p_fecha_entrada end;
  v_nights:=case when coalesce(v_before.tipo_estadia,'overnight')='day_use' then 0 else greatest(1,p_fecha_salida-v_business_date) end;
  v_old_units:=case when coalesce(v_before.tipo_estadia,'overnight')='day_use' then 1 else greatest(1,coalesce(v_before.noches,v_before.fecha_salida-v_before.fecha_entrada,1)) end;
  v_new_units:=case when coalesce(v_before.tipo_estadia,'overnight')='day_use' then 1 else greatest(1,v_nights) end;

  select * into v_duplicate from public.reservas r
  where r.id<>v_before.id and r.property_id=v_before.property_id and r.estado not in('cancelada','fusionada') and coalesce(r.no_show,false)=false
    and r.fecha_entrada<p_fecha_salida and r.fecha_salida>p_fecha_entrada
    and ((v_before.guest_profile_id is not null and r.guest_profile_id=v_before.guest_profile_id)
      or (nullif(lower(trim(v_before.email_huesped)),'') is not null and lower(trim(r.email_huesped))=lower(trim(v_before.email_huesped)))
      or (length(regexp_replace(coalesce(v_before.telefono_huesped,''),'\D','','g'))>=6 and regexp_replace(coalesce(r.telefono_huesped,''),'\D','','g')=regexp_replace(coalesce(v_before.telefono_huesped,''),'\D','','g'))
      or (nullif(lower(trim(v_before.nombre_huesped)),'') is not null and lower(trim(r.nombre_huesped))=lower(trim(v_before.nombre_huesped))))
  order by r.created_at desc limit 1;
  if found and not coalesce(p_confirm_duplicate,false) then
    raise exception using errcode='P0001',message=format('Ya existe una reserva similar activa (%s) para esas fechas. Confirmá explícitamente si querés restaurar igualmente.',coalesce(v_duplicate.numero_reserva,v_duplicate.id::text));
  end if;

  if exists(
    select 1 from unnest(p_habitaciones_ids) u(room_id)
    left join public.habitaciones h on h.id=u.room_id and h.property_id=v_before.property_id
    where h.id is null or h.activa is false or lower(coalesce(h.estado,'')) in('mantenimiento','fuera_servicio')
  ) then raise exception using errcode='P0001',message='Una de las habitaciones elegidas no está disponible para vender.'; end if;

  if exists(
    select 1 from unnest(p_habitaciones_ids) u(room_id)
    join public.bloqueos b on b.habitacion_id=u.room_id and b.property_id=v_before.property_id
    where tsrange(b.fecha_desde::timestamp,b.fecha_hasta::timestamp,'[)') && tsrange(v_start,v_end,'[)')
      and not (b.fecha_desde=p_fecha_salida and lower(trim(coalesce(b.motivo,''))) like 'manten%' and coalesce(v_before.late_checkout,false)=false)
  ) then raise exception using errcode='23P01',message='Una de las habitaciones elegidas tiene un bloqueo durante esas fechas.'; end if;

  if exists(
    select 1 from unnest(p_habitaciones_ids) u(room_id)
    join public.reservas r on r.id<>v_before.id and r.property_id=v_before.property_id and r.estado not in('cancelada','fusionada') and coalesce(r.no_show,false)=false
      and (r.habitacion_id=u.room_id or u.room_id=any(coalesce(r.habitaciones_ids,array[]::bigint[])))
    where tsrange(coalesce(r.ocupacion_desde_local,r.fecha_entrada::timestamp+private.hl_safe_time(r.hora_llegada_estimada,'14:00'::time)),coalesce(r.ocupacion_hasta_local,r.fecha_salida::timestamp+private.hl_safe_time(r.hora_salida_estimada,'10:00'::time)),'[)')
      && tsrange(v_start,v_end,'[)')
  ) then raise exception using errcode='23P01',message='Una de las habitaciones elegidas ya está ocupada durante parte de esas fechas.'; end if;

  v_dates_changed:=p_fecha_entrada is distinct from v_before.fecha_entrada or p_fecha_salida is distinct from v_before.fecha_salida;
  v_rooms_changed:=p_habitaciones_ids is distinct from v_old_rooms;
  v_recalculate_total:=coalesce(p_reprice,false) or v_dates_changed;
  -- Recover exact original contract for an unchanged, non-penalized stay.
  select e.payload->'original_contract' into v_contract
    from public.hotel_reservation_events e
    where e.property_id=v_before.property_id and e.reservation_id=v_before.id
      and e.event_type='cancellation'
      and e.created_at>=coalesce(v_before.cancelled_at,e.created_at)
    order by e.created_at desc,e.id desc limit 1;
  if not v_recalculate_total and not v_rooms_changed
    and coalesce(v_before.cancellation_penalty_status,'none') in('none','waived') then
    if jsonb_typeof(v_contract)='object'
      and v_contract->>'fecha_entrada'=v_before.fecha_entrada::text
      and v_contract->>'fecha_salida'=v_before.fecha_salida::text
      and v_contract->>'precio_total' is not null
      and v_contract->>'subtotal' is not null
      and v_contract->>'precio_sin_impuestos_nacionales' is not null
      and v_contract->>'iva_importe' is not null then
      if coalesce((v_contract->>'descuento_importe')::numeric,0)>0
        and nullif(trim(v_contract->>'descuento_motivo'),'') is null then
        raise exception 'No se encontró el motivo original del descuento. Revisá el contrato antes de restaurar.';
      end if;
      v_recover_contract:=true;
    elsif coalesce(v_before.precio_total,0)=0 then
      raise exception 'No encontramos el importe original de esta reserva cancelada. Revisá la tarifa antes de restaurar.';
    end if;
  end if;

  if jsonb_typeof(v_before.habitaciones_detalle)='array' then
    select coalesce(sum(
      (case when coalesce(elem->>'tarifa_noche','')~'^-?[0-9]+([.][0-9]+)?$' then (elem->>'tarifa_noche')::numeric else 0 end)
      * greatest(1,case when coalesce(elem->>'noches','')~'^\d+$' then (elem->>'noches')::integer else v_old_units end)
    ),0) into v_old_lodging from jsonb_array_elements(v_before.habitaciones_detalle) elem;
  end if;
  if coalesce(v_old_lodging,0)<=0 then v_old_lodging:=greatest(0,coalesce(v_before.tarifa_noche,0)*v_old_units*v_room_count); end if;
  v_non_room:=greatest(0,coalesce(v_before.subtotal,0)-v_old_lodging);

  if coalesce(p_reprice,false) then
    select coalesce(sum(q.net_total),0) into v_new_lodging
    from unnest(p_habitaciones_ids) u(room_id)
    cross join lateral private.hl_calendar_room_pricing(v_before.property_id,u.room_id,p_fecha_entrada,p_fecha_salida) q;
  elsif v_dates_changed then
    if jsonb_typeof(v_before.habitaciones_detalle)='array' then
      select coalesce(sum(
        (case when coalesce(elem->>'tarifa_noche','')~'^-?[0-9]+([.][0-9]+)?$' then (elem->>'tarifa_noche')::numeric else 0 end)
        * v_new_units
      ),0) into v_new_lodging from jsonb_array_elements(v_before.habitaciones_detalle) elem;
    end if;
    if coalesce(v_new_lodging,0)<=0 then v_new_lodging:=greatest(0,coalesce(v_before.tarifa_noche,0)*v_new_units*v_room_count); end if;
  else
    v_new_lodging:=v_old_lodging;
  end if;

  if v_recalculate_total then
    v_subtotal:=round(greatest(0,v_new_lodging+v_non_room),2);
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
  end if;

  update public.reservas
  set estado='confirmada',
      no_show=false,
      cancelled_at=null,
      fecha_entrada=p_fecha_entrada,
      fecha_salida=p_fecha_salida,
      noches=v_nights,
      habitacion_id=p_habitaciones_ids[1],
      habitaciones_ids=p_habitaciones_ids,
      room_checkout_dates='{}'::jsonb,
      tarifa_noche=case when coalesce(p_reprice,false) then round(v_new_lodging/greatest(1,v_new_units*v_room_count),6) else tarifa_noche end,
      subtotal=case when v_recalculate_total then v_subtotal else subtotal end,
      descuento_importe=case when v_recalculate_total then v_discount else descuento_importe end,
      precio_sin_impuestos_nacionales=case when v_recalculate_total then v_net else precio_sin_impuestos_nacionales end,
      iva_importe=case when v_recalculate_total then v_vat else iva_importe end,
      precio_total=case when v_recalculate_total then v_total else precio_total end,
      precio_total_usd=case when v_recalculate_total and coalesce(tipo_cambio,0)>0 then round(v_total/tipo_cambio,2) else precio_total_usd end,
      habitaciones_detalle=case when jsonb_typeof(habitaciones_detalle)='array' then (
        select coalesce(jsonb_agg(
          case when nullif(elem->>'habitacion_id','') is not null
             and nullif(elem->>'habitacion_id','')~'^\d+$'
             and array_position(v_old_rooms,(elem->>'habitacion_id')::bigint) is not null then
            elem||jsonb_build_object(
              'habitacion_id',p_habitaciones_ids[array_position(v_old_rooms,(elem->>'habitacion_id')::bigint)],
              'nombre',(select h.nombre from public.habitaciones h where h.id=p_habitaciones_ids[array_position(v_old_rooms,(elem->>'habitacion_id')::bigint)]),
              'categoria_asignada',(select coalesce(nullif(trim(h.tipo),''),'Habitación') from public.habitaciones h where h.id=p_habitaciones_ids[array_position(v_old_rooms,(elem->>'habitacion_id')::bigint)]),
              'fecha_entrada',p_fecha_entrada,
              'fecha_salida',p_fecha_salida,
              'noches',v_nights,
              'tarifa_noche',case when coalesce(p_reprice,false)
                then (select q.avg_rate from private.hl_calendar_room_pricing(v_before.property_id,p_habitaciones_ids[array_position(v_old_rooms,(elem->>'habitacion_id')::bigint)],p_fecha_entrada,p_fecha_salida) q)
                else coalesce(nullif(elem->>'tarifa_noche','')::numeric,v_before.tarifa_noche,0) end,
              'tarifas_por_noche',case
                when coalesce(p_reprice,false) then (
                  select coalesce(jsonb_agg(jsonb_build_object('fecha',rc.stay_date,'fuente','calendar_room','tarifa_neta',rc.price) order by rc.stay_date),'[]'::jsonb)
                  from public.hotel_rate_calendar rc
                  where rc.property_id=v_before.property_id
                    and rc.habitacion_id=p_habitaciones_ids[array_position(v_old_rooms,(elem->>'habitacion_id')::bigint)]
                    and rc.stay_date>=p_fecha_entrada and rc.stay_date<p_fecha_salida
                )
                when v_dates_changed then (
                  select coalesce(jsonb_agg(jsonb_build_object('fecha',d::date,'fuente','restored_keep_rate','tarifa_neta',coalesce(nullif(elem->>'tarifa_noche','')::numeric,v_before.tarifa_noche,0)) order by d),'[]'::jsonb)
                  from generate_series(p_fecha_entrada::timestamp,(p_fecha_salida-1)::timestamp,interval '1 day') d
                )
                else coalesce(elem->'tarifas_por_noche','[]'::jsonb)
              end
            )
          else elem end order by ord
        ),'[]'::jsonb)
        from jsonb_array_elements(habitaciones_detalle) with ordinality t(elem,ord)
      ) else habitaciones_detalle end
  where id=v_before.id returning * into v_after;

  if v_recover_contract then
    update public.reservas set
      subtotal=(v_contract->>'subtotal')::numeric,
      descuento_tipo=coalesce(v_contract->>'descuento_tipo','none'),
      descuento_valor=coalesce((v_contract->>'descuento_valor')::numeric,0),
      descuento_importe=coalesce((v_contract->>'descuento_importe')::numeric,0),
      descuento_motivo=v_contract->>'descuento_motivo',
      descuento_origen=v_contract->>'descuento_origen',
      descuento_scope=coalesce(nullif(v_contract->'descuento_scope','null'::jsonb),'{}'::jsonb),
      precio_sin_impuestos_nacionales=(v_contract->>'precio_sin_impuestos_nacionales')::numeric,
      iva_importe=(v_contract->>'iva_importe')::numeric,
      precio_total=(v_contract->>'precio_total')::numeric,
      precio_total_usd=case when v_contract ? 'precio_total_usd' then (v_contract->>'precio_total_usd')::numeric when moneda='USD' then (v_contract->>'precio_total')::numeric when tipo_cambio>1 then round((v_contract->>'precio_total')::numeric/tipo_cambio,2) else precio_total_usd end
    where id=v_after.id and property_id=v_after.property_id returning * into v_after;
  end if;
  perform private.hl_sync_reservation_folios_internal(v_after.id);
  insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id)
  values(
    v_after.property_id,v_after.id,'reservation_restored','Reserva restaurada',
    case when coalesce(p_reprice,false) then 'La reserva cancelada volvió a estado confirmada y tomó la tarifa vigente de la nueva asignación.'
         else 'La reserva cancelada volvió a estado confirmada manteniendo la tarifa acordada.' end,
    jsonb_build_object(
      'old_start',v_before.fecha_entrada,'old_end',v_before.fecha_salida,
      'new_start',p_fecha_entrada,'new_end',p_fecha_salida,
      'old_rooms',v_old_rooms,'new_rooms',p_habitaciones_ids,
      'duplicate_override',coalesce(p_confirm_duplicate,false),
      'rate_action',case when coalesce(p_reprice,false) then 'reprice' else 'keep' end,
      'old_rate',v_before.tarifa_noche,'new_rate',v_after.tarifa_noche,
      'old_total',v_before.precio_total,'new_total',v_after.precio_total
    ),auth.uid()
  );
  return v_after;
end;
$function$;
