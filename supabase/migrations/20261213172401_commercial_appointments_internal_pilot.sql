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
