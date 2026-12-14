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
 payer_email text not null check(char_length(payer_email) between 3 and 254),
 consent_version text not null check(char_length(consent_version) between 1 and 80),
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
-- The server must authenticate the actor, use their verified email, show the exact
-- terms and require explicit consent before invoking this service-role-only function.
create function public.hl_platform_billing_claim(
 p_property uuid,p_actor uuid,p_email text,p_amount_cents bigint,p_trial_ends_at timestamptz,
 p_seller text,p_app text,p_consent_version text
) returns uuid language plpgsql security invoker set search_path=public,pg_temp as $billing$
declare s public.hotel_subscriptions%rowtype; result_id uuid;
begin
 if p_actor is null or p_email is null or char_length(p_email)>254
    or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or lower(p_email) like '%@testuser.com'
    or p_consent_version is distinct from 'starter-monthly-v1'
 then raise exception 'invalid_consent'; end if;
 -- Ownership, not editable JWT metadata. Restrict to owners for first release.
 if not exists(select 1 from public.properties p where p.id=p_property and p.owner_id=p_actor)
    and not exists(select 1 from public.property_members m where m.property_id=p_property and m.user_id=p_actor and m.role='owner')
 then raise exception 'forbidden'; end if;
 if exists(select 1 from public.platform_property_controls c where c.property_id=p_property and c.account_enabled=false) then raise exception 'account_disabled'; end if;
 select * into s from public.hotel_subscriptions where property_id=p_property for update;
 if not found or s.plan_code is distinct from 'base' or s.billing_cycle is distinct from 'monthly'
    or s.price_currency is distinct from 'ARS' or s.price_amount is null or s.price_amount<=0
    or s.price_amount*100 is distinct from p_amount_cents::numeric
    or s.trial_ends_at is distinct from p_trial_ends_at
    or s.status not in ('trialing','active','grace','past_due')
    or s.external_subscription_ref is not null
 then raise exception 'contract_changed_or_linked'; end if;
 if exists(select 1 from public.hl_platform_billing_orders where subscription_id=s.id
   and state in ('claimed','uncertain','pending','authorized','paused'))
 then raise exception 'existing_order_review'; end if;
 insert into public.hl_platform_billing_orders(property_id,subscription_id,consent_actor,payer_email,consent_version,amount_cents,currency,cycle,trial_ends_at,seller_id,application_id)
 values(p_property,s.id,p_actor,lower(p_email),p_consent_version,p_amount_cents,'ARS','monthly',s.trial_ends_at,p_seller,p_app)
 returning id into result_id;
 return result_id;
end;
$billing$;
revoke all on function public.hl_platform_billing_claim(uuid,uuid,text,bigint,timestamptz,text,text,text) from public,anon,authenticated;
grant execute on function public.hl_platform_billing_claim(uuid,uuid,text,bigint,timestamptz,text,text,text) to service_role;

-- Called only with normalized, verified provider observations. Never replace a
-- newer payment state with a stale webhook; do not change the immutable linkage.
create function public.hl_platform_billing_record_payment(
 p_payment_id text,p_charge_id text,p_period uuid,p_order uuid,p_property uuid,
 p_amount bigint,p_refunded bigint,p_state text,p_modified timestamptz
) returns text language plpgsql security invoker set search_path=public,pg_temp as $billing$
declare existing public.hl_platform_billing_payments%rowtype; wrote_id text;
begin
 if p_modified is null or not exists(
   select 1 from public.hl_platform_billing_periods x where x.id=p_period and x.order_id=p_order
    and x.property_id=p_property and x.amount_cents=p_amount and x.currency='ARS'
 ) then raise exception 'period_mismatch'; end if;
 insert into public.hl_platform_billing_payments(provider_payment_id,provider_charge_id,period_id,order_id,property_id,amount_cents,refunded_cents,currency,state,provider_modified_at)
 values(p_payment_id,p_charge_id,p_period,p_order,p_property,p_amount,p_refunded,'ARS',p_state,p_modified)
 on conflict(provider_payment_id) do update set state=excluded.state,
   refunded_cents=excluded.refunded_cents,provider_modified_at=excluded.provider_modified_at,observed_at=now()
 where hl_platform_billing_payments.provider_charge_id=excluded.provider_charge_id
   and hl_platform_billing_payments.period_id=excluded.period_id
   and hl_platform_billing_payments.order_id=excluded.order_id
   and hl_platform_billing_payments.property_id=excluded.property_id
   and hl_platform_billing_payments.amount_cents=excluded.amount_cents
   and hl_platform_billing_payments.currency=excluded.currency
   and hl_platform_billing_payments.provider_modified_at<excluded.provider_modified_at
 returning provider_payment_id into wrote_id;
 if wrote_id is not null then return 'recorded'; end if;
 select * into existing from public.hl_platform_billing_payments where provider_payment_id=p_payment_id;
 if existing.provider_charge_id is distinct from p_charge_id or existing.period_id is distinct from p_period
    or existing.order_id is distinct from p_order or existing.property_id is distinct from p_property
    or existing.amount_cents is distinct from p_amount
 then raise exception 'payment_identity_mismatch'; end if;
 if existing.provider_modified_at>p_modified then return 'stale'; end if;
 if existing.provider_modified_at=p_modified and existing.state=p_state and existing.refunded_cents=p_refunded
 then return 'duplicate'; end if;
 raise exception 'payment_conflict';
