-- Respect the inspection preference in the existing shared condition RPC.
CREATE OR REPLACE FUNCTION public.hl_housekeeping_set_room_state(p_room_id bigint, p_status text, p_checklist jsonb DEFAULT '[]'::jsonb, p_source text DEFAULT 'manual'::text, p_note text DEFAULT NULL::text)
 RETURNS habitaciones
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_room public.habitaciones%rowtype;
  v_current text;
  v_target text := lower(trim(coalesce(p_status,'')));
  v_required integer := 0;
  v_done integer := 0;
  v_res public.reservas%rowtype;
  v_schedule public.hotel_housekeeping_schedules%rowtype;
begin
  select * into v_room from public.habitaciones where id=p_room_id for update;
  if not found then raise exception using errcode='P0002',message='Habitación inexistente.'; end if;
  if auth.uid() is null or not private.hl_operational_property_role(v_room.property_id,array['owner','manager','reception','housekeeping']::text[]) or not private.property_has_module(v_room.property_id,'housekeeping') then raise exception using errcode='42501',message='No tenés permiso para modificar la condición de limpieza.'; end if;
  if v_target='inspeccion' then v_target:='inspeccionada'; end if;
  if v_target='en_limpieza' then v_target:='limpieza'; end if;
  if v_target not in ('sucia','limpieza','limpia','inspeccionada') then raise exception using errcode='22023',message='Estado de housekeeping no válido.'; end if;
  v_current := lower(coalesce(v_room.estado,'libre'));
  if v_current in ('mantenimiento','fuera_servicio') then raise exception using errcode='22023',message='La habitación está bloqueada por mantenimiento/fuera de servicio.'; end if;
  if v_target='limpieza' and v_current not in ('sucia','limpieza','en_limpieza') then raise exception using errcode='22023',message='Solo una habitación sucia puede pasar a limpieza.'; end if;
  if v_target='limpia' and v_current not in ('sucia','limpieza','en_limpieza','limpia') then raise exception using errcode='22023',message='La habitación debe estar sucia o en limpieza antes de marcarla limpia.'; end if;
  if v_target='inspeccionada' and v_current not in ('limpia','inspeccion','inspeccionada') then raise exception using errcode='22023',message='Primero marcá la habitación como limpia.'; end if;

  if v_target='inspeccionada' and exists(select 1 from public.hotel_housekeeping_preferences where property_id=v_room.property_id and not enable_inspection) then raise exception 'La inspección está deshabilitada.';end if;
  if v_target='inspeccionada' and v_current not in ('inspeccionada','inspeccion') then
    select count(*) into v_required from public.hotel_housekeeping_checklist_catalog c where c.property_id=v_room.property_id and c.active and c.required and c.transition='clean_to_inspected';
    if v_required>0 then
      select count(distinct c.id) into v_done
      from public.hotel_housekeeping_checklist_catalog c
      join lateral jsonb_array_elements(coalesce(p_checklist,'[]'::jsonb)) j on (j->>'id')=c.id::text and lower(coalesce(j->>'done','false'))='true'
      where c.property_id=v_room.property_id and c.active and c.required and c.transition='clean_to_inspected';
      if v_done<v_required then raise exception using errcode='22023',message='Completá las tareas obligatorias antes de inspeccionar la habitación.'; end if;
    end if;
  end if;

  select * into v_res from public.reservas r
  where r.property_id=v_room.property_id and r.estado='alojado' and not coalesce(r.no_show,false)
    and current_date>=r.fecha_entrada and current_date<=r.fecha_salida
    and (r.habitacion_id=v_room.id or v_room.id=any(coalesce(r.habitaciones_ids,array[]::bigint[])))
  order by r.fecha_entrada desc limit 1;

  update public.habitaciones set estado=v_target where id=v_room.id returning * into v_room;
  insert into public.hotel_housekeeping_history(property_id,room_id,reservation_id,from_status,to_status,source,note,metadata,actor_id)
  values(v_room.property_id,v_room.id,case when v_res.id is null then null else v_res.id end,v_current,v_target,coalesce(nullif(trim(coalesce(p_source,'')),''),'manual'),nullif(trim(coalesce(p_note,'')),''),jsonb_build_object('checklist',coalesce(p_checklist,'[]'::jsonb)),auth.uid());

  if v_target='inspeccionada' and v_res.id is not null then
    select * into v_schedule from public.hotel_housekeeping_schedules where property_id=v_room.property_id and reservation_id=v_res.id and active for update;
    if found then
      update public.hotel_housekeeping_schedules set last_cleaning_date=current_date,next_cleaning_date=public.hl_housekeeping_next_cleaning_date(v_res.fecha_entrada,v_res.fecha_salida,v_schedule.mode,v_schedule.every_n_nights,v_schedule.weekdays,current_date+1),updated_at=now() where id=v_schedule.id;
    end if;
  end if;
  return v_room;
