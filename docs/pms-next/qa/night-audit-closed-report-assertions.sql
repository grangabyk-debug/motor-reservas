\set ON_ERROR_STOP on
select public.qa_assert(current_database()='night_audit_qa','isolated closed report');
\ir night-audit-closed-report.candidate.sql
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
select public.qa_assert(private.hl_night_audit_closed_report('00000000-0000-0000-0000-000000000004',current_date-2,current_date-1)->>'status'='journal_closed','closed range read');
select public.qa_assert((private.hl_night_audit_closed_report('00000000-0000-0000-0000-000000000004',current_date-2,current_date-1)->'totals'->0->>'debit')::numeric=1000,'original report unchanged after refund');
select public.qa_assert(private.hl_night_audit_closed_report('00000000-0000-0000-0000-000000000004',current_date-1,current_date)->'totals'='null'::jsonb,'missing day never reported as zero');
select public.qa_assert(private.hl_night_audit_close_journal('00000000-0000-0000-0000-000000000004',current_date-2)->>'already_closed'='true','report cannot reopen closure');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
do $qa$ begin begin perform private.hl_night_audit_closed_report('00000000-0000-0000-0000-000000000004',current_date-2,current_date-1);raise exception 'cross property report';exception when insufficient_privilege then null;end;end $qa$;
select public.qa_assert(not has_function_privilege('authenticated','private.hl_night_audit_closed_report(uuid,date,date)','execute'),'no client grant');