end;
$billing$;
revoke all on function public.hl_platform_billing_record_payment(text,text,uuid,uuid,uuid,bigint,bigint,text,timestamptz) from public,anon,authenticated;
grant execute on function public.hl_platform_billing_record_payment(text,text,uuid,uuid,uuid,bigint,bigint,text,timestamptz) to service_role;
-- Processing leases: a crashed worker cannot block an event forever.
alter table public.hl_platform_billing_events add column lease_id uuid, add column lease_until timestamptz, add column next_attempt_at timestamptz not null default now();
create index hl_platform_billing_event_queue on public.hl_platform_billing_events(next_attempt_at,received_at) where state in ('received','retry','processing');
create function public.hl_platform_billing_claim_events(p_limit integer default 5)
returns setof public.hl_platform_billing_events language sql security invoker set search_path=public,pg_temp as $billing$
 with selected as (
  select event_key from public.hl_platform_billing_events
  where attempts<12 and next_attempt_at<=now() and
  (state in ('received','retry') or (state='processing' and lease_until<=now()))
  order by received_at,event_key limit least(greatest(coalesce(p_limit,1),1),10) for update skip locked
 )
 update public.hl_platform_billing_events e set state='processing',lease_id=gen_random_uuid(),lease_until=now()+interval '3 minutes',attempts=e.attempts+1
 from selected s where e.event_key=s.event_key returning e.*;
$billing$;
create function public.hl_platform_billing_finish_event(p_key text,p_lease uuid,p_state text)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $billing$
begin
 if p_state is null or p_state not in ('processed','ignored','review','retry') then raise exception 'invalid_state';end if;
 update public.hl_platform_billing_events set
 state=case when p_state='retry' and attempts>=12 then 'review' else p_state end,
 next_attempt_at=now()+least(interval '6 hours',interval '1 minute'*power(2,least(attempts,8))),
 processed_at=case when p_state='retry' and attempts<12 then null else now() end,
 lease_id=null,lease_until=null
 where event_key=p_key and lease_id=p_lease and state='processing' and lease_until>now();
 return found;
end;
$billing$;
-- Subscription observations do not activate the hotel; compare provider versions.
create function public.hl_platform_billing_record_subscription(p_order uuid,p_property uuid,p_provider text,p_state text,p_modified timestamptz)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $billing$
declare o public.hl_platform_billing_orders%rowtype;
begin
 if p_modified is null or p_state is null or p_state not in ('pending','authorized','paused','cancelled') then raise exception 'invalid_observation';end if;
 select * into o from public.hl_platform_billing_orders where id=p_order and property_id=p_property and provider_subscription_id=p_provider for update;
 if not found then raise exception 'order_mismatch';end if;
 if o.provider_modified_at>p_modified then return true;end if;
 if o.provider_modified_at=p_modified and o.state<>p_state then raise exception 'subscription_conflict';end if;
 if o.state='cancelled' and p_state<>'cancelled' then raise exception 'cancelled_is_final';end if;
 update public.hl_platform_billing_orders set state=p_state,provider_modified_at=p_modified,updated_at=now() where id=o.id;
 return true;
