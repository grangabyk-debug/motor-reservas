create table public.hl_commercial_requests (
 id uuid primary key default gen_random_uuid(),
 owner_name text not null check(char_length(owner_name) between 1 and 120),
 email text not null check(char_length(email) between 3 and 254 and email=lower(email)),
 phone text not null check(char_length(phone) between 6 and 40),
 property_name text not null check(char_length(property_name) between 1 and 150),
 city text not null check(char_length(city) between 1 and 120),
 rooms integer not null check(rooms between 1 and 1000),
 interest text not null check(interest in ('pms','gestion','ambos')),
 notes text not null default '' check(char_length(notes)<=1000),
 consent boolean not null check(consent),
 abuse_key text not null check(char_length(abuse_key)=64),
 status text not null default 'new' check(status in ('new','contacted','converted','closed')),
 created_at timestamptz not null default now()
);
alter table public.hl_commercial_requests enable row level security;
revoke all on public.hl_commercial_requests from public, anon, authenticated;
grant select (id,owner_name,email,phone,property_name,city,rooms,interest,notes,status,created_at),update(status) on public.hl_commercial_requests to authenticated;
grant insert,select on public.hl_commercial_requests to service_role;
create policy hl_requests_admin_read on public.hl_commercial_requests for select to authenticated using ((select public.hl_is_platform_admin()));
create policy hl_requests_admin_status on public.hl_commercial_requests for update to authenticated using ((select public.hl_is_platform_admin())) with check ((select public.hl_is_platform_admin()));
create index hl_requests_created_idx on public.hl_commercial_requests(created_at desc);
create index hl_requests_email_idx on public.hl_commercial_requests(email,created_at desc);
create index hl_requests_abuse_idx on public.hl_commercial_requests(abuse_key,created_at desc);
create function public.hl_limit_commercial_request() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.abuse_key,0));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.email,1));
 if exists(select 1 from public.hl_commercial_requests where email=new.email and lower(property_name)=lower(new.property_name) and interest=new.interest and created_at>now()-interval '24 hours') then
   raise exception using errcode='23505',message='duplicate recent request';
 end if;
 if (select count(*) from public.hl_commercial_requests where abuse_key=new.abuse_key and created_at>now()-interval '24 hours')>=12 or (select count(*) from public.hl_commercial_requests where email=new.email and created_at>now()-interval '24 hours')>=4 then
   raise exception using errcode='P0001',message='request rate limit';
 end if;
 return new;
end $$;
revoke all on function public.hl_limit_commercial_request() from public,anon,authenticated;
grant execute on function public.hl_limit_commercial_request() to service_role;
create trigger hl_commercial_request_limit before insert on public.hl_commercial_requests for each row execute function public.hl_limit_commercial_request();
