CREATE OR REPLACE FUNCTION public.hl_guard_room_update_by_role()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
begin
  if private.user_has_property_role(new.property_id,array['owner','manager']::text[]) then return new; end if;
  -- Only trusted server-side lifecycle operations may mark rooms dirty for reception.
  -- Direct REST updates still use the authenticated role and remain denied by RLS.
  if current_user='postgres' and auth.uid() is not null
     and private.user_has_property_role(new.property_id,array['admin','reception','night_audit']::text[])
     and new.estado='sucia' and coalesce(old.estado,'') not in ('mantenimiento','fuera_servicio')
     and (to_jsonb(new)-'estado')=(to_jsonb(old)-'estado') then return new; end if;
  if not private.user_has_property_role(new.property_id,array['housekeeping','maintenance']::text[]) then
    raise exception using errcode='42501', message='Tu rol no puede modificar habitaciones.';
  end if;
  if new.nombre is distinct from old.nombre
     or new.tipo is distinct from old.tipo
     or new.room_type_id is distinct from old.room_type_id
     or new.color is distinct from old.color
     or new.capacidad is distinct from old.capacidad
     or new.precio is distinct from old.precio
     or new.activa is distinct from old.activa
     or new.online_bookable is distinct from old.online_bookable
     or new.cochera_precio is distinct from old.cochera_precio
     or new.floor_id is distinct from old.floor_id
     or new.sort_order is distinct from old.sort_order
     or new.descripcion is distinct from old.descripcion
     or new.alojamiento_id is distinct from old.alojamiento_id
     or new.property_id is distinct from old.property_id then
    raise exception using errcode='42501', message='Housekeeping y Mantenimiento solo pueden cambiar el estado operativo de la habitación.';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.hl_checkin_rooms_confirmed_core(p_reserva_id bigint, p_room_ids bigint[], p_confirm_dirty boolean)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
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

  if v_dirty_rooms is not null and not coalesce(p_confirm_dirty,false) then
    raise exception using errcode='P0001',message='Confirmá el ingreso excepcional con habitación sucia: '||v_dirty_rooms;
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
        case when v_previous='sucia' then 'Ingreso excepcional confirmado con habitación sucia.' else 'Habitación marcada sucia automáticamente al hacer check-in.' end,auth.uid()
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
      'operational_date',v_local_date,
      'dirty_room_confirmation',v_dirty_rooms is not null and coalesce(p_confirm_dirty,false),
      'dirty_rooms',v_dirty_rooms
    ),
    auth.uid()
  );

  return v;
end;
$function$;

