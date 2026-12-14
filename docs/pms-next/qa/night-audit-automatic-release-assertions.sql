\set ON_ERROR_STOP on
select public.qa_assert(current_database()='night_audit_qa','isolated automatic release QA');
-- Previous candidate QA removed the manual gate for its fixture worker test. Restore release starting state.
update private.hl_night_audit_schedule set enabled=false;
alter table private.hl_night_audit_schedule add constraint night_audit_manual_release_only check (enabled=false);
\ir ../../../supabase/migrations/20261214211000_night_audit_automatic_review.sql
select public.qa_assert(not private.hl_night_audit_worker_ready(),'no invented worker readiness');
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $qa$ begin
 begin perform public.hl_night_audit_save_schedule('00000000-0000-0000-0000-000000000002',true,'22:00','02:00','08:00');raise exception 'activation before worker allowed';exception when object_not_in_prerequisite_state then null;end;
 begin perform private.hl_night_audit_worker();raise exception 'worker exposed';exception when insufficient_privilege then null;end;
end $qa$;
reset role;
select set_config('request.jwt.claim.sub','',false);
select private.hl_night_audit_worker();
select public.qa_assert(private.hl_night_audit_worker_ready(),'real worker heartbeat');
select public.qa_assert(not exists(select 1 from private.hl_night_audit_schedule where enabled),'worker never opts in hotel');
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.qa_assert(public.hl_night_audit_context('00000000-0000-0000-0000-000000000002')->>'automatic_enabled'='true','live capability');
select public.qa_assert(public.hl_night_audit_save_schedule('00000000-0000-0000-0000-000000000002',true,'22:00','02:00','08:00')->>'enabled'='true','authorized opt-in');
select public.qa_assert(public.hl_night_audit_schedule_settings('00000000-0000-0000-0000-000000000002')->>'start_date'=current_date::text,'activation starts today, no backfill');
select public.qa_assert(public.hl_night_audit_save_schedule('00000000-0000-0000-0000-000000000002',false,'22:00','02:00','08:00')->>'enabled'='false','authorized opt-out');
do $qa$ begin
 begin perform public.hl_night_audit_save_schedule('00000000-0000-0000-0000-000000000001',true,'22:00','02:00','08:00');raise exception 'cross property allowed';exception when insufficient_privilege then null;end;
end $qa$;
reset role;
update private.hl_night_audit_worker_health set last_success_at=now()-interval '16 minutes';
select public.qa_assert(not private.hl_night_audit_worker_ready(),'stale heartbeat cannot claim ready');
select public.qa_assert(not has_function_privilege('authenticated','private.hl_night_audit_worker()','EXECUTE'),'private worker ACL');
