alter table public.hl_commercial_requests add column if not exists consultation_at timestamptz;
grant select(consultation_at) on public.hl_commercial_requests to authenticated;
create index if not exists hl_commercial_consultations_idx on public.hl_commercial_requests(consultation_at) where consultation_at is not null;