CREATE OR REPLACE FUNCTION public.hl_checkin_reservation_rooms_atomic(p_reserva_id bigint,p_room_ids bigint[])
RETURNS public.reservas LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog','public','private','pg_temp'
AS $$ SELECT private.hl_checkin_rooms_confirmed_core(p_reserva_id,p_room_ids,false) $$;
CREATE OR REPLACE FUNCTION public.hl_checkin_reservation_rooms_confirmed(p_reserva_id bigint,p_room_ids bigint[],p_confirm_dirty boolean)
RETURNS public.reservas LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog','public','private','pg_temp'
AS $$ SELECT private.hl_checkin_rooms_confirmed_core(p_reserva_id,p_room_ids,p_confirm_dirty) $$;
CREATE OR REPLACE FUNCTION public.hl_checkin_reservation_confirmed(p_reserva_id bigint,p_confirm_dirty boolean)
RETURNS public.reservas LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog','public','private','pg_temp'
AS $$ SELECT private.hl_checkin_rooms_confirmed_core(p_reserva_id,NULL::bigint[],p_confirm_dirty) $$;
REVOKE ALL ON FUNCTION private.hl_checkin_rooms_confirmed_core(bigint,bigint[],boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.hl_checkin_reservation_rooms_confirmed(bigint,bigint[],boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.hl_checkin_reservation_confirmed(bigint,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hl_checkin_reservation_rooms_confirmed(bigint,bigint[],boolean),public.hl_checkin_reservation_confirmed(bigint,boolean) TO authenticated,service_role;
REVOKE EXECUTE ON FUNCTION public.hl_checkout_reservation_room_atomic(bigint,bigint) FROM PUBLIC,anon;

CREATE OR REPLACE FUNCTION public.hl_checkout_reservation_atomic(p_reserva_id bigint)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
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
 -- The reservation-state trigger marks all newly released rooms dirty and records history.
 insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id) values(v.property_id,v.id,'checkout','Check-out de reserva','Se finalizó la estadía y se liberaron todas las habitaciones.',jsonb_build_object('room_ids',v_room_ids,'checkout_date',v_local_date),auth.uid());return v;
end $function$;

CREATE OR REPLACE FUNCTION public.hl_checkout_reservation_room_atomic(p_reserva_id bigint, p_room_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare v public.reservas%rowtype;v_room_ids bigint[];v_remaining bigint[];v_timezone text:='America/Argentina/Buenos_Aires';v_local_date date;v_room_name text;v_final public.reservas%rowtype;v_active_total integer:=0;v_details jsonb;v_room_balance numeric:=0;
begin
 if auth.uid() is null then raise exception using errcode='42501',message='Tenés que iniciar sesión.'; end if;select * into v from public.reservas where id=p_reserva_id for update;if not found then raise exception using errcode='P0002',message='Reserva inexistente.';end if;
 if not private.user_has_property_role(v.property_id,array['owner','admin','manager','reception','night_audit']::text[]) then raise exception using errcode='42501',message='No tenés permisos para realizar el check-out.';end if;if v.estado='cancelada' or coalesce(v.no_show,false) or v.estado='finalizada' then raise exception using errcode='P0001',message='La reserva no admite check-out de habitación.';end if;if v.estado<>'alojado' then raise exception using errcode='P0001',message='Primero realizá el check-in de la reserva.';end if;
 v_room_ids:=case when cardinality(coalesce(v.habitaciones_ids,array[]::bigint[]))>0 then v.habitaciones_ids when v.habitacion_id is not null then array[v.habitacion_id] else array[]::bigint[] end;if coalesce(v.room_checkout_dates,'{}'::jsonb) ? p_room_id::text then raise exception using errcode='P0001',message='Esta habitación ya tiene el check-out realizado.';end if;if not(p_room_id=any(v_room_ids)) then raise exception using errcode='22023',message='La habitación no pertenece a esta reserva.';end if;if not private.hl_room_is_checked_in(v.habitaciones_detalle,p_room_id) then raise exception using errcode='P0001',message='Primero realizá el check-in de esta habitación antes del check-out.';end if;select nombre into v_room_name from public.habitaciones where id=p_room_id and property_id=v.property_id;
 v_room_balance:=private.hl_room_folio_balance(v.id,p_room_id);
 if v_room_balance>0.01 then raise exception using errcode='P0001',message='La Habitación '||coalesce(v_room_name,p_room_id::text)||' tiene saldo pendiente de '||round(v_room_balance,2)::text||' '||coalesce(v.moneda,'ARS')||'. Cobralo o concilialo en su folio antes del check-out.';end if;
 select coalesce(nullif(settings->'preferences'->>'timezone',''),'America/Argentina/Buenos_Aires') into v_timezone from public.property_settings where property_id=v.property_id;v_timezone:=coalesce(v_timezone,'America/Argentina/Buenos_Aires');begin v_local_date:=(now() at time zone v_timezone)::date;exception when others then v_local_date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date;end;
 v_local_date:=public.hl_operational_date(v.property_id);
 update public.hotel_reservation_guests set checked_out_at=coalesce(checked_out_at,now()),checked_out_by=coalesce(checked_out_by,auth.uid()),stay_to=greatest(coalesce(stay_from,v.fecha_entrada),v_local_date),updated_at=now() where reservation_id=v.id and property_id=v.property_id and room_id=p_room_id and checked_out_at is null;
 v.room_checkout_dates:=jsonb_set(coalesce(v.room_checkout_dates,'{}'::jsonb),array[p_room_id::text],to_jsonb(v_local_date::text),true);
 select coalesce(jsonb_agg(case when coalesce(e->>'habitacion_id','')~'^\d+$' and (e->>'habitacion_id')::bigint=p_room_id and coalesce(e->>'segment_role','active_room')<>'previous_room' then e||jsonb_build_object('huespedes',0) else e end order by ord),'[]'::jsonb) into v_details from jsonb_array_elements(coalesce(v.habitaciones_detalle,'[]'::jsonb)) with ordinality t(e,ord);
 select count(*) into v_active_total from public.hotel_reservation_guests x where x.reservation_id=v.id and x.checked_out_at is null;
 update public.reservas set room_checkout_dates=v.room_checkout_dates,habitaciones_detalle=v_details,cantidad_huespedes=v_active_total where id=v.id returning * into v;
 insert into public.hotel_housekeeping_history(property_id,room_id,reservation_id,from_status,to_status,source,note,actor_id) select v.property_id,h.id,v.id,h.estado,'sucia','checkout','Habitación liberada por check-out parcial.',auth.uid() from public.habitaciones h where h.property_id=v.property_id and h.id=p_room_id and coalesce(h.estado,'') not in ('mantenimiento','fuera_servicio');
 update public.habitaciones set estado='sucia' where property_id=v.property_id and id=p_room_id and coalesce(estado,'') not in ('mantenimiento','fuera_servicio');
 insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id) values(v.property_id,v.id,'room_checkout','Check-out de habitación','Se liberó la habitación '||coalesce(v_room_name,p_room_id::text)||' sin modificar la tarifa contratada.',jsonb_build_object('room_id',p_room_id,'room_name',v_room_name,'checkout_date',v_local_date),auth.uid());
 select coalesce(array_agg(x order by x),array[]::bigint[]) into v_remaining from unnest(v_room_ids) x where not (coalesce(v.room_checkout_dates,'{}'::jsonb) ? x::text) and not exists(select 1 from jsonb_array_elements(coalesce(v.habitaciones_detalle,'[]'::jsonb)) e where e->>'habitacion_id'=x::text and lower(coalesce(e->>'segment_role','active_room')) in ('previous_room','transient_room'));
 if cardinality(v_remaining)=0 then v_final:=public.hl_checkout_reservation_atomic(v.id);return jsonb_build_object('reservation_id',v_final.id,'room_id',p_room_id,'checkout_date',v_local_date,'remaining_room_ids',v_remaining,'finalized',true,'estado',v_final.estado);end if;
 return jsonb_build_object('reservation_id',v.id,'room_id',p_room_id,'checkout_date',v_local_date,'remaining_room_ids',v_remaining,'finalized',false,'estado',v.estado);
end $function$;

CREATE OR REPLACE FUNCTION public.hl_checkout_reservation_guest_atomic(p_guest_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  g public.hotel_reservation_guests%rowtype;
  r public.reservas%rowtype;
  v_empty boolean:=false;
  v_timezone text:='America/Argentina/Buenos_Aires';
  v_local_date date;
  v_active_room integer:=0;
  v_active_total integer:=0;
  v_details jsonb;
  v_checkout_dates jsonb;
  v_room_name text;
begin
  if auth.uid() is null then raise exception using errcode='42501',message='Tenés que iniciar sesión.'; end if;
  select * into g from public.hotel_reservation_guests where id=p_guest_id for update;
  if not found then raise exception using errcode='P0002',message='Pasajero inexistente.'; end if;
  select * into r from public.reservas where id=g.reservation_id for update;
  if not found then raise exception using errcode='P0002',message='Reserva inexistente.'; end if;
  if not private.user_has_property_role(r.property_id,array['owner','admin','manager','reception','night_audit']::text[]) then raise exception using errcode='42501',message='No tenés permisos para realizar el check-out.'; end if;
  if r.estado='cancelada' or coalesce(r.no_show,false) or r.estado='finalizada' then raise exception using errcode='P0001',message='La reserva no admite check-out de pasajeros.'; end if;
  if r.estado<>'alojado' then raise exception using errcode='P0001',message='Primero realizá el check-in de la reserva.'; end if;
  if g.room_id is not null and not private.hl_room_is_checked_in(r.habitaciones_detalle,g.room_id) then raise exception using errcode='P0001',message='Primero realizá el check-in de la habitación de este pasajero.'; end if;

  select coalesce(nullif(settings->'preferences'->>'timezone',''),'America/Argentina/Buenos_Aires') into v_timezone from public.property_settings where property_id=r.property_id;
  v_timezone:=coalesce(v_timezone,'America/Argentina/Buenos_Aires');
  begin v_local_date:=(now() at time zone v_timezone)::date;exception when others then v_local_date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date;end;

  v_local_date:=public.hl_operational_date(r.property_id);

  if g.checked_out_at is null then
    update public.hotel_reservation_guests
    set checked_out_at=now(),checked_out_by=auth.uid(),stay_to=greatest(coalesce(stay_from,r.fecha_entrada),v_local_date),updated_at=now()
    where id=g.id returning * into g;
    insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id)
    values(r.property_id,r.id,'guest_checkout','Check-out de pasajero',coalesce(g.full_name,'Pasajero')||' realizó check-out.',jsonb_build_object('guest_id',g.id,'room_id',g.room_id,'checked_out_at',g.checked_out_at,'stay_to',g.stay_to),auth.uid());
  end if;

  if g.room_id is not null then
    select count(*) into v_active_room from public.hotel_reservation_guests x where x.reservation_id=r.id and x.room_id=g.room_id and x.checked_out_at is null;
    v_empty:=v_active_room=0;
  end if;
  select count(*) into v_active_total from public.hotel_reservation_guests x where x.reservation_id=r.id and x.checked_out_at is null;

  select coalesce(jsonb_agg(case when coalesce(e->>'habitacion_id','')~'^\d+$' and (e->>'habitacion_id')::bigint=g.room_id and coalesce(e->>'segment_role','active_room')<>'previous_room' then e||jsonb_build_object('huespedes',v_active_room) else e end order by ord),'[]'::jsonb)
  into v_details from jsonb_array_elements(coalesce(r.habitaciones_detalle,'[]'::jsonb)) with ordinality t(e,ord);

  v_checkout_dates:=coalesce(r.room_checkout_dates,'{}'::jsonb);
  if v_empty and g.room_id is not null then
    v_checkout_dates:=jsonb_set(v_checkout_dates,array[g.room_id::text],to_jsonb(v_local_date::text),true);
  end if;

  update public.reservas
  set cantidad_huespedes=v_active_total,habitaciones_detalle=v_details,room_checkout_dates=v_checkout_dates
  where id=r.id;

  if v_empty and g.room_id is not null and not (coalesce(r.room_checkout_dates,'{}'::jsonb) ? g.room_id::text) then
    insert into public.hotel_housekeeping_history(property_id,room_id,reservation_id,from_status,to_status,source,note,actor_id) select r.property_id,h.id,r.id,h.estado,'sucia','checkout','Último pasajero de la habitación realizó check-out.',auth.uid() from public.habitaciones h where h.property_id=r.property_id and h.id=g.room_id and coalesce(h.estado,'') not in ('mantenimiento','fuera_servicio');
    update public.habitaciones set estado='sucia' where id=g.room_id and property_id=r.property_id and lower(coalesce(estado,'')) not in('mantenimiento','fuera_servicio');
    select nombre into v_room_name from public.habitaciones where id=g.room_id and property_id=r.property_id;
    if not (coalesce(r.room_checkout_dates,'{}'::jsonb) ? g.room_id::text) then
      insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id)
      values(r.property_id,r.id,'room_released_after_guest_checkout','Habitación liberada al salir el último pasajero','Hab. '||coalesce(v_room_name,g.room_id::text)||' quedó sin pasajeros activos y se liberó en el Planning.',jsonb_build_object('room_id',g.room_id,'checkout_date',v_local_date),auth.uid());
    end if;
  end if;

  return jsonb_build_object('guest_id',g.id,'room_id',g.room_id,'checked_out_at',g.checked_out_at,'room_empty',v_empty,'room_released',v_empty,'active_guests',v_active_total);
end $function$;

CREATE OR REPLACE FUNCTION private.hl_housekeeping_reservation_state_sync()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_room_id bigint;
  v_previous text;
  v_rooms bigint[];
  v_source text;
  v_has_explicit_room_checkin boolean:=false;
begin
  if new.estado is not distinct from old.estado or new.estado not in ('alojado','finalizada') then return new; end if;

  v_source:=case when new.estado='alojado' then 'checkin' else 'checkout' end;

  if new.estado='alojado' then
    select exists(
      select 1
      from jsonb_array_elements(coalesce(new.habitaciones_detalle,'[]'::jsonb)) e
      where nullif(e->>'checked_in_at','') is not null
        and lower(coalesce(e->>'segment_role','active_room')) not in('previous_room','transient_room')
    ) into v_has_explicit_room_checkin;

    -- El check-in moderno por habitación gestiona Housekeeping dentro de
    -- hl_checkin_reservation_rooms_atomic. Evitamos ensuciar habitaciones pendientes.
    if v_has_explicit_room_checkin then
      return new;
    end if;
  end if;

  v_rooms:=case
    when coalesce(cardinality(new.habitaciones_ids),0)>0 then new.habitaciones_ids
    when new.habitacion_id is not null then array[new.habitacion_id]
    else array[]::bigint[]
  end;

  foreach v_room_id in array v_rooms loop
    if new.estado='finalizada' and (coalesce(old.room_checkout_dates,'{}'::jsonb) ? v_room_id::text or exists(select 1 from jsonb_array_elements(coalesce(new.habitaciones_detalle,'[]'::jsonb)) e where e->>'habitacion_id'=v_room_id::text and lower(coalesce(e->>'segment_role','active_room')) in ('previous_room','transient_room'))) then
      continue;
    end if;

    select lower(coalesce(estado,'libre'))
    into v_previous
    from public.habitaciones
    where id=v_room_id and property_id=new.property_id
    for update;

    if found and v_previous not in ('mantenimiento','fuera_servicio') then
      update public.habitaciones
      set estado='sucia'
      where id=v_room_id and property_id=new.property_id;

      insert into public.hotel_housekeeping_history(
        property_id,room_id,reservation_id,from_status,to_status,source,note,actor_id
      )
      values(
        new.property_id,v_room_id,new.id,v_previous,'sucia',v_source,
        case when v_source='checkin'
          then 'Habitación marcada sucia automáticamente al hacer check-in.'
          else 'Habitación liberada a housekeeping al hacer check-out.'
        end,
        auth.uid()
      );
    end if;
  end loop;
  return new;
end;
$function$;