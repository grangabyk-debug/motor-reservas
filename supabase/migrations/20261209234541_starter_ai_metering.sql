create table public.hl_starter_ai_usage (property_id uuid not null references public.properties(id) on delete cascade, month date not null, calls integer not null default 0 check(calls>=0), primary key(property_id,month));
alter table public.hl_starter_ai_usage enable row level security;
revoke all on public.hl_starter_ai_usage from public,anon,authenticated;
grant select,insert,update on public.hl_starter_ai_usage to service_role;
create table public.hl_starter_ai_daily (property_id uuid not null references public.properties(id) on delete cascade, day date not null, answer text not null, created_at timestamptz not null default now(), primary key(property_id,day));
alter table public.hl_starter_ai_daily enable row level security;
revoke all on public.hl_starter_ai_daily from public,anon,authenticated;
grant select,insert,update on public.hl_starter_ai_daily to service_role;
create function public.hl_starter_ai_claim(p_property_id uuid) returns integer language plpgsql security invoker set search_path='' as $$
declare m date:=date_trunc('month',now() at time zone 'America/Argentina/Buenos_Aires')::date; used integer; total bigint;
begin
perform pg_catalog.pg_advisory_xact_lock(82811723);
select coalesce(sum(calls),0) into total from public.hl_starter_ai_usage where month=m;
select calls into used from public.hl_starter_ai_usage where property_id=p_property_id and month=m;
if coalesce(used,0)>=300 or total>=3000 then return -1; end if;
insert into public.hl_starter_ai_usage(property_id,month,calls) values(p_property_id,m,1) on conflict(property_id,month) do update set calls=public.hl_starter_ai_usage.calls+1 returning calls into used;
return 300-used;
end $$;
revoke all on function public.hl_starter_ai_claim(uuid) from public,anon,authenticated;
grant execute on function public.hl_starter_ai_claim(uuid) to service_role;
