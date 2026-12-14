-- Disposable Postgres only. No production schema or records.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create table public.properties(id uuid primary key,owner_id uuid);
create table public.property_members(property_id uuid,user_id uuid,role text);
create table public.platform_property_controls(property_id uuid primary key,account_enabled boolean);
create table public.hotel_subscriptions(
 id uuid primary key,property_id uuid unique references public.properties(id),
 plan_code text,status text,billing_cycle text,price_amount numeric,price_currency text,
 trial_ends_at timestamptz,external_subscription_ref text
);
grant usage on schema public to service_role;
grant select on public.properties,public.property_members,public.platform_property_controls to service_role;
grant select,update on public.hotel_subscriptions to service_role;
insert into public.properties values
 ('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
 ('22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into public.hotel_subscriptions values
 ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','base','trialing','monthly',59900,'ARS','2027-01-10T03:00:00Z',null),
 ('44444444-4444-4444-8444-444444444444','22222222-2222-4222-8222-222222222222','base','trialing','monthly',39900,'ARS','2027-01-10T03:00:00Z',null);

alter table public.hotel_subscriptions add column renews_at timestamptz,add column grace_ends_at timestamptz,add column updated_at timestamptz default now();