end;
$function$
;
alter table public.hotel_housekeeping_preferences add column daily_reset boolean not null default false;
create function private.hl_hk_save_preferences_full(p_property_id uuid,p_show_calendar boolean,p_enable_inspection boolean,p_daily_reset boolean) returns void language plpgsql security definer set search_path to '' as $$
begin
 if not public.hl_housekeeping_can_manage(p_property_id) or p_daily_reset is null then raise exception 'No tenés permiso para modificar preferencias.';end if;
 perform private.hl_hk_save_preferences(p_property_id,p_show_calendar,p_enable_inspection);
 update public.hotel_housekeeping_preferences set daily_reset=p_daily_reset where property_id=p_property_id;
end $$;
revoke all on function private.hl_hk_save_preferences_full(uuid,boolean,boolean,boolean) from public,anon,authenticated;
grant execute on function private.hl_hk_save_preferences_full(uuid,boolean,boolean,boolean) to authenticated;
create function public.hl_hk_save_preferences_full(p_property_id uuid,p_show_calendar boolean,p_enable_inspection boolean,p_daily_reset boolean) returns void language sql security invoker set search_path to '' as $$select private.hl_hk_save_preferences_full(p_property_id,p_show_calendar,p_enable_inspection,p_daily_reset)$$;
revoke all on function public.hl_hk_save_preferences_full(uuid,boolean,boolean,boolean) from public,anon,authenticated;
grant execute on function public.hl_hk_save_preferences_full(uuid,boolean,boolean,boolean) to authenticated;
-- One transaction for task, physical condition and history; no implied inspection for non-cleaning work.
create function private.hl_hk_advance_task(p_property_id uuid,p_task_id uuid,p_expected_status text,p_expected_room_state text,p_checklist jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare t public.hotel_housekeeping_tasks%rowtype;r public.habitaciones%rowtype;v_next text;v_target text;v_enabled boolean;v_clean boolean;
begin
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','manager','reception','housekeeping']),false) or not coalesce(private.property_has_module(p_property_id,'housekeeping'),false) then raise exception using errcode='42501',message='No tenés permiso para avanzar tareas.';end if;
 select * into t from public.hotel_housekeeping_tasks where property_id=p_property_id and id=p_task_id for update;
 if not found or t.status is distinct from p_expected_status then raise exception 'La tarea cambió. Actualizá antes de continuar.';end if;
 v_enabled:=coalesce((select enable_inspection from public.hotel_housekeeping_preferences where property_id=p_property_id),true);
 v_clean:=t.task_type in ('clean','stayover','checkout','inspection');
 v_next:=case when t.status in ('scheduled','assigned','blocked') then 'in_progress' when t.status='in_progress' and v_clean and v_enabled then 'inspection' when t.status in ('in_progress','inspection') then 'done' end;
 if v_next is null then raise exception 'La tarea no admite otro paso.';end if;
 if t.room_id is not null then
  select * into r from public.habitaciones where property_id=p_property_id and id=t.room_id and activa for update;
  if not found or r.estado is distinct from p_expected_room_state then raise exception 'La habitación cambió. Actualizá antes de continuar.';end if;
  if r.estado in ('mantenimiento','fuera_servicio') then raise exception 'La habitación está fuera de servicio.';end if;
  if v_clean and exists(select 1 from public.hotel_housekeeping_room_coordination where property_id=p_property_id and room_id=r.id and do_not_disturb) and v_next='in_progress' then raise exception 'La habitación está en No molestar. Confirmá con recepción antes de iniciar.';end if;
  if v_clean then
   v_target:=case when v_next='in_progress' then 'limpieza' when v_next='inspection' or not v_enabled then 'limpia' else 'inspeccionada' end;
   if v_target='limpieza' and r.estado not in ('sucia','limpieza','en_limpieza') then r:=public.hl_housekeeping_set_room_state(r.id,'sucia','[]','housekeeping_task','Inicio de tarea de limpieza');end if;
   if v_target='limpia' and r.estado='inspeccionada' then v_target:='inspeccionada';end if;
   if r.estado is distinct from v_target then r:=public.hl_housekeeping_set_room_state(r.id,v_target,coalesce(p_checklist,'[]'),'housekeeping_task','Tarea de pisos');end if;
  end if;
 end if;
 update public.hotel_housekeeping_tasks set status=v_next,started_at=case when v_next='in_progress' then coalesce(started_at,now()) else started_at end,completed_at=case when v_next='done' then now() else completed_at end,updated_at=now(),checklist=case when v_next='done' and v_clean and v_enabled then coalesce(p_checklist,'[]') else checklist end where property_id=p_property_id and id=t.id;
 return jsonb_build_object('task_id',t.id,'status',v_next,'room_id',t.room_id,'room_state',r.estado);
end $$;
revoke all on function private.hl_hk_advance_task(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function private.hl_hk_advance_task(uuid,uuid,text,text,jsonb) to authenticated;
create function public.hl_hk_advance_task(p_property_id uuid,p_task_id uuid,p_expected_status text,p_expected_room_state text,p_checklist jsonb) returns jsonb language sql security invoker set search_path to '' as $$select private.hl_hk_advance_task(p_property_id,p_task_id,p_expected_status,p_expected_room_state,p_checklist)$$;
revoke all on function public.hl_hk_advance_task(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.hl_hk_advance_task(uuid,uuid,text,text,jsonb) to authenticated;
-- Optional daily reset: once per property and civil day, only during 02:00–02:59 local.
-- Leave disabled until a hotel chooses to enable it; no historical changes.
create table private.hl_hk_daily_reset_runs(property_id uuid not null references public.properties(id),local_day date not null,changed_rooms integer not null default 0,created_at timestamptz not null default now(),primary key(property_id,local_day));
alter table private.hl_hk_daily_reset_runs enable row level security;
revoke all on private.hl_hk_daily_reset_runs from public,anon,authenticated;
create function private.hl_hk_daily_reset() returns integer language plpgsql security definer set search_path to '' as $$
declare p record;v_local timestamp;v_day date;rr public.reservas%rowtype;v_ids bigint[];v_room bigint;v_prev text;v_explicit boolean;v_count integer;v_total integer:=0;
begin
 for p in select h.property_id,coalesce(nullif(ps.settings->'preferences'->>'timezone',''),'America/Argentina/Buenos_Aires') zone from public.hotel_housekeeping_preferences h left join public.property_settings ps on ps.property_id=h.property_id where h.daily_reset order by h.property_id loop
 begin
  if not exists(select 1 from pg_catalog.pg_timezone_names z where z.name=p.zone) then continue;end if;
  v_local:=now() at time zone p.zone;v_day:=v_local::date;
  if extract(hour from v_local)<>2 then continue;end if;
  if not exists(select 1 from public.hotel_module_catalog where module_code='housekeeping' and active) then continue;end if;
  if exists(select 1 from (select s.status,s.trial_ends_at,s.grace_ends_at from public.hotel_subscriptions s where s.property_id=p.property_id order by s.created_at desc,s.id desc limit 1) s where not coalesce(s.status='active' or (s.status='trialing' and s.trial_ends_at>now()) or (s.status='grace' and s.grace_ends_at>now()),false)) then continue;end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_hk_reset:'||p.property_id::text,0));
  perform 1 from public.hotel_housekeeping_preferences where property_id=p.property_id and daily_reset for share;
  if not found then continue;end if;
  if exists(select 1 from private.hl_hk_daily_reset_runs where property_id=p.property_id and local_day=v_day) then continue;end if;
  v_count:=0;
  for rr in select * from public.reservas where property_id=p.property_id and estado='alojado' and not coalesce(no_show,false) and fecha_entrada<=v_day order by id for update loop
   v_ids:=case when cardinality(rr.habitaciones_ids)>0 then rr.habitaciones_ids else array[rr.habitacion_id] end;
   select exists(select 1 from jsonb_array_elements(coalesce(rr.habitaciones_detalle,'[]')) x where nullif(x->>'checked_in_at','') is not null) into v_explicit;
   for v_room in select distinct id from unnest(v_ids) id where id is not null order by id loop
    if coalesce(rr.room_checkout_dates,'{}')?v_room::text or exists(select 1 from jsonb_array_elements(coalesce(rr.habitaciones_detalle,'[]')) x where x->>'habitacion_id'=v_room::text and lower(coalesce(x->>'segment_role','active_room')) in ('previous_room','transient_room','scheduled_room')) or (v_explicit and not exists(select 1 from jsonb_array_elements(coalesce(rr.habitaciones_detalle,'[]')) x where x->>'habitacion_id'=v_room::text and nullif(x->>'checked_in_at','') is not null)) then continue;end if;
    select estado into v_prev from public.habitaciones where property_id=p.property_id and id=v_room and activa for update;
    if found and v_prev in ('limpia','inspeccionada','libre') and not exists(select 1 from public.hotel_housekeeping_tasks where property_id=p.property_id and room_id=v_room and status in ('in_progress','inspection')) then
     update public.habitaciones set estado='sucia' where property_id=p.property_id and id=v_room;
     insert into public.hotel_housekeeping_history(property_id,room_id,reservation_id,from_status,to_status,source,note,actor_id) values(p.property_id,v_room,rr.id,v_prev,'sucia','daily_reset','Recordatorio diario de limpieza a las 02:00 locales.',null);
     v_count:=v_count+1;
    end if;
   end loop;
  end loop;
  insert into private.hl_hk_daily_reset_runs(property_id,local_day,changed_rooms) values(p.property_id,v_day,v_count);
  v_total:=v_total+v_count;
 exception when others then
  raise warning 'Housekeeping reset skipped property %, SQLSTATE %',p.property_id,sqlstate;
 end;
 end loop;
 return v_total;
end $$;
revoke all on function private.hl_hk_daily_reset() from public,anon,authenticated;
select cron.schedule('hl-housekeeping-daily-reset','*/5 * * * *','select private.hl_hk_daily_reset();');
