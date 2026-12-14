-- Candidate for isolated provider sandbox only. Not a migration; do not apply to production.
-- No property_id or foreign key to commercial subscriptions: this test ledger cannot activate a hotel.
create table public.hl_billing_test_attempts (
 id uuid primary key default gen_random_uuid(),
 actor_id uuid not null,
 seller_id bigint not null check(seller_id>0),
 buyer_id bigint not null check(buyer_id>0 and buyer_id<>seller_id),
 amount_cents bigint not null check(amount_cents between 1 and 100000000),
 currency text not null default 'ARS' check(currency='ARS'),
 frequency_months integer not null default 1 check(frequency_months=1),
 consent_at timestamptz not null default now(),
 provider_id text unique check(provider_id ~ '^[A-Za-z0-9_-]{1,128}$'),
 state text not null default 'claimed' check(state in ('claimed','pending','uncertain','rejected','cancelled')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(state<>'pending' or provider_id is not null)
);
create unique index hl_billing_test_one_open on public.hl_billing_test_attempts(seller_id,buyer_id)
 where state in ('claimed','pending','uncertain');
alter table public.hl_billing_test_attempts enable row level security;
revoke all on public.hl_billing_test_attempts from public,anon,authenticated;
grant select,insert,update on public.hl_billing_test_attempts to service_role;
create function public.hl_billing_test_claim(p_actor uuid,p_seller bigint,p_buyer bigint,p_amount_cents bigint,p_consent boolean)
returns uuid language plpgsql security invoker set search_path='' as $$
declare result uuid;
begin
 if p_consent is distinct from true then raise exception 'Explicit test consent required';end if;
 insert into public.hl_billing_test_attempts(actor_id,seller_id,buyer_id,amount_cents)
 values(p_actor,p_seller,p_buyer,p_amount_cents) on conflict do nothing returning id into result;
 return result;
end $$;
create function public.hl_billing_test_finish(p_id uuid,p_state text,p_provider_id text default null)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_state not in ('pending','uncertain','rejected') or (p_state='pending')<>(p_provider_id is not null) then raise exception 'Invalid test result';end if;
 update public.hl_billing_test_attempts set state=p_state,provider_id=p_provider_id,updated_at=now() where id=p_id and state='claimed';
 return found;
end $$;
revoke all on function public.hl_billing_test_claim(uuid,bigint,bigint,bigint,boolean),public.hl_billing_test_finish(uuid,text,text) from public,anon,authenticated;
grant execute on function public.hl_billing_test_claim(uuid,bigint,bigint,bigint,boolean),public.hl_billing_test_finish(uuid,text,text) to service_role;
