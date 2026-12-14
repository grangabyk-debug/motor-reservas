\set ON_ERROR_STOP on
select public.qa_assert(current_database()='night_audit_qa','isolated close coordinator test');
\ir night-audit-journal-close.candidate.sql
-- A new synthetic hotel with no incomplete financial sources. Do not retrofit previous captures.
insert into public.properties values ('00000000-0000-0000-0000-000000000004');
insert into public.property_members values ('00000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000004','owner');
insert into public.property_settings values ('00000000-0000-0000-0000-000000000004','{"preferences":{"timezone":"UTC"}}');
insert into public.hotel_chart_accounts(property_id,system_key,code,name) select '00000000-0000-0000-0000-000000000004',system_key,code,name from public.hotel_chart_accounts where property_id='00000000-0000-0000-0000-000000000002';
insert into private.hl_night_audit_journal_start(property_id,first_date,authorized_by) values ('00000000-0000-0000-0000-000000000004',current_date-2,'10000000-0000-0000-0000-000000000004');
insert into public.pagos(id,property_id,estado,monto,refunded_amount,created_at,moneda,metodo) values(401,'00000000-0000-0000-0000-000000000004','confirmado',1000,0,(current_date-2+time '12:00') at time zone 'UTC','ARS','efectivo');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
do $qa$ begin
 begin perform private.hl_night_audit_close_journal('00000000-0000-0000-0000-000000000004',current_date-1);raise exception 'skipped day';exception when invalid_parameter_value then null;end;
 begin perform private.hl_night_audit_close_journal('00000000-0000-0000-0000-000000000004',current_date);raise exception 'today closed';exception when invalid_parameter_value then null;end;
end $qa$;
insert into public.hotel_folio_items(property_id,currency,total,tax,subtotal,status,service_date) values ('00000000-0000-0000-0000-000000000004','ARS',100,0,100,'active',current_date-2);
select public.qa_assert(private.hl_night_audit_close_journal('00000000-0000-0000-0000-000000000004',current_date-2)->>'status'='source_incomplete','missing folio posting blocks close');
delete from public.hotel_folio_items where property_id='00000000-0000-0000-0000-000000000004';
select public.qa_assert(private.hl_night_audit_close_journal('00000000-0000-0000-0000-000000000004',current_date-2)->>'journal_closed'='true','verified journal closed');
select public.qa_assert(private.hl_night_audit_close_journal('00000000-0000-0000-0000-000000000004',current_date-2)->>'already_closed'='true','idempotent close');
select public.qa_assert((select sum((x->>'debit')::numeric)=1000 from private.hl_night_audit_ledger_days d cross join lateral jsonb_array_elements(d.source_lines)x where d.property_id='00000000-0000-0000-0000-000000000004'),'frozen original total');
select public.qa_assert(private.hl_night_audit_close_journal('00000000-0000-0000-0000-000000000004',current_date-1)->>'journal_closed'='true','next sequential date closes');
update public.pagos set refunded_amount=200 where id=401;
select public.qa_assert((select sum((x->>'debit')::numeric)=200 from private.hl_night_audit_ledger_corrections c cross join lateral jsonb_array_elements(c.lines)x where c.property_id='00000000-0000-0000-0000-000000000004' and c.posting_date=current_date),'refund after both closures posts today');
select public.qa_assert((select sum((x->>'debit')::numeric)=1000 from private.hl_night_audit_ledger_days d cross join lateral jsonb_array_elements(d.source_lines)x where d.property_id='00000000-0000-0000-0000-000000000004'),'closed original unaffected');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
do $qa$ begin begin perform private.hl_night_audit_close_journal('00000000-0000-0000-0000-000000000004',current_date-2);raise exception 'cross property close';exception when insufficient_privilege then null;end;end $qa$;
select public.qa_assert(not has_function_privilege('authenticated','private.hl_night_audit_close_journal(uuid,date)','execute'),'not publicly activated');
