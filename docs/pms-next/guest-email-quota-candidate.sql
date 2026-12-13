-- Reviewed SQL candidate, tested on staging with synthetic properties and rollback.
-- Promote to a versioned Supabase migration before deploying the dependent app.
create table public.hl_guest_email_monthly_usage (
 property_id uuid not null references public.properties(id) on delete cascade,
 month_start date not null,
 used integer not null default 0 check (used between 0 and 1000),
 primary key(property_id,month_start),
 check (extract(day from month_start)=1)
);
alter table public.hl_guest_email_monthly_usage enable row level security;
revoke all on public.hl_guest_email_monthly_usage from public,anon,authenticated;
grant select,insert,update on public.hl_guest_email_monthly_usage to service_role;
create function public.hl_guest_email_quota(p_property_id uuid,p_consume boolean default false)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_month date:=date_trunc('month',now() at time zone 'America/Argentina/Buenos_Aires')::date; v_used integer; v_allowed boolean:=true;
begin
 if p_consume then
 insert into public.hl_guest_email_monthly_usage as q(property_id,month_start,used) values(p_property_id,v_month,1)
 on conflict(property_id,month_start) do update set used=q.used+1 where q.used<1000 returning used into v_used;
 if not found then v_allowed:=false;v_used:=1000;end if;
 else
 select used into v_used from public.hl_guest_email_monthly_usage where property_id=p_property_id and month_start=v_month;
 end if;
 return jsonb_build_object('allowed',v_allowed,'used',coalesce(v_used,0),'limit',1000,'month_start',v_month,'reset_on',(v_month+interval '1 month')::date);
end $$;
revoke all on function public.hl_guest_email_quota(uuid,boolean) from public,anon,authenticated;
grant execute on function public.hl_guest_email_quota(uuid,boolean) to service_role;
