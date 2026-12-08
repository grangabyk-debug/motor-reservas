-- Candidate for review. Not a migration.
CREATE OR REPLACE FUNCTION public.hl_checkin_reservation_rooms_atomic(p_reserva_id bigint, p_room_ids bigint[])
 RETURNS reservas
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v public.reservas%rowtype;
  v_all_room_ids bigint[]:=array[]::bigint[];
  v_requested bigint[]:=array[]::bigint[];
  v_pending bigint[]:=array[]::bigint[];
  v_explicit_checked bigint[]:=array[]::bigint[];
  v_after_checked bigint[]:=array[]::bigint[];
  v_bad_rooms text;
  v_dirty_rooms text;
  v_timezone text:='America/Argentina/Buenos_Aires';
  v_local_date date;
  v_stay_date date;
  v_civil_now timestamp;
  v_policy text:='allow';
  v_is_manager boolean:=false;
  v_now timestamptz:=now();
  v_details jsonb;
  v_room_names text;
  v_pending_names text;
  v_future_rooms text;
  v_expired_rooms text;
  v_total integer:=0;
  v_room_id bigint;
  v_previous text;
begin
  if auth.uid() is null then
    raise exception using errcode='42501',message='Tenés que iniciar sesión.';
  end if;

  select * into v
  from public.reservas
  where id=p_reserva_id
  for update;

  if not found then
    raise exception using errcode='P0002',message='Reserva inexistente.';
  end if;

  if not private.user_has_property_role(v.property_id,array['owner','admin','manager','reception','night_audit']::text[]) then
    raise exception using errcode='42501',message='No tenés permisos para realizar el check-in.';
  end if;

  if v.estado in('cancelada','finalizada') or coalesce(v.no_show,false) then
    raise exception using errcode='P0001',message='La reserva no admite check-in en su estado actual.';
  end if;

  select
    coalesce(nullif(settings->'preferences'->>'timezone',''),'America/Argentina/Buenos_Aires'),
    coalesce(nullif(settings->'preferences'->>'checkin_dirty_room_policy',''),'allow')
  into v_timezone,v_policy
  from public.property_settings
  where property_id=v.property_id;

  v_timezone:=coalesce(v_timezone,'America/Argentina/Buenos_Aires');
  v_policy:=lower(coalesce(v_policy,'allow'));

  begin
    v_civil_now:=v_now at time zone v_timezone;
  exception when others then
    v_civil_now:=v_now at time zone 'America/Argentina/Buenos_Aires';
  end;

  v_local_date:=public.hl_operational_date(v.property_id,v_now);
  v_stay_date:=case when v.tipo_estadia='day_use' then v_civil_now::date else v_local_date end;

  if v.fecha_entrada>v_stay_date then
    raise exception using errcode='P0001',message='El check-in no puede realizarse antes de la fecha de llegada.';
  end if;
  if v.fecha_salida<v_stay_date then
    raise exception using errcode='P0001',message='La estadía ya quedó fuera de fecha. Revisá las fechas antes del check-in.';
  end if;

  v_all_room_ids:=case
    when v.habitaciones_ids is not null and cardinality(v.habitaciones_ids)>0 then v.habitaciones_ids
    when v.habitacion_id is not null then array[v.habitacion_id]
    else array[]::bigint[]
  end;

  select coalesce(array_agg(room_id order by room_id),array[]::bigint[])
  into v_all_room_ids
  from (
    select distinct x as room_id
    from unnest(v_all_room_ids) x
    where not (coalesce(v.room_checkout_dates,'{}'::jsonb) ? x::text)
      and not exists(
        select 1
        from jsonb_array_elements(coalesce(v.habitaciones_detalle,'[]'::jsonb)) e
        where coalesce(e->>'habitacion_id','') ~ '^\d+$'
          and (e->>'habitacion_id')::bigint=x
          and lower(coalesce(e->>'segment_role','')) in('previous_room','transient_room')
      )
  ) active_rooms;

  v_total:=cardinality(v_all_room_ids);
  if v_total=0 then
    raise exception using errcode='P0001',message='Asigná una habitación antes de hacer el check-in.';
  end if;

  if p_room_ids is null or cardinality(p_room_ids)=0 then
    v_requested:=v_all_room_ids;
  else
    if exists(
      select 1
      from unnest(p_room_ids) x
      where not (x=any(v_all_room_ids))
    ) then
      raise exception using errcode='22023',message='Hay una habitación seleccionada que no pertenece al tramo activo de esta reserva.';
    end if;
    select coalesce(array_agg(distinct x order by x),array[]::bigint[])
      into v_requested
    from unnest(p_room_ids) x;
  end if;

  select coalesce(array_agg(distinct (e->>'habitacion_id')::bigint order by (e->>'habitacion_id')::bigint),array[]::bigint[])
  into v_explicit_checked
  from jsonb_array_elements(coalesce(v.habitaciones_detalle,'[]'::jsonb)) e
  where coalesce(e->>'habitacion_id','') ~ '^\d+$'
    and (e->>'habitacion_id')::bigint=any(v_all_room_ids)
    and nullif(e->>'checked_in_at','') is not null
    and lower(coalesce(e->>'segment_role','active_room')) not in('previous_room','transient_room');

  -- Las reservas alojadas antes de incorporar el check-in por habitación se consideran completas.
  if v.estado='alojado' and cardinality(v_explicit_checked)=0 then
    return v;
  end if;

  select coalesce(array_agg(x order by x),array[]::bigint[])
  into v_pending
  from unnest(v_requested) x
  where not (x=any(v_explicit_checked));

  if cardinality(v_pending)=0 then
    raise exception using errcode='P0001',message='Las habitaciones seleccionadas ya tienen el check-in realizado.';
  end if;

  select string_agg(coalesce(h.nombre,h.id::text)||' ('||to_char(public.hl_reservation_room_start_date(v.habitaciones_detalle,h.id,v.fecha_entrada),'DD/MM/YYYY')||')',', ' order by h.nombre)
  into v_future_rooms
  from public.habitaciones h
  where h.property_id=v.property_id
    and h.id=any(v_pending)
    and case when v.tipo_estadia='day_use' then public.hl_reservation_room_start_date(v.habitaciones_detalle,h.id,v.fecha_entrada)::timestamp+private.hl_safe_time(v.hora_llegada_estimada,'14:00'::time)>v_civil_now else public.hl_reservation_room_start_date(v.habitaciones_detalle,h.id,v.fecha_entrada)>v_stay_date end;

  if v_future_rooms is not null then
    raise exception using errcode='P0001',message='Todavía no corresponde el check-in de: '||v_future_rooms||'. Se habilita en la fecha de llegada de cada habitación.';
  end if;

  select string_agg(coalesce(h.nombre,h.id::text),', ' order by h.nombre)
  into v_expired_rooms
  from public.habitaciones h
  where h.property_id=v.property_id
    and h.id=any(v_pending)
    and case when v.tipo_estadia='day_use' then public.hl_reservation_room_planned_end_date(v.habitaciones_detalle,h.id,v.fecha_salida)::timestamp+private.hl_safe_time(v.hora_salida_estimada,'10:00'::time)<=v_civil_now else public.hl_reservation_room_planned_end_date(v.habitaciones_detalle,h.id,v.fecha_salida)<=v_stay_date end;

  if v_expired_rooms is not null then
    raise exception using errcode='P0001',message='La estadía de estas habitaciones ya finalizó: '||v_expired_rooms||'. Revisá las fechas antes de hacer check-in.';
  end if;

  if (
    select count(*)
    from public.habitaciones h
    where h.property_id=v.property_id and h.id=any(v_pending)
  )<>cardinality(v_pending) then
    raise exception using errcode='P0001',message='Hay una habitación seleccionada que no pertenece a la propiedad o ya no existe.';
  end if;

  select string_agg(coalesce(h.nombre,h.id::text)||' ('||coalesce(h.estado,'sin estado')||')',', ' order by h.nombre)
  into v_bad_rooms
  from public.habitaciones h
  where h.property_id=v.property_id
    and h.id=any(v_pending)
    and (h.activa is false or lower(coalesce(h.estado,'')) not in('libre','limpia','inspeccionada','sucia'));

  if v_bad_rooms is not null then
    raise exception using errcode='P0001',message='No se puede hacer check-in: revisá el estado de '||v_bad_rooms||'.';
  end if;

  select string_agg(coalesce(h.nombre,h.id::text),', ' order by h.nombre)
  into v_dirty_rooms
  from public.habitaciones h
  where h.property_id=v.property_id
    and h.id=any(v_pending)
    and lower(coalesce(h.estado,''))='sucia';

  v_is_manager:=private.user_has_property_role(v.property_id,array['owner','admin','manager']::text[]);
  if v_dirty_rooms is not null and (v_policy='block' or (v_policy='manager_only' and not v_is_manager)) then
    raise exception using errcode='P0001',message=case
      when v_policy='manager_only' then 'La habitación está sucia. Se requiere autorización de supervisor para continuar: '||v_dirty_rooms
      else 'No se puede hacer check-in con habitaciones sucias: '||v_dirty_rooms
    end;
  end if;

  select coalesce(jsonb_agg(
    case
      when coalesce(e->>'habitacion_id','') ~ '^\d+$'
       and (e->>'habitacion_id')::bigint=any(v_pending)
       and lower(coalesce(e->>'segment_role','active_room')) not in('previous_room','transient_room')
      then e || jsonb_build_object(
        'checked_in_at',v_now,
        'checked_in_by',auth.uid(),
        'checkin_operational_date',v_local_date,
        'checkin_status','checked_in'
      )
      else e
    end
    order by ord
  ),'[]'::jsonb)
  into v_details
  from jsonb_array_elements(coalesce(v.habitaciones_detalle,'[]'::jsonb)) with ordinality t(e,ord);

  update public.reservas
  set estado='alojado',
      habitaciones_detalle=v_details
  where id=v.id
  returning * into v;

  -- Sólo las habitaciones que realmente ingresan pasan a ocupadas/sucias.
  -- Las habitaciones pendientes mantienen su estado de Housekeeping y siguen reservadas.
  for v_room_id in
    select h.id
    from public.habitaciones h
    where h.property_id=v.property_id
      and h.id=any(v_pending)
    for update
  loop
    select lower(coalesce(h.estado,'libre'))
      into v_previous
    from public.habitaciones h
    where h.id=v_room_id and h.property_id=v.property_id;

    if v_previous not in ('mantenimiento','fuera_servicio') then
      update public.habitaciones
      set estado='sucia'
      where id=v_room_id and property_id=v.property_id;

      insert into public.hotel_housekeeping_history(
        property_id,room_id,reservation_id,from_status,to_status,source,note,actor_id
      )
      values(
        v.property_id,v_room_id,v.id,v_previous,'sucia','checkin',
        'Habitación marcada sucia automáticamente al hacer check-in.',auth.uid()
      );
    end if;
  end loop;

  update public.hotel_reservation_guests
  set stay_from=coalesce(stay_from,v.fecha_entrada),
      stay_to=coalesce(stay_to,v.fecha_salida),
      updated_at=now()
  where reservation_id=v.id
    and property_id=v.property_id
    and (
      room_id=any(v_pending)
      or (v_total=1 and room_id is null)
    );

  select coalesce(array_agg(distinct (e->>'habitacion_id')::bigint order by (e->>'habitacion_id')::bigint),array[]::bigint[])
  into v_after_checked
  from jsonb_array_elements(coalesce(v.habitaciones_detalle,'[]'::jsonb)) e
  where coalesce(e->>'habitacion_id','') ~ '^\d+$'
    and (e->>'habitacion_id')::bigint=any(v_all_room_ids)
    and nullif(e->>'checked_in_at','') is not null
    and lower(coalesce(e->>'segment_role','active_room')) not in('previous_room','transient_room');

  select string_agg(coalesce(h.nombre,h.id::text),', ' order by h.nombre)
  into v_room_names
  from public.habitaciones h
  where h.property_id=v.property_id and h.id=any(v_pending);

  select string_agg(coalesce(h.nombre,h.id::text),', ' order by h.nombre)
  into v_pending_names
  from public.habitaciones h
  where h.property_id=v.property_id
    and h.id=any(v_all_room_ids)
    and not (h.id=any(v_after_checked));

  insert into public.hotel_reservation_events(
    property_id,reservation_id,event_type,title,detail,payload,actor_user_id
  )
  values(
    v.property_id,
    v.id,
    case when cardinality(v_after_checked)>=v_total then 'checkin' else 'room_checkin' end,
    case when cardinality(v_after_checked)>=v_total then 'Check-in completo' else 'Check-in parcial' end,
    case
      when cardinality(v_after_checked)>=v_total then 'Ingresaron todas las habitaciones de la reserva: '||coalesce(v_room_names,'—')||'.'
      else 'Ingresaron Hab. '||coalesce(v_room_names,'—')||'. Pendientes: '||coalesce(v_pending_names,'—')||'.'
    end,
    jsonb_build_object(
      'room_ids',v_pending,
      'checked_in_room_ids',v_after_checked,
      'pending_room_ids',(
        select coalesce(jsonb_agg(x order by x),'[]'::jsonb)
        from unnest(v_all_room_ids) x
        where not (x=any(v_after_checked))
      ),
      'partial',cardinality(v_after_checked)<v_total,
      'checked_in_at',v_now,
      'operational_date',v_local_date
    ),
    auth.uid()
  );

  return v;
