\set ON_ERROR_STOP on
select public.qa_assert(current_database()='night_audit_qa','disposable financial writer test');
-- Use the actual canonical view from the earlier canonical fixture step.
create table public.hotel_folio_payment_allocations(property_id uuid,payment_id bigint,amount numeric,currency text);
\ir night-audit-canonical-journal-overlay.candidate.sql
-- Start a new, clean property's ledger at yesterday. Existing legacy fixture captures remain intact.
insert into public.pagos(id,property_id,reserva_id,estado,monto,refunded_amount,created_at,moneda,metodo)
values(201,'00000000-0000-0000-0000-000000000002',null,'confirmado',1000,0,(current_date-1+time '12:00') at time zone 'UTC','ARS','efectivo');
select public.qa_assert(private.hl_night_audit_record_ledger_state('00000000-0000-0000-0000-000000000002',current_date-1,current_date-1,private.hl_night_audit_source_lines('00000000-0000-0000-0000-000000000002',current_date-1))->>'status'='source_snapshot_recorded','canonical snapshot recorded');
\ir night-audit-financial-write-coordination.candidate.sql
begin;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
update public.pagos set refunded_amount=100 where id=201;
update public.pagos set refunded_amount=250 where id=201;
commit;
select public.qa_assert((select count(*)=1 from private.hl_night_audit_ledger_corrections where property_id='00000000-0000-0000-0000-000000000002'),'two writes one correction at commit');
select public.qa_assert((select sum((x->>'debit')::numeric)=250 from private.hl_night_audit_ledger_corrections c cross join lateral jsonb_array_elements(c.lines)x where c.property_id='00000000-0000-0000-0000-000000000002'),'refund exact amount');
select public.qa_assert((select bool_and(actor_id='10000000-0000-0000-0000-000000000002' and transaction_id is not null and source_tables=array['pagos'] and posting_date=current_date) from private.hl_night_audit_ledger_corrections where property_id='00000000-0000-0000-0000-000000000002'),'actual actor source and posting date');
begin;
update public.pagos set refunded_amount=400 where id=201;
rollback;
select public.qa_assert((select count(*)=1 from private.hl_night_audit_ledger_corrections where property_id='00000000-0000-0000-0000-000000000002'),'rollback no correction');
begin;
update public.pagos set refunded_amount=400 where id=201;
commit;
select public.qa_assert((select count(*)=2 from private.hl_night_audit_ledger_corrections where property_id='00000000-0000-0000-0000-000000000002'),'second refund creates second batch');
select public.qa_assert((select sum((x->>'debit')::numeric)=400 from private.hl_night_audit_ledger_corrections c cross join lateral jsonb_array_elements(c.lines)x where c.property_id='00000000-0000-0000-0000-000000000002'),'total cumulative refund 400');
update public.pagos set refunded_amount=400 where id=201;
select public.qa_assert((select count(*)=2 from private.hl_night_audit_ledger_corrections where property_id='00000000-0000-0000-0000-000000000002'),'same net balance no duplicate');
select public.qa_assert((select sum((x->>'debit')::numeric)=1000 from jsonb_array_elements(private.hl_night_audit_day_journal('00000000-0000-0000-0000-000000000002',current_date-1)->'source_lines') x),'original preserved');
do $qa$ begin
 begin update private.hl_night_audit_ledger_days set source_lines='[]' where property_id='00000000-0000-0000-0000-000000000002';raise exception 'snapshot mutation accepted';exception when object_not_in_prerequisite_state then null;end;
 begin delete from private.hl_night_audit_ledger_corrections where property_id='00000000-0000-0000-0000-000000000002';raise exception 'correction delete accepted';exception when object_not_in_prerequisite_state then null;end;
 begin truncate private.hl_night_audit_ledger_corrections;raise exception 'truncate accepted';exception when object_not_in_prerequisite_state then null;end;
end $qa$;
select public.qa_assert(not has_function_privilege('authenticated','private.hl_night_audit_post_source_event()','execute'),'writer trigger not client callable');
