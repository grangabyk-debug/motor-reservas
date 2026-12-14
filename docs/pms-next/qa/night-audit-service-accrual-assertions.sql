\set ON_ERROR_STOP on
select public.qa_assert(current_database()='night_audit_qa','isolated service accrual');
alter table public.hotel_folio_items add column id uuid,add column reservation_id bigint,add column room_id bigint,add column source_type text,add column metadata jsonb,add column invoice_document_id uuid;
\ir night-audit-service-accrual.candidate.sql
-- A clean synthetic tenant; all amounts and dates are test fixtures.
insert into public.properties values ('00000000-0000-0000-0000-000000000005');
insert into public.reservas(id,property_id,numero_reserva,fecha_entrada,fecha_salida,estado,moneda,precio_total,habitacion_id,habitaciones_ids,habitaciones_detalle,room_checkout_dates)
values(501,'00000000-0000-0000-0000-000000000005','QA-501','2026-12-12','2026-12-14','finalizada','ARS',363,51,array[51]::bigint[],
'[{"habitacion_id":51,"fecha_entrada":"2026-12-12","fecha_salida":"2026-12-14","tarifas_por_noche":[{"fecha":"2026-12-12","tarifa_neta":100,"fuente":"manual"},{"fecha":"2026-12-13","tarifa_neta":200,"fuente":"calendar_room"}]}]','{}');
insert into public.hotel_folio_items(id,property_id,reservation_id,room_id,currency,total,tax,subtotal,status,service_date,source_type,metadata)
values('50000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000005',501,51,'ARS',363,63,300,'active','2026-12-12','lodging','{}'),
('50000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000005',501,51,'USD',12.10,2.10,10,'active','2026-12-13','parking','{}');
select public.qa_assert((select count(*)=3 from private.hl_night_audit_folio_service_events('00000000-0000-0000-0000-000000000005','2026-12-12','2026-12-14')),'two nights and one service');
select public.qa_assert((select sum(net)=200 and sum(gross)=242 from private.hl_night_audit_folio_service_events('00000000-0000-0000-0000-000000000005','2026-12-13','2026-12-13') where currency='ARS'),'exact nightly rate, not average');
select public.qa_assert((select sum(net)=10 from private.hl_night_audit_folio_service_events('00000000-0000-0000-0000-000000000005','2026-12-13','2026-12-13') where currency='USD'),'currency isolated');
select public.qa_assert((select count(*)=0 from private.hl_night_audit_folio_service_events('00000000-0000-0000-0000-000000000005','2026-12-14','2026-12-14')),'departure day no lodging accrual');
select public.qa_assert((select count(*)=0 from private.hl_night_audit_folio_service_events('00000000-0000-0000-0000-000000000004','2026-12-12','2026-12-14')),'property isolation');
do $qa$ declare a jsonb;b jsonb;
begin
 a:=private.hl_night_audit_service_entry('service:1','50000000-0000-0000-0000-000000000001','ARS',300,'unbilled','lodging');
 b:=private.hl_night_audit_invoice_accrual_offset('60000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','ARS',300,'unbilled','lodging');
 perform private.hl_night_audit_ledger_delta(a,a);
 perform private.hl_night_audit_ledger_delta(b,b);
 perform public.qa_assert((select sum((x->>'credit')::numeric-(x->>'debit')::numeric)=0 from jsonb_array_elements(a||b)x where x->>'account_code'='lodging'),'invoice offset cancels only recognized revenue');
 perform public.qa_assert((select sum((x->>'debit')::numeric-(x->>'credit')::numeric)=0 from jsonb_array_elements(a||b)x where x->>'account_code'='unbilled'),'unbilled receivable cleared');
end $qa$;
begin;
update public.hotel_folio_items set source_type='adjustment' where id='50000000-0000-0000-0000-000000000002';
do $qa$ begin begin perform private.hl_night_audit_folio_service_events('00000000-0000-0000-0000-000000000005','2026-12-12','2026-12-14');raise exception 'unclassified adjustment accepted';exception when invalid_parameter_value then null;end;end $qa$;
rollback;
begin;
update public.reservas set habitaciones_detalle='[{"habitacion_id":51}]' where id=501;
do $qa$ begin begin perform private.hl_night_audit_folio_service_events('00000000-0000-0000-0000-000000000005','2026-12-12','2026-12-14');raise exception 'missing rates accepted';exception when invalid_parameter_value then null;end;end $qa$;
rollback;
select public.qa_assert(not has_function_privilege('authenticated','private.hl_night_audit_folio_service_events(uuid,date,date)','execute'),'private service source');

-- An invoice on the second night offsets the earned first night and defers the second.
do $qa$ declare s jsonb; all_lines jsonb; day_lines jsonb; events jsonb:='[{"service_date":"2026-12-12","net":100},{"service_date":"2026-12-13","net":200}]';
begin
 s:=private.hl_night_audit_service_invoice_schedule('50000000-0000-0000-0000-000000000001','ARS',events,'60000000-0000-0000-0000-000000000001','2026-12-13',300,'unbilled','deferred','lodging');
 select jsonb_agg(l) into all_lines from jsonb_array_elements(s)d cross join lateral jsonb_array_elements(d->'lines') l;
 perform private.hl_night_audit_ledger_delta(all_lines,all_lines);
 perform public.qa_assert((select sum((l->>'credit')::numeric-(l->>'debit')::numeric)=0 from jsonb_array_elements(all_lines)l where l->>'account_code'='lodging'),'combined invoice revenue offset');
 perform public.qa_assert((select sum((l->>'debit')::numeric-(l->>'credit')::numeric)=0 from jsonb_array_elements(all_lines)l where l->>'account_code'='deferred'),'deferred fully earned');
 perform public.qa_assert((select sum((l->>'debit')::numeric-(l->>'credit')::numeric)=0 from jsonb_array_elements(all_lines)l where l->>'account_code'='unbilled'),'unbilled fully invoiced');
 s:=private.hl_night_audit_service_invoice_schedule('50000000-0000-0000-0000-000000000001','ARS',events,'60000000-0000-0000-0000-000000000001','2026-12-11',300,'unbilled','deferred','lodging');
 select jsonb_agg(l) into day_lines from jsonb_array_elements(s)d cross join lateral jsonb_array_elements(d->'lines') l where d->>'date'='2026-12-11';
 perform public.qa_assert((select sum((l->>'debit')::numeric)=300 from jsonb_array_elements(day_lines)l where l->>'account_code'='lodging'),'preinvoice revenue fully deferred');
 begin perform private.hl_night_audit_service_invoice_schedule('50000000-0000-0000-0000-000000000001','ARS',events,'60000000-0000-0000-0000-000000000001','2026-12-11',299,'unbilled','deferred','lodging');raise exception 'unreconciled invoice accepted';exception when invalid_parameter_value then null;end;
end $qa$;