end;
$function$;

CREATE OR REPLACE FUNCTION public.hl_checkout_reservation_atomic(p_reserva_id bigint)
 RETURNS reservas
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare v public.reservas%rowtype;v_paid numeric:=0;v_balance numeric:=0;v_room_ids bigint[];v_dirty_room_ids bigint[];v_timezone text:='America/Argentina/Buenos_Aires';v_local_date date;rid bigint;v_block_room_id bigint;v_block_balance numeric:=0;v_block_room_name text;
begin
 if auth.uid() is null then raise exception using errcode='42501',message='Tenés que iniciar sesión.';end if;select * into v from public.reservas where id=p_reserva_id for update;if not found then raise exception using errcode='P0002',message='Reserva inexistente.';end if;if not private.user_has_property_role(v.property_id,array['owner','admin','manager','reception','night_audit']::text[]) then raise exception using errcode='42501',message='No tenés permisos para realizar el check-out.';end if;if v.estado='cancelada' or coalesce(v.no_show,false) then raise exception using errcode='P0001',message='La reserva no admite check-out.';end if;if v.estado='finalizada' then return v;end if;if v.estado<>'alojado' then raise exception using errcode='P0001',message='Primero realizá el check-in antes del check-out.';end if;
 if exists(select 1 from jsonb_array_elements(coalesce(v.habitaciones_detalle,'[]'::jsonb)) e where nullif(e->>'checked_in_at','') is not null)
    and exists(
      select 1
      from unnest(case when cardinality(coalesce(v.habitaciones_ids,array[]::bigint[]))>0 then v.habitaciones_ids when v.habitacion_id is not null then array[v.habitacion_id] else array[]::bigint[] end) x
      where not (coalesce(v.room_checkout_dates,'{}'::jsonb) ? x::text)
        and not private.hl_room_is_checked_in(v.habitaciones_detalle,x)
    )
 then raise exception using errcode='P0001',message='Hay habitaciones pendientes de check-in. Completá sus ingresos antes de finalizar toda la reserva.';end if;
 select x,private.hl_room_folio_balance(v.id,x) into v_block_room_id,v_block_balance
 from unnest(case when cardinality(coalesce(v.habitaciones_ids,array[]::bigint[]))>0 then v.habitaciones_ids when v.habitacion_id is not null then array[v.habitacion_id] else array[]::bigint[] end) x
 where private.hl_room_folio_balance(v.id,x)>0.01
 order by x limit 1;
 if v_block_room_id is not null then
   select nombre into v_block_room_name from public.habitaciones where id=v_block_room_id and property_id=v.property_id;
   raise exception using errcode='P0001',message='La Habitación '||coalesce(v_block_room_name,v_block_room_id::text)||' tiene saldo pendiente de '||round(v_block_balance,2)::text||' '||coalesce(v.moneda,'ARS')||'. Resolvé el folio antes de finalizar la reserva.';
 end if;
 select coalesce(sum(greatest(0,coalesce(p.monto,0)-coalesce(p.refunded_amount,0))),0) into v_paid from public.pagos p where p.reserva_id=v.id and p.property_id=v.property_id and lower(coalesce(p.estado,'')) not in('void','anulado','anulada','cancelado','cancelada','cancelled','rejected','rechazado','rechazada');v_balance:=greatest(0,coalesce(v.precio_total,0)-v_paid);if v_balance>0.01 then raise exception using errcode='P0001',message='La reserva tiene saldo pendiente de '||round(v_balance,2)::text||' '||coalesce(v.moneda,'ARS')||'. Registrá o conciliá el pago antes del check-out.';end if;
 select coalesce(nullif(settings->'preferences'->>'timezone',''),'America/Argentina/Buenos_Aires') into v_timezone from public.property_settings where property_id=v.property_id;v_timezone:=coalesce(v_timezone,'America/Argentina/Buenos_Aires');begin v_local_date:=(now() at time zone v_timezone)::date;exception when others then v_local_date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date;end;if v.tipo_estadia is distinct from 'day_use' then v_local_date:=public.hl_operational_date(v.property_id);end if;v_room_ids:=case when v.habitaciones_ids is not null and cardinality(v.habitaciones_ids)>0 then v.habitaciones_ids when v.habitacion_id is not null then array[v.habitacion_id] else array[]::bigint[] end;
 select coalesce(array_agg(x order by x),array[]::bigint[]) into v_dirty_room_ids from unnest(v_room_ids) x where not (coalesce(v.room_checkout_dates,'{}'::jsonb) ? x::text) and (v.tipo_estadia='day_use' or public.hl_reservation_room_effective_end_date(v.habitaciones_detalle,v.room_checkout_dates,x,v.fecha_salida)>v_local_date);
 foreach rid in array v_room_ids loop v.room_checkout_dates:=jsonb_set(coalesce(v.room_checkout_dates,'{}'::jsonb),array[rid::text],to_jsonb(v_local_date::text),true);end loop;
 update public.reservas set estado='finalizada',checkout_real_at=now(),room_checkout_dates=v.room_checkout_dates,cantidad_huespedes=0 where id=v.id returning * into v;
 update public.hotel_reservation_guests set checked_out_at=coalesce(checked_out_at,now()),checked_out_by=coalesce(checked_out_by,auth.uid()),stay_to=greatest(coalesce(stay_from,v.fecha_entrada),v_local_date),updated_at=now() where reservation_id=v.id and property_id=v.property_id and checked_out_at is null;
 if cardinality(v_dirty_room_ids)>0 then update public.habitaciones set estado='sucia' where property_id=v.property_id and id=any(v_dirty_room_ids);end if;
 insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id) values(v.property_id,v.id,'checkout','Check-out de reserva','Se finalizó la estadía y se liberaron todas las habitaciones.',jsonb_build_object('room_ids',v_room_ids,'checkout_date',v_local_date),auth.uid());return v;
end $function$;
