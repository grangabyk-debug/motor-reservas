-- CANDIDATE: disposable PostgreSQL only, never run on production without review.
-- Module orders are independent of Starter. An approved payment for a known
-- period is the sole source of paid access; expiry is evaluated at read time.
begin;
create table public.hl_addon_sale_catalog(
 module_code text primary key,
 amount_cents bigint not null check(amount_cents between 1 and 100000000000),
 sale_enabled boolean not null default false,
 operational boolean not null default false,
 check(not sale_enabled or operational)
);
-- Prices are the published ARS monthly catalog, in cents. No sales enabled.
insert into public.hl_addon_sale_catalog(module_code,amount_cents) values
 ('channel_manager',8990000),('arca',8990000),('whatsapp',14990000),('ai',8990000),
 ('revenue',14990000),('maintenance',2490000),('purchasing',3490000),('guest_crm',4990000),
 ('intelligence',5990000),('automations',3990000),('groups',2990000),('keys_access',2490000),('website_booking',3990000);
create table public.hl_addon_orders(
 id uuid primary key default gen_random_uuid(),
 property_id uuid not null references public.properties(id) on delete restrict,
 module_code text not null references public.hl_addon_sale_catalog(module_code) on delete restrict,
 consent_actor uuid not null, consent_at timestamptz not null default now(),
 consent_version text not null check(consent_version='addon-monthly-v1'),
 payer_email text not null check(char_length(payer_email) between 3 and 254),
 amount_cents bigint not null check(amount_cents between 1 and 100000000000),
 currency text not null default 'ARS' check(currency='ARS'),
 cycle text not null default 'monthly' check(cycle='monthly'),
 seller_id text not null check(seller_id ~ '^[0-9]{1,16}$'),
 application_id text not null check(application_id ~ '^[0-9]{1,16}$'),
 state text not null default 'claimed' check(state in ('claimed','uncertain','pending','authorized','paused','cancelled','closed')),
 provider_subscription_id text unique check(provider_subscription_id ~ '^[A-Za-z0-9_-]{1,128}$'),
 payer_id text check(payer_id ~ '^[0-9]{1,16}$'),
 provider_modified_at timestamptz,
 cancelled_at timestamptz,
 unique(id,property_id,module_code),
 check(state in ('claimed','uncertain','closed') or (provider_subscription_id is not null and payer_id is not null))
);
create unique index hl_addon_one_open_order on public.hl_addon_orders(property_id,module_code) where state<>'closed';
create table public.hl_addon_periods(
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null,property_id uuid not null,module_code text not null,
 starts_at timestamptz not null,ends_at timestamptz not null,due_at timestamptz not null,
 amount_cents bigint not null check(amount_cents between 1 and 100000000000),
 currency text not null default 'ARS' check(currency='ARS'),
 foreign key(order_id,property_id,module_code) references public.hl_addon_orders(id,property_id,module_code) on delete restrict,
 unique(id,order_id,property_id,module_code),unique(order_id,due_at),
 check(starts_at=due_at and ends_at>starts_at and isfinite(starts_at) and isfinite(ends_at))
);
create table public.hl_addon_payments(
 provider_payment_id text primary key check(provider_payment_id ~ '^[0-9]{1,20}$'),
 provider_charge_id text not null check(provider_charge_id ~ '^[0-9]{1,20}$'),
 period_id uuid not null,order_id uuid not null,property_id uuid not null,module_code text not null,
 amount_cents bigint not null check(amount_cents between 1 and 100000000000),
 refunded_cents bigint not null check(refunded_cents>=0 and refunded_cents<=amount_cents),
 currency text not null default 'ARS' check(currency='ARS'),
 state text not null check(state in ('approved','pending','rejected','cancelled','refunded','charged_back','in_process','in_mediation','authorized')),
 modified_at timestamptz not null check(isfinite(modified_at)),
 foreign key(period_id,order_id,property_id,module_code) references public.hl_addon_periods(id,order_id,property_id,module_code) on delete restrict
);
create index hl_addon_payment_period on public.hl_addon_payments(period_id);
alter table public.hl_addon_sale_catalog enable row level security;
alter table public.hl_addon_orders enable row level security;
alter table public.hl_addon_periods enable row level security;
alter table public.hl_addon_payments enable row level security;
revoke all on public.hl_addon_sale_catalog,public.hl_addon_orders,public.hl_addon_periods,public.hl_addon_payments from public,anon,authenticated,service_role;
grant select on public.hl_addon_sale_catalog to service_role;
grant select,insert,update on public.hl_addon_orders,public.hl_addon_periods,public.hl_addon_payments to service_role;

