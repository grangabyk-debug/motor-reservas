-- Additional isolated QA for actual canonical source definition. No production data.
\set ON_ERROR_STOP on
select public.qa_assert(current_database()='night_audit_qa','disposable canonical source QA');
alter table public.pagos add column user_id uuid,add column metodo text,add column nota text,add column moneda text,add column source text,add column provider text,add column external_ref text,add column referencia text,add column updated_at timestamptz,add column created_by uuid,add column payment_request_id uuid;
alter table public.hotel_finance_documents add column id bigint,add column group_id uuid,add column partner_id uuid,add column number text,add column currency text,add column subtotal numeric,add column tax numeric,add column total numeric,add column balance numeric,add column billing_to jsonb,add column items jsonb,add column issued_at timestamptz,add column due_at timestamptz,add column external_ref text,add column notes text,add column created_by uuid,add column created_at timestamptz,add column updated_at timestamptz;
create table public.hotel_chart_accounts(id bigint generated always as identity primary key,property_id uuid,system_key text,code text,name text);
create table public.hotel_cash_movements(id bigint,property_id uuid,created_at timestamptz,reference text,concept text,amount numeric,reservation_id bigint,currency text,movement_type text);
create table public.hotel_accounting_expenses(id bigint,property_id uuid,occurred_on date,document_number text,reference text,supplier_name text,concept text,amount numeric,tax_amount numeric,currency text,account_id bigint,status text,payment_method text);
insert into public.hotel_chart_accounts(property_id,system_key,code,name)
select p.id,k,k,k from public.properties p cross join unnest(array['accounts_receivable','lodging_revenue','vat_output','cash','wallets','bank','guest_advances','operating_expense','other_revenue','vat_input','accounts_payable']) k;
update public.property_settings set settings='{"preferences":{"timezone":"America/Argentina/Buenos_Aires"}}' where property_id='00000000-0000-0000-0000-000000000001';
insert into public.pagos(id,property_id,reserva_id,estado,monto,refunded_amount,created_at,moneda,metodo) values
(101,'00000000-0000-0000-0000-000000000001',1,'confirmado',1000,250,'2026-12-14 01:00+00','ARS','efectivo'),
(102,'00000000-0000-0000-0000-000000000001',1,'void',500,0,'2026-12-14 01:00+00','ARS','efectivo'),
(103,'00000000-0000-0000-0000-000000000001',1,'pending',800,0,'2026-12-14 01:00+00','ARS','efectivo'),
(104,'00000000-0000-0000-0000-000000000001',1,'approved',100,0,'2026-12-14 01:00+00','USD','transferencia'),
(105,'00000000-0000-0000-0000-000000000001',1,'unknown',900,0,'2026-12-14 01:00+00','ARS','efectivo');
insert into public.hotel_finance_documents(id,property_id,reservation_id,document_type,status,currency,total,tax,created_at) values
(101,'00000000-0000-0000-0000-000000000001',1,'invoice','issued','ARS',1000,0,'2026-12-14 03:00+00');
alter table public.hotel_deposits add column id uuid,add column currency text,add column method text,add column reference text,add column held_at timestamptz;
\ir night-audit-canonical-source.candidate.sql
select public.qa_assert((select sum(debit) from private.hl_night_audit_canonical_source where entry_key='pay:101')=750,'net confirmed payment after refund');
select public.qa_assert(not exists(select 1 from private.hl_night_audit_canonical_source where entry_key in ('pay:102','pay:103','pay:105')),'void, pending, unknown excluded');
select public.qa_assert((select sum(debit) from private.hl_night_audit_canonical_source where entry_key='pay:104' and currency='USD')=100,'approved USD payment retained');
select public.qa_assert((select min(entry_date) from private.hl_night_audit_canonical_source where entry_key='pay:101')='2026-12-13'::date,'hotel local posting date');
select public.qa_assert((select sum(debit) from private.hl_night_audit_canonical_source where entry_key='advance-clear:101')=750,'no cross-currency advance application');
select public.qa_assert(not exists(select 1 from private.hl_night_audit_canonical_source group by property_id,entry_key,currency having sum(debit-credit)<>0),'fixture journal balanced per entry and currency');
select public.qa_assert(not has_table_privilege('authenticated','private.hl_night_audit_canonical_source','SELECT'),'candidate source stays private');

-- Two partial invoices at identical timestamps: the same advance cannot be consumed twice.
insert into public.pagos(id,property_id,reserva_id,estado,monto,refunded_amount,created_at,moneda,metodo)
values(106,'00000000-0000-0000-0000-000000000001',2,'confirmado',900,0,'2026-12-13 12:00+00','ARS','efectivo');
insert into public.hotel_finance_documents(id,property_id,reservation_id,document_type,status,currency,total,tax,created_at) values
(102,'00000000-0000-0000-0000-000000000001',2,'invoice','issued','ARS',600,0,'2026-12-14 03:00+00'),
(103,'00000000-0000-0000-0000-000000000001',2,'invoice','issued','ARS',600,0,'2026-12-14 03:00+00');
select public.qa_assert((select sum(debit) from private.hl_night_audit_canonical_source where entry_key='advance-clear:102')=600,'first document consumes only its total');
select public.qa_assert((select sum(debit) from private.hl_night_audit_canonical_source where entry_key='advance-clear:103')=300,'second document consumes remaining advance only');
select public.qa_assert((select sum(debit) from private.hl_night_audit_canonical_source where entry_key in ('advance-clear:102','advance-clear:103'))=900,'same timestamp cannot duplicate advance');

-- Deposit cash is recorded on receipt; applying to an invoice consumes liability, not cash.
insert into public.hotel_deposits(property_id,reserva_id,status,amount,id,currency,method,held_at) values
('00000000-0000-0000-0000-000000000001',2,'held',200,'20000000-0000-0000-0000-000000000001','ARS','Efectivo','2026-12-12 12:00+00');
select public.qa_assert((select sum(debit) from private.hl_night_audit_canonical_source where entry_key='deposit-hold:20000000-0000-0000-0000-000000000001' and account_code='cash')=200,'deposit receipt cash once');
update public.hotel_deposits set status='applied' where id='20000000-0000-0000-0000-000000000001';
insert into public.pagos(id,property_id,reserva_id,estado,monto,refunded_amount,created_at,moneda,metodo,source,provider,external_ref) values
(107,'00000000-0000-0000-0000-000000000001',2,'confirmado',200,0,'2026-12-15 12:00+00','ARS','Depósito aplicado','deposit','internal','deposit:20000000-0000-0000-0000-000000000001');
select public.qa_assert((select sum(debit) from private.hl_night_audit_canonical_source where entry_key='pay:107' and account_code='guest_advances')=200,'application consumes liability');
select public.qa_assert(not exists(select 1 from private.hl_night_audit_canonical_source where entry_key='pay:107' and account_code in ('cash','bank','wallets')),'application not second cash inflow');
select public.qa_assert((select sum(debit) from private.hl_night_audit_canonical_source where entry_key='deposit-hold:20000000-0000-0000-0000-000000000001')=200,'original held receipt preserved');
