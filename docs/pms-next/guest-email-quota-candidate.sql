-- Candidate only. Requires versioned migration and reconciliation QA before billing.
create table public.hl_guest_email_usage (
 provider_id uuid primary key,
 property_id uuid not null references public.properties(id) on delete restrict,
 accepted_at timestamptz not null default now()
);
create index hl_guest_email_usage_property_time on public.hl_guest_email_usage(property_id,accepted_at);
alter table public.hl_guest_email_usage enable row level security;
revoke all on public.hl_guest_email_usage from public,anon,authenticated;
grant select,insert on public.hl_guest_email_usage to service_role;
create function public.hl_guest_email_record(p_property_id uuid,p_provider_id uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 insert into public.hl_guest_email_usage(property_id,provider_id) values(p_property_id,p_provider_id)
 on conflict(provider_id) do nothing;
 return exists(select 1 from public.hl_guest_email_usage where provider_id=p_provider_id and property_id=p_property_id);
end $$;
create function public.hl_guest_email_quota(p_property_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_month date:=date_trunc('month',now() at time zone 'America/Argentina/Buenos_Aires')::date; v_used bigint;
begin
 select count(*) into v_used from public.hl_guest_email_usage where property_id=p_property_id
 and accepted_at>=v_month::timestamp at time zone 'America/Argentina/Buenos_Aires'
 and accepted_at<(v_month+interval '1 month') at time zone 'America/Argentina/Buenos_Aires';
 return jsonb_build_object('used',v_used,'limit',1000,'month_start',v_month,'reset_on',(v_month+interval '1 month')::date);
end $$;
revoke all on function public.hl_guest_email_record(uuid,uuid) from public,anon,authenticated;
revoke all on function public.hl_guest_email_quota(uuid) from public,anon,authenticated;
grant execute on function public.hl_guest_email_record(uuid,uuid),public.hl_guest_email_quota(uuid) to service_role;