-- Only the trusted server passes verified actor/email and catalog quote; this
-- function rechecks owner, account and exact persisted amount under a lock.
create function public.hl_addon_claim(p_property uuid,p_module text,p_actor uuid,p_email text,p_amount bigint,p_seller text,p_app text,p_consent text)
returns uuid language plpgsql security invoker set search_path=public,pg_temp as $a$
declare s public.hotel_subscriptions%rowtype; offer public.hl_addon_sale_catalog%rowtype; result_id uuid;
begin
 if p_actor is null or p_email is null or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or lower(p_email) like '%@testuser.com' or p_consent is distinct from 'addon-monthly-v1' then raise exception 'invalid_consent';end if;
 if not exists(select 1 from public.properties where id=p_property and owner_id=p_actor) and not exists(select 1 from public.property_members where property_id=p_property and user_id=p_actor and role='owner') then raise exception 'forbidden';end if;
 if exists(select 1 from public.platform_property_controls where property_id=p_property and account_enabled=false) then raise exception 'account_disabled';end if;
 select * into s from public.hotel_subscriptions where property_id=p_property for update;
 if not found or s.plan_code is distinct from 'base' or not coalesce(s.status='active' or (s.status='trialing' and s.trial_ends_at>now()) or (s.status='grace' and s.grace_ends_at>now()),false) then raise exception 'base_not_active';end if;
 select * into offer from public.hl_addon_sale_catalog where module_code=p_module;
 if not found or not offer.sale_enabled or not offer.operational or offer.amount_cents is distinct from p_amount then raise exception 'module_unavailable';end if;
 -- Existing administrative entitlements, even disabled overrides, are preserved.
 if exists(select 1 from public.hotel_feature_entitlements where property_id=p_property and feature_code=p_module) then raise exception 'existing_entitlement_review';end if;
 insert into public.hl_addon_orders(property_id,module_code,consent_actor,consent_version,payer_email,amount_cents,seller_id,application_id)
 values(p_property,p_module,p_actor,p_consent,lower(p_email),p_amount,p_seller,p_app) returning id into result_id;
 return result_id;
end;$a$;

-- No browser authorization is changed by this candidate. This read predicate
-- is intended for the future canonical resolver. Refunds/disputes take effect
-- without mutating a manual grant or depending on a daily expiration job.
create function public.hl_addon_paid_access(p_property uuid,p_module text)
returns boolean language sql stable security invoker set search_path=public,pg_temp as $a$
 select exists(
 select 1 from public.hl_addon_orders o
 join public.hl_addon_sale_catalog c on c.module_code=o.module_code and c.operational
 join public.hl_addon_periods p on p.order_id=o.id and p.property_id=o.property_id and p.module_code=o.module_code
 join public.hotel_subscriptions s on s.property_id=o.property_id and s.plan_code='base'
 where o.property_id=p_property and o.module_code=p_module
 and o.state in ('authorized','paused','cancelled') and o.provider_subscription_id is not null
 and p.amount_cents=o.amount_cents and p.starts_at<=now() and p.ends_at>now()
 and (s.status='active' or (s.status='trialing' and s.trial_ends_at>now()) or (s.status='grace' and s.grace_ends_at>now()))
 and not exists(select 1 from public.platform_property_controls x where x.property_id=o.property_id and x.account_enabled=false)
 and not exists(select 1 from public.hotel_feature_entitlements e where e.property_id=o.property_id and e.feature_code=o.module_code)
 and (select coalesce(sum(q.amount_cents-q.refunded_cents) filter(where q.state='approved'),0) from public.hl_addon_payments q where q.period_id=p.id and q.order_id=o.id and q.property_id=o.property_id and q.module_code=o.module_code)=p.amount_cents
 and not exists(select 1 from public.hl_addon_payments q where q.period_id=p.id and (q.state in ('charged_back','in_mediation') or q.amount_cents<>p.amount_cents))
 );
