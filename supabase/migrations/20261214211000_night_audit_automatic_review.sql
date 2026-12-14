-- Automatic reviews only; no accounting close, payments, or external notifications.
create table private.hl_night_audit_worker_health (
 singleton boolean primary key default true check(singleton),
 last_success_at timestamptz not null
);
alter table private.hl_night_audit_worker_health enable row level security;
revoke all on private.hl_night_audit_worker_health from public,anon,authenticated,service_role;
create function private.hl_night_audit_worker_ready() returns boolean
language sql stable set search_path='' as $health$
 select exists(select 1 from private.hl_night_audit_worker_health where singleton and last_success_at>=now()-interval '15 minutes' and last_success_at<=now())
$health$;
create function private.hl_night_audit_worker() returns void
language plpgsql set search_path='' as $worker$
begin
 if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('hl-night-audit-worker',0)) then return;end if;
 perform private.hl_night_audit_tick(now());
 insert into private.hl_night_audit_worker_health(singleton,last_success_at) values(true,clock_timestamp())
 on conflict(singleton) do update set last_success_at=excluded.last_success_at;
end $worker$;
revoke all on function private.hl_night_audit_worker(),private.hl_night_audit_worker_ready() from public,anon,authenticated,service_role;
-- No configuration is enabled by this migration. Activation requires fresh worker heartbeat and opt-in.
alter table private.hl_night_audit_schedule drop constraint night_audit_manual_release_only;
-- Candidate after scheduler overlay. Persist configuration only; no cron registration.
-- No historical backfill: enabling starts with the property's current local calendar date.
create or replace function public.hl_night_audit_schedule_settings(p_property_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare v_config private.hl_night_audit_schedule%rowtype;
begin
 if p_property_id is null or auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager']::text[]),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then raise exception using errcode='42501',message='No tenés permisos para configurar la auditoría.';end if;
 select * into v_config from private.hl_night_audit_schedule where property_id=p_property_id;
 return jsonb_build_object('property_id',p_property_id,'configured',found,'enabled',coalesce(v_config.enabled,false),'start_date',v_config.start_date,'preventive_at',coalesce(v_config.preventive_at,time '22:00'),'review_at',coalesce(v_config.review_at,time '02:00'),'summary_at',coalesce(v_config.summary_at,time '08:00'),'last_tick_at',v_config.last_tick_at,'last_error_code',v_config.last_error_code,'scheduler_live_verified',private.hl_night_audit_worker_ready(),'financial_closure_enabled',false);
end $fn$;
create or replace function public.hl_night_audit_save_schedule(p_property_id uuid,p_enabled boolean,p_preventive_at time,p_review_at time,p_summary_at time)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare v_day date;
begin
 if p_property_id is null or auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager']::text[]),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then raise exception using errcode='42501',message='No tenés permisos para configurar la auditoría.';end if;
 if p_enabled is null or p_preventive_at is null or p_review_at is null or p_summary_at is null or p_preventive_at<time '12:00' or p_preventive_at>=time '24:00' or p_review_at<time '00:00' or p_review_at>=time '06:00' or p_summary_at<time '06:00' or p_summary_at>=time '24:00' then raise exception using errcode='22023',message='Revisá los horarios de la auditoría.';end if;
 -- Activation stays unavailable until a release explicitly verifies the deployed scheduler.
 if p_enabled and (not private.hl_night_audit_worker_ready() or not private.hl_night_audit_system_allowed(p_property_id)) then raise exception using errcode='55000',message='El programador no está disponible o el contrato no habilita esta operación.';end if;
 v_day:=private.hl_night_audit_local_date(p_property_id);
 insert into private.hl_night_audit_schedule as current_schedule(property_id,enabled,start_date,preventive_at,review_at,summary_at,changed_by)
 values(p_property_id,p_enabled,v_day,p_preventive_at,p_review_at,p_summary_at,auth.uid())
 on conflict(property_id) do update set start_date=case when excluded.enabled and not current_schedule.enabled then excluded.start_date else current_schedule.start_date end,enabled=excluded.enabled,preventive_at=excluded.preventive_at,review_at=excluded.review_at,summary_at=excluded.summary_at,changed_by=excluded.changed_by,changed_at=clock_timestamp();
 return public.hl_night_audit_schedule_settings(p_property_id);
end $fn$;
revoke all on function public.hl_night_audit_schedule_settings(uuid),public.hl_night_audit_save_schedule(uuid,boolean,time,time,time) from public,anon,authenticated;
grant execute on function public.hl_night_audit_schedule_settings(uuid),public.hl_night_audit_save_schedule(uuid,boolean,time,time,time) to authenticated;

create or replace function public.hl_night_audit_context(p_property_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if p_property_id is null or auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']::text[]),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then
  raise exception using errcode='42501',message='No tenés permisos para acceder a la auditoría.';
 end if;
 return jsonb_build_object('property_id',p_property_id,'local_date',private.hl_night_audit_local_date(p_property_id),'capability','manual_review_v1','automatic_enabled',private.hl_night_audit_worker_ready(),'financial_closure_enabled',false);
end $fn$;
revoke all on function public.hl_night_audit_context(uuid) from public,anon,authenticated;
grant execute on function public.hl_night_audit_context(uuid) to authenticated;
