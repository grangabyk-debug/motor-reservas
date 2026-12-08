set local lock_timeout='3s';
do $guard$ begin
if md5(pg_get_functiondef('public.hl_checkout_reservation_atomic(bigint)'::regprocedure)) is distinct from '0e0459364e814eb81e9cfc65553728fa' then raise exception 'Function changed since QA'; end if;
if md5(pg_get_functiondef('private.enforce_reservation_room_integrity()'::regprocedure)) is distinct from '3eaed52bea29cdbe35b3270e5f38d75d' then raise exception 'Function changed since QA'; end if;
if md5(pg_get_functiondef('public.hl_checkin_reservation_rooms_atomic(bigint,bigint[])'::regprocedure)) is distinct from '39c5b63d6b4e1f887f8ac066980977f4' then raise exception 'Function changed since QA'; end if;
if exists(select 1 from public.reservas where tipo_estadia='day_use' and estado not in ('cancelada','finalizada','fusionada') and not no_show) then raise exception 'Active day use exists; stop';end if;
end $guard$;
-- Candidate from existing isolated fixture; not a production migration.
CREATE OR REPLACE FUNCTION private.enforce_reservation_room_integrity()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_room_id bigint;
  v_room_ids bigint[];
  v_room_label text;
  v_old_count integer;
  v_new_count integer;
  v_ops jsonb:='{}'::jsonb;
  v_checkin time:='14:00';
  v_checkout time:='10:00';
  v_cutoff time:='05:00';
  v_arrival time;
  v_departure time;
  v_start timestamp;
  v_end timestamp;
  v_room_start date;
  v_room_end date;
  v_room_start_ts timestamp;
  v_room_end_ts timestamp;
  v_merge_secondary bigint;
