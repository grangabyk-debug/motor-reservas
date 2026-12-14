-- CANDIDATO: no ejecutar en producción sin revisión y validación aislada.
-- SaaS billing only. Never use hotel reservation payments.
begin;
-- Existing subscription has unique property_id; bind both identifiers with a composite FK.
alter table public.hotel_subscriptions add constraint hl_billing_subscription_property_unique unique(id,property_id);
create table public.hl_platform_billing_orders (
 id uuid primary key default gen_random_uuid(),
 property_id uuid not null,
 subscription_id uuid not null,
 consent_actor uuid not null,
 consent_at timestamptz not null default now(),
 amount_cents bigint not null check(amount_cents between 1 and 9007199254740991),
 currency text not null check(currency='ARS'),
 cycle text not null check(cycle='monthly'),
 trial_ends_at timestamptz,
 seller_id text not null check(seller_id ~ '^[0-9]{1,16}$'),
 application_id text not null check(application_id ~ '^[0-9]{1,16}$'),
 provider_subscription_id text unique check(provider_subscription_id ~ '^[A-Za-z0-9_-]{1,128}$'),
 payer_id text check(payer_id ~ '^[0-9]{1,16}$'),
 state text not null default 'claimed' check(state in ('claimed','uncertain','pending','authorized','paused','cancelled','closed')),
 provider_modified_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key(subscription_id,property_id) references public.hotel_subscriptions(id,property_id) on delete restrict,
 unique(id,property_id),
 check(state in ('claimed','uncertain','closed') or provider_subscription_id is not null)
);
-- Never create a second order after an ambiguous response, or after authorization.
create unique index hl_platform_billing_one_open_order on public.hl_platform_billing_orders(subscription_id)
 where state in ('claimed','uncertain','pending','authorized','paused');
create table public.hl_platform_billing_periods (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null,
 property_id uuid not null,
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 due_at timestamptz not null,
 amount_cents bigint not null check(amount_cents between 1 and 9007199254740991),
 currency text not null check(currency='ARS'),
 created_at timestamptz not null default now(),
 foreign key(order_id,property_id) references public.hl_platform_billing_orders(id,property_id) on delete restrict,
 unique(order_id,starts_at),
 unique(id,order_id,property_id),
 check(ends_at>starts_at)
);
-- The provider's recurring charge and each payment attempt are distinct.
create table public.hl_platform_billing_charges (
 provider_charge_id text primary key check(provider_charge_id ~ '^[0-9]{1,20}$'),
 period_id uuid not null,
 order_id uuid not null,
 property_id uuid not null,
 provider_due_at timestamptz not null,
 created_at timestamptz not null default now(),
 foreign key(period_id,order_id,property_id) references public.hl_platform_billing_periods(id,order_id,property_id) on delete restrict,
 unique(provider_charge_id,period_id,order_id,property_id)
);
create table public.hl_platform_billing_payments (
 provider_payment_id text primary key check(provider_payment_id ~ '^[0-9]{1,20}$'),
 provider_charge_id text not null,
 period_id uuid not null,
 order_id uuid not null,
 property_id uuid not null,
 amount_cents bigint not null check(amount_cents between 0 and 9007199254740991),
 refunded_cents bigint not null default 0 check(refunded_cents>=0 and refunded_cents<=amount_cents),
 currency text not null check(currency='ARS'),
 state text not null check(state in ('approved','pending','rejected','cancelled','refunded','charged_back','in_process','in_mediation','authorized')),
 provider_modified_at timestamptz not null,
 observed_at timestamptz not null default now(),
 foreign key(provider_charge_id,period_id,order_id,property_id) references public.hl_platform_billing_charges(provider_charge_id,period_id,order_id,property_id) on delete restrict
);
create index hl_platform_billing_payment_period on public.hl_platform_billing_payments(period_id);
-- Signed event inbox: no raw payloads, tokens or card data. Deduplicate per request, not just resource ID.
create table public.hl_platform_billing_events (
 event_key text primary key check(event_key ~ '^[a-f0-9]{64}$'),
 topic text not null check(topic in ('subscription_preapproval','subscription_authorized_payment','payment')),
 resource_id text not null check(resource_id ~ '^[A-Za-z0-9_-]{1,128}$'),
 state text not null default 'received' check(state in ('received','processing','processed','ignored','review','retry')),
 received_at timestamptz not null default now(),
 processed_at timestamptz,
 attempts integer not null default 0 check(attempts>=0)
);
alter table public.hl_platform_billing_orders enable row level security;
alter table public.hl_platform_billing_periods enable row level security;
alter table public.hl_platform_billing_charges enable row level security;
alter table public.hl_platform_billing_payments enable row level security;
alter table public.hl_platform_billing_events enable row level security;
revoke all on public.hl_platform_billing_orders,public.hl_platform_billing_periods,public.hl_platform_billing_charges,public.hl_platform_billing_payments,public.hl_platform_billing_events from public,anon,authenticated,service_role;
grant select,insert,update on public.hl_platform_billing_orders,public.hl_platform_billing_events to service_role;
grant select,insert on public.hl_platform_billing_periods,public.hl_platform_billing_charges to service_role;
grant select,insert,update on public.hl_platform_billing_payments to service_role;
-- No policies for browser roles. All access must pass a server-side property/admin guard.
-- No status updates or grants to hotel_subscriptions are made here.
commit;
