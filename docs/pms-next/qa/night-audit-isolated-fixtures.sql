-- Isolated CI ONLY. Never run against an existing hotel database.
\set ON_ERROR_STOP on
do $$ begin if current_database()<>'night_audit_qa' or to_regclass('public.properties') is not null then raise exception 'Disposable empty night_audit_qa required';end if;end $$;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create schema auth;
create schema private;
grant usage on schema public,auth,private to authenticated,anon,service_role;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table public.properties(id uuid primary key);
create table public.property_members(property_id uuid,user_id uuid,role text);
create table public.property_settings(property_id uuid primary key,settings jsonb);
create table public.hotel_subscriptions(id bigint generated always as identity,property_id uuid,plan_code text,status text,trial_ends_at timestamptz,grace_ends_at timestamptz,created_at timestamptz default now());
create table public.hotel_module_catalog(module_code text,active boolean);
create function private.hl_operational_property_role(p uuid,roles text[]) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.property_members where property_id=p and user_id=auth.uid() and role=any(roles))$$;
create function private.property_has_module(p uuid,m text) returns boolean language sql stable security definer set search_path='' as $$select private.hl_operational_property_role(p,array['owner','admin','manager','night_audit']) and exists(select 1 from public.hotel_module_catalog where module_code=m and active) and not exists(select 1 from public.hotel_subscriptions where property_id=p and status='suspended')$$;
create function public.hl_operational_date(p uuid,t timestamptz default now()) returns date language sql stable as $$select (t at time zone 'UTC')::date$$;
create function private.hl_room_is_checked_in(d jsonb,r bigint) returns boolean language sql immutable as $$select exists(select 1 from jsonb_array_elements(coalesce(d,'[]')) e where e->>'habitacion_id'=r::text and e->>'checked_in'='true')$$;
create function public.hl_reservation_room_effective_end_date(d jsonb,c jsonb,r bigint,default_date date) returns date language sql immutable as $$select coalesce((select max((e->>'fecha_salida')::date) from jsonb_array_elements(coalesce(d,'[]')) e where e->>'habitacion_id'=r::text and e->>'fecha_salida' is not null),default_date)$$;
create table public.reservas(id bigint primary key,property_id uuid,numero_reserva text,fecha_entrada date,fecha_salida date,estado text,moneda text,precio_total numeric,habitacion_id bigint,habitaciones_ids bigint[],habitaciones_detalle jsonb,room_checkout_dates jsonb,no_show boolean default false,merged_into_id bigint);
create table public.pagos(id bigint primary key,property_id uuid,reserva_id bigint,estado text,monto numeric,refunded_amount numeric,created_at timestamptz);
create table public.hotel_deposits(property_id uuid,reserva_id bigint,status text,amount numeric);
create table public.hotel_finance_documents(property_id uuid,reservation_id bigint,payment_id bigint,document_type text,status text);
create table public.hotel_folios(property_id uuid,reservation_id bigint,room_id bigint,currency text,balance numeric);
create function private.hl_room_folio_balance(r bigint,h bigint) returns numeric language sql stable as $$select coalesce(sum(balance),0) from public.hotel_folios where reservation_id=r and room_id=h$$;
create table public.hotel_cash_sessions(id bigint,property_id uuid,status text,opened_at timestamptz,closed_at timestamptz,closing_amount numeric,expected_amount numeric,closing_amount_usd numeric,expected_amount_usd numeric);
create table public.hotel_folio_items(property_id uuid,currency text,total numeric,tax numeric,subtotal numeric,status text,service_date date);
-- Model the existing dynamic ledger with fixture lines; this is not the real ledger view.
create table public.hotel_accounting_ledger(property_id uuid,entry_key text,source_type text,source_id text,entry_date date,reference text,description text,account_code text,account_name text,debit numeric,credit numeric,reservation_id bigint,currency text);
create table public.qa_closed_periods(property_id uuid,day date);
create function public.hl_accounting_period_closed(p uuid,d date) returns boolean language sql stable as $$select exists(select 1 from public.qa_closed_periods where property_id=p and day=d)$$;
insert into public.properties values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'),('00000000-0000-0000-0000-000000000003');
insert into public.property_members values ('00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','owner'),('00000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','owner');
insert into public.property_settings select id,'{"preferences":{"timezone":"UTC"}}' from public.properties;
insert into public.hotel_module_catalog values ('finance',true),('core_pms',true);
insert into public.hotel_subscriptions(property_id,plan_code,status) values ('00000000-0000-0000-0000-000000000003','base','suspended');
insert into public.reservas(id,property_id,numero_reserva,fecha_entrada,fecha_salida,estado,moneda,precio_total,habitacion_id,habitaciones_ids,habitaciones_detalle,room_checkout_dates) values
(1,'00000000-0000-0000-0000-000000000001','QA-1',current_date-3,current_date-1,'alojado','ARS',1000,11,array[11]::bigint[],'[{"habitacion_id":11,"checked_in":true}]','{}'),
(2,'00000000-0000-0000-0000-000000000001','QA-2',current_date-1,current_date+1,'confirmada','ARS',500,12,array[12]::bigint[],'[]','{}');
insert into public.hotel_folios values ('00000000-0000-0000-0000-000000000001',1,11,'ARS',200);
insert into public.hotel_accounting_ledger values
('00000000-0000-0000-0000-000000000001','pay:1','payment','1',current_date-1,'QA','Payment','cash','Cash',1000,0,1,'ARS'),
('00000000-0000-0000-0000-000000000001','pay:1','payment','1',current_date-1,'QA','Payment','advance','Advance',0,1000,1,'ARS');