$a$;

-- Trusted API adapter must verify exact provider subscription, invoice, payment,
-- collector, application and payer before calling. The transaction stores the
-- observation monotonically; the access predicate reads that committed state.
create function public.hl_addon_record_payment(p_order uuid,p_property uuid,p_module text,p_period uuid,p_charge text,p_id text,p_amount bigint,p_refunded bigint,p_state text,p_modified timestamptz)
returns text language plpgsql security invoker set search_path=public,pg_temp as $a$
declare o public.hl_addon_orders%rowtype; old public.hl_addon_payments%rowtype; wrote text;
begin
 select * into o from public.hl_addon_orders where id=p_order and property_id=p_property and module_code=p_module for update;
 if not found or o.provider_subscription_id is null or o.state not in ('authorized','paused','cancelled') or o.amount_cents is distinct from p_amount or p_modified is null then raise exception 'order_mismatch';end if;
 if not exists(select 1 from public.hl_addon_periods where id=p_period and order_id=p_order and property_id=p_property and module_code=p_module and amount_cents=p_amount) then raise exception 'period_mismatch';end if;
 if exists(select 1 from public.hl_platform_billing_payments where provider_payment_id=p_id) or exists(select 1 from public.hl_platform_link_payments where provider_payment_id=p_id) then raise exception 'payment_already_allocated';end if;
 if exists(select 1 from public.hl_addon_payments where provider_charge_id=p_charge and (period_id<>p_period or order_id<>p_order or property_id<>p_property or module_code<>p_module)) then raise exception 'charge_mismatch';end if;
 insert into public.hl_addon_payments(provider_payment_id,provider_charge_id,period_id,order_id,property_id,module_code,amount_cents,refunded_cents,state,modified_at)
 values(p_id,p_charge,p_period,p_order,p_property,p_module,p_amount,p_refunded,p_state,p_modified)
 on conflict(provider_payment_id) do update set refunded_cents=excluded.refunded_cents,state=excluded.state,modified_at=excluded.modified_at
 where hl_addon_payments.provider_charge_id=excluded.provider_charge_id and hl_addon_payments.period_id=excluded.period_id and hl_addon_payments.order_id=excluded.order_id and hl_addon_payments.property_id=excluded.property_id and hl_addon_payments.module_code=excluded.module_code and hl_addon_payments.amount_cents=excluded.amount_cents and hl_addon_payments.modified_at<excluded.modified_at
 returning provider_payment_id into wrote;
 if wrote is null then
  select * into old from public.hl_addon_payments where provider_payment_id=p_id;
  if old.provider_charge_id is distinct from p_charge or old.period_id is distinct from p_period or old.order_id is distinct from p_order or old.property_id is distinct from p_property or old.module_code is distinct from p_module or old.amount_cents is distinct from p_amount then raise exception 'payment_identity_mismatch';end if;
  if old.modified_at<p_modified or (old.modified_at=p_modified and (old.state<>p_state or old.refunded_cents<>p_refunded)) then raise exception 'payment_conflict';end if;
 end if;
 return case when public.hl_addon_paid_access(p_property,p_module) then 'active' else 'not_active' end;
end;$a$;
revoke all on function public.hl_addon_claim(uuid,text,uuid,text,bigint,text,text,text),public.hl_addon_paid_access(uuid,text),public.hl_addon_record_payment(uuid,uuid,text,uuid,text,text,bigint,bigint,text,timestamptz) from public,anon,authenticated;
grant execute on function public.hl_addon_claim(uuid,text,uuid,text,bigint,text,text,text),public.hl_addon_paid_access(uuid,text),public.hl_addon_record_payment(uuid,uuid,text,uuid,text,text,bigint,bigint,text,timestamptz) to service_role;
commit;