begin
  if tg_op='UPDATE' then
    v_old_count:=coalesce(array_length(old.habitaciones_ids,1),case when old.habitacion_id is null then 0 else 1 end);
    v_new_count:=coalesce(array_length(new.habitaciones_ids,1),case when new.habitacion_id is null then 0 else 1 end);
    if v_old_count>1 and v_new_count<v_old_count and old.habitaciones_ids is distinct from new.habitaciones_ids and coalesce(current_setting('app.hl_group_room_operation',true),'')<>'on' then
      raise exception using errcode='23P01',message='La reserva ocupa varias habitaciones. Usá una operación grupal para modificar su asignación.';
    end if;
    if new.room_checkout_dates is distinct from old.room_checkout_dates
      and new.habitacion_id is not distinct from old.habitacion_id
      and new.habitaciones_ids is not distinct from old.habitaciones_ids
      and new.fecha_entrada is not distinct from old.fecha_entrada
      and new.fecha_salida is not distinct from old.fecha_salida
      and new.tipo_estadia is not distinct from old.tipo_estadia
      and new.hora_llegada_estimada is not distinct from old.hora_llegada_estimada
      and new.hora_salida_estimada is not distinct from old.hora_salida_estimada then
      return new;
    end if;
  end if;

  new.tipo_estadia:=coalesce(nullif(new.tipo_estadia,''),'overnight');
  if new.tipo_estadia not in('overnight','day_use') then raise exception using errcode='22023',message='Tipo de estadía inválido.'; end if;
  select coalesce(operational_settings,'{}'::jsonb) into v_ops from public.hotel_os_settings where property_id=new.property_id;
  v_ops:=coalesce(v_ops,'{}'::jsonb);
  v_checkin:=private.hl_safe_time(v_ops->>'checkin_time','14:00'::time);
  v_checkout:=private.hl_safe_time(v_ops->>'checkout_time','10:00'::time);
  v_cutoff:=private.hl_safe_time(v_ops->>'business_day_cutoff','05:00'::time);
  v_arrival:=private.hl_safe_time(new.hora_llegada_estimada,v_checkin);
  v_departure:=private.hl_safe_time(new.hora_salida_estimada,v_checkout);
  new.hora_llegada_estimada:=to_char(v_arrival,'HH24:MI');
  new.hora_salida_estimada:=to_char(v_departure,'HH24:MI');

  if new.fecha_entrada is null or new.fecha_salida is null then raise exception using errcode='22007',message='La reserva necesita fecha de entrada y salida.'; end if;
  if new.fecha_salida<new.fecha_entrada then raise exception using errcode='22007',message='La fecha de salida no puede ser anterior a la entrada.'; end if;
  if new.tipo_estadia='day_use' and new.fecha_salida<>new.fecha_entrada then raise exception using errcode='22007',message='Day Use debe comenzar y terminar el mismo día.'; end if;
  v_start:=new.fecha_entrada::timestamp+v_arrival;
  v_end:=new.fecha_salida::timestamp+v_departure;
  if v_end<=v_start then raise exception using errcode='22007',message='La hora de salida debe ser posterior a la hora de entrada.'; end if;
  new.ocupacion_desde_local:=v_start;
  new.ocupacion_hasta_local:=v_end;
  new.fecha_operativa:=case when new.tipo_estadia='overnight' and v_arrival<v_cutoff then new.fecha_entrada-1 else new.fecha_entrada end;
  new.noches:=case when new.tipo_estadia='day_use' then 0 else greatest(1,new.fecha_salida-new.fecha_operativa) end;

  if new.estado in('cancelada','finalizada','fusionada') or coalesce(new.no_show,false) then return new; end if;
  select coalesce(array_agg(distinct x order by x),array[]::bigint[]) into v_room_ids from unnest(coalesce(new.habitaciones_ids,array[]::bigint[])||array[new.habitacion_id]) x where x is not null;
  if coalesce(array_length(v_room_ids,1),0)=0 then
    if coalesce(current_setting('app.hl_import_mode',true),'')='on' and coalesce(new.codigo_canal,'') like 'BDC:%' then return new; end if;
    raise exception using errcode='23502',message='La reserva necesita al menos una habitación.';
  end if;

  begin
    v_merge_secondary:=nullif(current_setting('app.hl_merge_secondary_id',true),'')::bigint;
  exception when others then
    v_merge_secondary:=null;
  end;

  foreach v_room_id in array v_room_ids loop
    v_room_start:=public.hl_reservation_room_start_date(new.habitaciones_detalle,v_room_id,new.fecha_entrada);
    v_room_end:=public.hl_reservation_room_effective_end_date(new.habitaciones_detalle,new.room_checkout_dates,v_room_id,new.fecha_salida);
    if coalesce(new.room_checkout_dates,'{}'::jsonb) ? v_room_id::text then continue; end if;
    if v_room_end<v_room_start or (v_room_end=v_room_start and new.tipo_estadia<>'day_use') then
      if coalesce(new.room_checkout_dates,'{}'::jsonb)?v_room_id::text then continue; end if;
      raise exception using errcode='22007',message='Cada habitación necesita una salida posterior a su entrada.';
    end if;
    v_room_start_ts:=v_room_start::timestamp+v_arrival;
    v_room_end_ts:=v_room_end::timestamp+v_departure;
    if v_room_end_ts<=v_room_start_ts then
      raise exception using errcode='22007',message='La hora de salida de la habitación debe ser posterior a la entrada.';
    end if;
    select coalesce(nullif(trim(h.nombre),''),h.id::text) into v_room_label from public.habitaciones h where h.id=v_room_id and h.property_id=new.property_id;
    v_room_label:=coalesce(v_room_label,v_room_id::text);
    perform pg_advisory_xact_lock(hashtextextended(new.property_id::text||':'||v_room_id::text,0));

    if exists(
      select 1
      from public.reservas r
      where r.property_id=new.property_id
        and r.id<>coalesce(new.id,-1)
        and (v_merge_secondary is null or r.id<>v_merge_secondary)
        and r.estado not in('cancelada','fusionada')
        and coalesce(r.no_show,false)=false
        and v_room_id=any(coalesce(r.habitaciones_ids,array[]::bigint[])||array[r.habitacion_id])
        and tsrange(
          public.hl_reservation_room_start_date(r.habitaciones_detalle,v_room_id,r.fecha_entrada)::timestamp+private.hl_safe_time(r.hora_llegada_estimada,v_checkin),
          greatest(
            public.hl_reservation_room_effective_end_date(r.habitaciones_detalle,r.room_checkout_dates,v_room_id,r.fecha_salida)::timestamp+private.hl_safe_time(r.hora_salida_estimada,v_checkout),
            public.hl_reservation_room_start_date(r.habitaciones_detalle,v_room_id,r.fecha_entrada)::timestamp+private.hl_safe_time(r.hora_llegada_estimada,v_checkin)
          ),
          '[)'
        ) && tsrange(v_room_start_ts,v_room_end_ts,'[)')
    ) then
      raise exception using errcode='23P01',message=format('La habitación %s ya está ocupada durante parte de ese horario.',v_room_label);
    end if;

    if exists(
      select 1
      from public.bloqueos b
      where b.property_id=new.property_id
        and b.habitacion_id=v_room_id
        and tsrange(b.fecha_desde::timestamp,b.fecha_hasta::timestamp,'[)')&&tsrange(v_room_start_ts,v_room_end_ts,'[)')
        and not (
          lower(trim(coalesce(b.motivo,'')))='mantenimiento'
          and b.fecha_desde=v_room_end
          and coalesce(new.late_checkout,false)=false
          and exists (
            select 1
            from jsonb_array_elements(
              case when jsonb_typeof(new.habitaciones_detalle)='array' then new.habitaciones_detalle else '[]'::jsonb end
            ) d
            where coalesce(d->>'habitacion_id','') ~ '^\d+$'
              and (d->>'habitacion_id')::bigint=v_room_id
              and coalesce(nullif(d->>'maintenance_checkout_ack','')::boolean,false)=true
              and coalesce(d->>'maintenance_checkout_block_id','') ~ '^\d+$'
              and (d->>'maintenance_checkout_block_id')::bigint=b.id
              and coalesce(d->>'maintenance_checkout_date','')=v_room_end::text
          )
        )
    ) then
      raise exception using errcode='23P01',message=format('La habitación %s tiene un bloqueo operativo durante ese horario.',v_room_label);
    end if;
  end loop;
  return new;
end
$function$;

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
