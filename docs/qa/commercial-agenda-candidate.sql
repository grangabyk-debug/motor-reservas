-- Candidate only; not a migration. Requires isolated staging baseline and review.
-- A single shared schedule; a cancelled booking releases the slot only after Google cancellation is verified.
begin;
create table public.hl_commercial_appointments (
 request_id uuid primary key references public.hl_commercial_requests(id) on delete restrict,
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 meeting_type text not null check(meeting_type in ('pms','diagnostico','asesoria','gerenciamiento','ambos')),
 state text not null default 'held' check(state in ('held','preparing','meet_pending','ready','inviting','confirmed','cancelling','cancelled','needs_review')),
 verified_email text not null check(length(verified_email) between 3 and 254),
 verified_by uuid not null references auth.users(id),
 verified_at timestamptz not null default now(),
 google_event_id text not null unique,
 google_calendar_id text not null,
 operation_kind text check(operation_kind in ('prepare','invite','cancel')),
 operation_until timestamptz,
 last_actor uuid references auth.users(id),
 meet_url text check(meet_url is null or meet_url ~ '^https://meet\\.google\\.com/[a-z0-9-]+$'),
 operation_version bigint not null default 0,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(ends_at=starts_at+case meeting_type when 'pms' then interval '30 min' when 'asesoria' then interval '45 min' else interval '60 min' end),
 check((starts_at at time zone 'America/Argentina/Buenos_Aires')::time in ('09:00','11:00','13:00','15:00','17:00')),
 check(extract(isodow from starts_at at time zone 'America/Argentina/Buenos_Aires') between 1 and 5)
);
create unique index hl_commercial_appointment_slot on public.hl_commercial_appointments(starts_at) where state<>'cancelled';
alter table public.hl_commercial_appointments enable row level security;
revoke all on public.hl_commercial_appointments from public,anon,authenticated;
grant select,insert,update on public.hl_commercial_appointments to service_role;
-- No public writes. Admin service must authenticate via getUser + hl_is_platform_admin before claiming,
-- verify contact ownership or obtain explicit human confirmation, check holiday rules and re-read FreeBusy.
-- Claim via INSERT; unique slot is atomic across PMS/Impulso. Never release uncertain upstream events.
-- Updates must compare operation_version/state, hold claim while reconciling, never send blindly twice.
create table public.hl_commercial_availability_limits (
 bucket timestamptz not null,
 fingerprint text not null check(length(fingerprint)=64),
 hits integer not null check(hits>0),
 primary key(bucket,fingerprint)
);
alter table public.hl_commercial_availability_limits enable row level security;
revoke all on public.hl_commercial_availability_limits from public,anon,authenticated;
grant select,insert,update,delete on public.hl_commercial_availability_limits to service_role;
create function public.hl_commercial_availability_claim(p_fingerprint text) returns boolean language plpgsql security invoker set search_path='' as $$
declare b timestamptz:=date_trunc('minute',now()); n int;
begin
 if p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{64}$' then return false; end if;
 insert into public.hl_commercial_availability_limits(bucket,fingerprint,hits) values(b,p_fingerprint,1)
 on conflict(bucket,fingerprint) do update set hits=public.hl_commercial_availability_limits.hits+1 where public.hl_commercial_availability_limits.hits<30 returning hits into n;
 if n is null then return false; end if;
 insert into public.hl_commercial_availability_limits(bucket,fingerprint,hits) values(b,repeat('g',64),1)
 on conflict(bucket,fingerprint) do update set hits=public.hl_commercial_availability_limits.hits+1 where public.hl_commercial_availability_limits.hits<300 returning hits into n;
 return n is not null;
end $$;
revoke all on function public.hl_commercial_availability_claim(text) from public,anon,authenticated;
grant execute on function public.hl_commercial_availability_claim(text) to service_role;
-- Schedule bounded cleanup of expired buckets before deploying. Public route must fail closed on RPC failure.
commit;
