#!/usr/bin/env bash
# Run ONLY on disposable CI database after isolated assertions.
set -euo pipefail
[[ "${PGHOST:-}" == "127.0.0.1" && "${PGDATABASE:-}" == "night_audit_qa" ]] || { echo "Disposable local CI required"; exit 1; }
psql -X -v ON_ERROR_STOP=1 <<'SQL'
select public.qa_assert(current_database()='night_audit_qa','isolated concurrency target');
update public.hotel_accounting_ledger set debit=case when debit>0 then 600 else 0 end,credit=case when credit>0 then 600 else 0 end;
SQL
# Each worker calls the same revision/adjustment while the first holds its transaction lock.
run_revision() {
 psql -X -v ON_ERROR_STOP=1 <<'SQL'
begin;
select private.hl_night_audit_phase_core('00000000-0000-0000-0000-000000000002','review',current_date-2,'automatic',null);
select pg_sleep(1);
commit;
SQL
}
run_adjustment() {
 psql -X -v ON_ERROR_STOP=1 <<'SQL'
begin;
select private.hl_night_audit_reconcile_ledger('00000000-0000-0000-0000-000000000001',current_date,null);
select pg_sleep(1);
commit;
SQL
}
run_revision & a=$!
run_revision & b=$!
wait "$a"; wait "$b"
run_adjustment & a=$!
run_adjustment & b=$!
wait "$a"; wait "$b"
psql -X -v ON_ERROR_STOP=1 <<'SQL'
select public.qa_assert((select count(*) from public.hotel_night_audit_runs where property_id='00000000-0000-0000-0000-000000000002' and audit_date=current_date-2)=1,'two connections one review snapshot');
select public.qa_assert((select count(*) from private.hl_night_audit_phase_attempts where property_id='00000000-0000-0000-0000-000000000002' and audit_date=current_date-2 and phase='review')=1,'two connections one phase attempt');
select public.qa_assert((select count(*) from private.hl_night_audit_ledger_corrections where property_id='00000000-0000-0000-0000-000000000001')=2,'second partial refund creates one additional batch');
select public.qa_assert((select sum((x->>'debit')::numeric) from private.hl_night_audit_ledger_corrections c cross join lateral jsonb_array_elements(c.lines)x)=400,'concurrent correction totals 400 not duplicated');
select public.qa_assert((select sum((x->>'debit')::numeric) from jsonb_array_elements(private.hl_night_audit_day_journal('00000000-0000-0000-0000-000000000001',current_date-1)->'source_lines')x)=1000,'original stays immutable after concurrent requests');
SQL