end;
$billing$;
-- Atomic invoice/payment linkage; all IDs and monetary fields are already verified by API adapter.
create function public.hl_platform_billing_record_charge(p_charge text,p_period uuid,p_order uuid,p_property uuid,p_due timestamptz,p_payment text,p_amount bigint,p_refunded bigint,p_state text,p_modified timestamptz)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $billing$
declare c public.hl_platform_billing_charges%rowtype;
begin
 if not exists(select 1 from public.hl_platform_billing_periods x where x.id=p_period and x.order_id=p_order and x.property_id=p_property and x.due_at=p_due) then raise exception 'period_mismatch';end if;
 insert into public.hl_platform_billing_charges(provider_charge_id,period_id,order_id,property_id,provider_due_at)
 values(p_charge,p_period,p_order,p_property,p_due) on conflict(provider_charge_id) do nothing;
 select * into c from public.hl_platform_billing_charges where provider_charge_id=p_charge;
 if c.period_id is distinct from p_period or c.order_id is distinct from p_order or c.property_id is distinct from p_property or c.provider_due_at is distinct from p_due then raise exception 'charge_identity_mismatch';end if;
 if p_payment is not null then
  perform public.hl_platform_billing_record_payment(p_payment,p_charge,p_period,p_order,p_property,p_amount,p_refunded,p_state,p_modified);
 end if;
 return true;
end;
$billing$;
revoke all on function public.hl_platform_billing_claim_events(integer),public.hl_platform_billing_finish_event(text,uuid,text),public.hl_platform_billing_record_subscription(uuid,uuid,text,text,timestamptz),public.hl_platform_billing_record_charge(text,uuid,uuid,uuid,timestamptz,text,bigint,bigint,text,timestamptz) from public,anon,authenticated;
grant execute on function public.hl_platform_billing_claim_events(integer),public.hl_platform_billing_finish_event(text,uuid,text),public.hl_platform_billing_record_subscription(uuid,uuid,text,text,timestamptz),public.hl_platform_billing_record_charge(text,uuid,uuid,uuid,timestamptz,text,bigint,bigint,text,timestamptz) to service_role;

-- Calendar from a verified provider next debit. Do not invent periods from payment arrival.
-- Straight monthly schedule only; dates that shift or skip a period require review.
create unique index hl_platform_billing_period_due_unique on public.hl_platform_billing_periods(order_id,due_at);
create function public.hl_platform_billing_schedule_period(p_order uuid,p_property uuid,p_due timestamptz)
returns text language plpgsql security invoker set search_path=public,pg_temp as $billing$
declare o public.hl_platform_billing_orders%rowtype; last_period public.hl_platform_billing_periods%rowtype; ending timestamptz; anchor timestamptz; month_start timestamp; anchor_day integer; last_day integer;
begin
 if p_due is null or not isfinite(p_due) then return 'review';end if;
 select * into o from public.hl_platform_billing_orders where id=p_order and property_id=p_property for update;
 if not found or o.state<>'authorized' then return 'review';end if;
 if exists(select 1 from public.hl_platform_billing_periods x where x.order_id=o.id and x.due_at=p_due) then return 'existing';end if;
 select * into last_period from public.hl_platform_billing_periods where order_id=o.id order by starts_at desc limit 1;
 if found then
  if p_due<>last_period.ends_at then return 'review';end if;
  select starts_at into anchor from public.hl_platform_billing_periods where order_id=o.id order by starts_at limit 1;
 else
  if p_due<o.consent_at or (o.trial_ends_at is not null and p_due<o.trial_ends_at) or p_due>greatest(o.consent_at,coalesce(o.trial_ends_at,o.consent_at))+interval '7 days' then return 'review';end if;
  anchor:=p_due;
 end if;
 -- Preserve the first debit day across shorter months, in Argentina's local timezone.
 anchor_day:=extract(day from anchor at time zone 'America/Argentina/Buenos_Aires');
 month_start:=date_trunc('month',p_due at time zone 'America/Argentina/Buenos_Aires')+interval '1 month';
 last_day:=extract(day from month_start+interval '1 month - 1 day');
 ending:=(month_start+make_interval(days=>least(anchor_day,last_day)-1)+((anchor at time zone 'America/Argentina/Buenos_Aires')::time-time '00:00')) at time zone 'America/Argentina/Buenos_Aires';
 if ending<=p_due then return 'review';end if;
 insert into public.hl_platform_billing_periods(order_id,property_id,starts_at,ends_at,due_at,amount_cents,currency) values(o.id,o.property_id,p_due,ending,p_due,o.amount_cents,o.currency);
 return 'scheduled';
end;
$billing$;
revoke all on function public.hl_platform_billing_schedule_period(uuid,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.hl_platform_billing_schedule_period(uuid,uuid,timestamptz) to service_role;

commit;
