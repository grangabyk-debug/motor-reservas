-- Incremental migration; first validate with disposable PostgreSQL.
begin;
create table public.hl_platform_payment_links (
 id uuid primary key default gen_random_uuid(),
 actor_id uuid not null,
 client_name text not null check(char_length(client_name) between 1 and 160),
 concept text not null check(char_length(concept) between 1 and 200),
 amount_cents bigint not null check(amount_cents between 1 and 100000000000),
 currency text not null default 'ARS' check(currency='ARS'),
 proposal jsonb not null,
 seller_id text not null,
 application_id text not null,
 state text not null default 'claimed' check(state in ('claimed','uncertain','ready')),
 provider_preference_id text unique,
 checkout_url text,
 expires_at timestamptz not null,
 created_at timestamptz not null default now(),
 check(state<>'ready' or (provider_preference_id is not null and checkout_url is not null))
);
create table public.hl_platform_link_payments (
 provider_payment_id text primary key,
 link_id uuid not null references public.hl_platform_payment_links(id) on delete restrict,
 amount_cents bigint not null check(amount_cents>0),
 refunded_cents bigint not null check(refunded_cents>=0 and refunded_cents<=amount_cents),
 state text not null check(state in ('approved','pending','rejected','cancelled','refunded','charged_back','in_process','in_mediation','authorized')),
 modified_at timestamptz not null
);
alter table public.hl_platform_payment_links enable row level security;
alter table public.hl_platform_link_payments enable row level security;
revoke all on public.hl_platform_payment_links,public.hl_platform_link_payments from public,anon,authenticated,service_role;
grant select,insert,update on public.hl_platform_payment_links,public.hl_platform_link_payments to service_role;
-- Idempotent payment observation. A link payment never activates a monthly contract.
create function public.hl_platform_record_link_payment(p_link uuid,p_id text,p_amount bigint,p_refunded bigint,p_state text,p_modified timestamptz)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $b$
declare l public.hl_platform_payment_links%rowtype; old public.hl_platform_link_payments%rowtype;
begin
 select * into l from public.hl_platform_payment_links where id=p_link for update;
 if not found or l.state<>'ready' or l.amount_cents is distinct from p_amount then raise exception 'link_mismatch';end if;
 select * into old from public.hl_platform_link_payments where provider_payment_id=p_id;
 if found then
  if old.link_id<>p_link or old.amount_cents<>p_amount then raise exception 'payment_identity_mismatch';end if;
  if old.modified_at>p_modified then return true;end if;
  if old.modified_at=p_modified then
   if old.state<>p_state or old.refunded_cents<>p_refunded then raise exception 'payment_conflict';end if;
   return true;
  end if;
 end if;
 insert into public.hl_platform_link_payments values(p_id,p_link,p_amount,p_refunded,p_state,p_modified)
 on conflict(provider_payment_id) do update set state=excluded.state,refunded_cents=excluded.refunded_cents,modified_at=excluded.modified_at
 where hl_platform_link_payments.link_id=excluded.link_id and hl_platform_link_payments.modified_at<excluded.modified_at;
 return found;
end;
$b$;
revoke all on function public.hl_platform_record_link_payment(uuid,text,bigint,bigint,text,timestamptz) from public,anon,authenticated;
grant execute on function public.hl_platform_record_link_payment(uuid,text,bigint,bigint,text,timestamptz) to service_role;
-- Apply only to a verified paid or unpaid period of an explicitly linked commercial order.
-- Preserve legacy contracts and administrative overrides; do not suspend on missing evidence.
create function public.hl_platform_billing_apply_access(p_order uuid,p_property uuid)
returns text language plpgsql security invoker set search_path=public,pg_temp as $b$
declare o public.hl_platform_billing_orders%rowtype; s public.hotel_subscriptions%rowtype; p public.hl_platform_billing_periods%rowtype; received numeric; disputed boolean; next_status text; grace_end timestamptz;
begin
 select * into o from public.hl_platform_billing_orders where id=p_order and property_id=p_property for update;
 if not found or o.state not in ('authorized','paused','cancelled') or o.provider_subscription_id is null then return 'review';end if;
 select * into s from public.hotel_subscriptions where id=o.subscription_id and property_id=o.property_id for update;
 if not found or s.plan_code<>'base' or s.price_currency<>'ARS' or s.billing_cycle is distinct from 'monthly' or s.price_amount*100 is distinct from o.amount_cents::numeric or s.status in ('inactive','canceled') or (s.external_subscription_ref is not null and s.external_subscription_ref<>o.provider_subscription_id) then return 'review';end if;
 if exists(select 1 from public.platform_property_controls c where c.property_id=o.property_id and c.account_enabled=false) then return 'review';end if;
 if s.trial_ends_at>now() then return 'trialing';end if;
 select * into p from public.hl_platform_billing_periods where order_id=o.id and property_id=o.property_id and starts_at<=now() and ends_at>now() order by starts_at desc limit 1;
 if not found then return 'review';end if;
 select coalesce(sum(amount_cents-refunded_cents) filter(where state='approved'),0),coalesce(bool_or(state in ('charged_back','in_mediation')),false) into received,disputed from public.hl_platform_billing_payments where period_id=p.id and order_id=o.id and property_id=o.property_id;
 if disputed or received>p.amount_cents then return 'review';end if;
 if received=p.amount_cents then next_status:='active';
 elsif not exists(select 1 from public.hl_platform_billing_payments where period_id=p.id and order_id=o.id and state in ('rejected','cancelled','refunded')) then return 'review';
 elsif exists(select 1 from public.hl_platform_billing_payments where period_id=p.id and order_id=o.id and state in ('pending','in_process','authorized')) then return 'review';
 elsif now()<p.due_at then return 'review';
 elsif now()<p.due_at+interval '7 days' then next_status:='grace';grace_end:=p.due_at+interval '7 days';
 else next_status:='past_due';end if;
 update public.hotel_subscriptions set status=next_status,renews_at=p.ends_at,grace_ends_at=grace_end,external_subscription_ref=o.provider_subscription_id,updated_at=now() where id=s.id and property_id=s.property_id;
 return next_status;
end;
$b$;
revoke all on function public.hl_platform_billing_apply_access(uuid,uuid) from public,anon,authenticated;
grant execute on function public.hl_platform_billing_apply_access(uuid,uuid) to service_role;
commit;
