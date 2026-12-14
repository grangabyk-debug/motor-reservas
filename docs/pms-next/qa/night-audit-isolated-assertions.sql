\set ON_ERROR_STOP on
create function public.qa_assert(ok boolean,label text) returns void language plpgsql as $$begin if ok is distinct from true then raise exception 'QA failed: %',label;end if;raise notice 'PASS: %',label;end$$;
-- Run actual authenticated RPC and RLS as nonowner database role.
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.qa_assert(public.hl_night_audit_context('00000000-0000-0000-0000-000000000001')->>'capability'='manual_review_v1','authorized context');
select public.qa_assert((public.hl_night_audit_run_phase('00000000-0000-0000-0000-000000000001','preventive',current_date)->'attempt'->>'status')='recorded','manual preventive');
select public.qa_assert((public.hl_night_audit_run_phase('00000000-0000-0000-0000-000000000001','preventive',current_date)->>'already_recorded')='true','manual deduplication');
select public.qa_assert((public.hl_night_audit_run_phase('00000000-0000-0000-0000-000000000001','review',current_date-1)->'attempt'->>'status')='pending','overdue blocks review');
select public.qa_assert((public.hl_night_audit_save_schedule('00000000-0000-0000-0000-000000000001',false,'21:00','03:00','09:00')->>'preventive_at')='21:00:00','schedule persists');
do $$begin
 begin perform public.hl_night_audit_phase_history('00000000-0000-0000-0000-000000000002',current_date);raise exception 'cross property allowed';exception when insufficient_privilege then null;end;
 begin perform public.hl_night_audit_save_schedule('00000000-0000-0000-0000-000000000001',true,'22:00','02:00','08:00');raise exception 'premature activation';exception when object_not_in_prerequisite_state then null;end;
 begin perform private.hl_night_audit_tick(now());raise exception 'private tick allowed';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
select public.qa_assert(public.hl_night_audit_record_review('00000000-0000-0000-0000-000000000002',current_date-1,'manual')->>'status'='review_recorded','clean property review recorded');
select public.qa_assert((select count(*) from public.hotel_night_audit_runs)=1,'own snapshot visible');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.qa_assert((select count(*) from public.hotel_night_audit_runs)=0,'RLS hides other property snapshot');
reset role;
set role anon;
do $$begin begin perform public.hl_night_audit_context('00000000-0000-0000-0000-000000000001');raise exception 'anonymous access allowed';exception when insufficient_privilege then null;end;end$$;
reset role;
select set_config('request.jwt.claim.sub','',false);
-- Explicit activation by fixture owner ONLY in this disposable DB. Production RPC remains gated.
insert into private.hl_night_audit_schedule(property_id,enabled,start_date,changed_by) values ('00000000-0000-0000-0000-000000000002',true,current_date-1,'10000000-0000-0000-0000-000000000002');
insert into private.hl_night_audit_schedule(property_id,enabled,start_date,changed_by) values ('00000000-0000-0000-0000-000000000003',true,current_date-1,'10000000-0000-0000-0000-000000000002');
select public.qa_assert(jsonb_array_length(private.hl_night_audit_tick((current_date+time '22:01') at time zone 'UTC')->'runs')=3,'three phases without user session');
select public.qa_assert(jsonb_array_length(private.hl_night_audit_tick((current_date+time '22:01') at time zone 'UTC')->'runs')=0,'scheduler idempotency');
select public.qa_assert(not exists(select 1 from private.hl_night_audit_phase_attempts where property_id='00000000-0000-0000-0000-000000000003'),'suspended contract skipped');
select public.qa_assert(not exists(select 1 from private.hl_night_audit_phase_attempts where execution_mode='automatic' and actor_id is not null),'automatic actor not impersonated');
select public.qa_assert(not exists(select 1 from private.hl_night_audit_phase_attempts where payload->>'financial_day_closed'='true'),'no invented financial closing');
-- Immutable source and late refund fixture.
select public.qa_assert(private.hl_night_audit_reconcile_ledger('00000000-0000-0000-0000-000000000001',current_date,current_date-1)->'capture'->>'status'='source_snapshot_recorded','ledger snapshot');
update public.hotel_accounting_ledger set debit=case when debit>0 then 750 else 0 end,credit=case when credit>0 then 750 else 0 end;
select public.qa_assert(jsonb_array_length(private.hl_night_audit_reconcile_ledger('00000000-0000-0000-0000-000000000001',current_date,null)->'adjustments')=1,'late refund batch');
select public.qa_assert(jsonb_array_length(private.hl_night_audit_reconcile_ledger('00000000-0000-0000-0000-000000000001',current_date,null)->'adjustments')=0,'refund idempotency');
select public.qa_assert((select sum((x->>'debit')::numeric) from jsonb_array_elements(private.hl_night_audit_day_journal('00000000-0000-0000-0000-000000000001',current_date-1)->'source_lines') x)=1000,'original day remains unchanged');
select public.qa_assert((select sum((x->>'debit')::numeric) from private.hl_night_audit_ledger_corrections c cross join lateral jsonb_array_elements(c.lines)x)=250,'exact correction amount');
select public.qa_assert(jsonb_array_length(private.hl_night_audit_day_journal('00000000-0000-0000-0000-000000000001',current_date)->'corrections')=1,'correction belongs to posting day');
select public.qa_assert(not has_table_privilege('authenticated','private.hl_night_audit_phase_attempts','INSERT'),'private history no direct write');
select public.qa_assert(not has_function_privilege('authenticated','private.hl_night_audit_tick(timestamptz)','EXECUTE'),'scheduler execution revoked');

-- Digest uses the same authenticated boundary and contains only aggregate evidence.
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.qa_assert(jsonb_array_length(public.hl_night_audit_digest('00000000-0000-0000-0000-000000000001')->'rows')=2,'digest has recorded phases only');
select public.qa_assert(public.hl_night_audit_digest('00000000-0000-0000-0000-000000000001')->>'financial_closure_verified'='false','digest no false closure');
select public.qa_assert(not exists(select 1 from jsonb_array_elements(public.hl_night_audit_digest('00000000-0000-0000-0000-000000000001')->'rows') x where x ? 'payload' or x ? 'actor_id'),'digest exposes aggregates only');
do $$begin begin perform public.hl_night_audit_digest('00000000-0000-0000-0000-000000000002');raise exception 'cross property digest allowed';exception when insufficient_privilege then null;end;end$$;
reset role;
set role anon;
do $$begin begin perform public.hl_night_audit_digest('00000000-0000-0000-0000-000000000001');raise exception 'anonymous digest allowed';exception when insufficient_privilege then null;end;end$$;
reset role;
