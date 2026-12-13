-- Candidate: server-only job ledger. Do not install or activate before isolated integrated QA.
create table public.hl_guest_email_jobs (
 id uuid primary key default gen_random_uuid(),
 property_id uuid not null references public.properties(id) on delete cascade,
 reservation_id bigint not null,
 kind text not null check(kind in ('confirmation','arrival','thanks')),
 state text not null default 'sending' check(state in ('sending','accepted','accepted_unmetered','rejected','uncertain','skipped')),
 provider_id uuid unique,
 claimed_at timestamptz not null default now(),
 finished_at timestamptz,
 unique(property_id,reservation_id,kind)
);
alter table public.hl_guest_email_jobs enable row level security;
revoke all on public.hl_guest_email_jobs from public,anon,authenticated;
grant select,insert,update on public.hl_guest_email_jobs to service_role;
create function public.hl_guest_email_claim(p_property_id uuid,p_reservation_id bigint,p_kind text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare job uuid;
begin
 insert into public.hl_guest_email_jobs(property_id,reservation_id,kind)
 select p_property_id,p_reservation_id,p_kind
 where exists(select 1 from public.reservas where id=p_reservation_id and property_id=p_property_id)
 on conflict(property_id,reservation_id,kind) do nothing returning id into job;
 return job;
end $$;
create function public.hl_guest_email_finish(p_property_id uuid,p_job_id uuid,p_state text,p_provider_id uuid default null)
returns boolean language plpgsql security invoker set search_path='' as $$
declare metered boolean; final_state text:=p_state;
begin
 if p_state not in ('accepted','rejected','uncertain','skipped') then raise exception 'invalid outcome';end if;
 if (p_state='accepted')<>(p_provider_id is not null) then raise exception 'invalid provider id';end if;
 perform 1 from public.hl_guest_email_jobs where id=p_job_id and property_id=p_property_id and state='sending' for update;
 if not found then return false;end if;
 if p_state='accepted' then
  metered:=public.hl_guest_email_record(p_property_id,p_provider_id);
  if not metered then final_state:='accepted_unmetered';end if;
 end if;
 update public.hl_guest_email_jobs set state=final_state,provider_id=p_provider_id,finished_at=now() where id=p_job_id and property_id=p_property_id;
 return true;
end $$;
revoke all on function public.hl_guest_email_claim(uuid,bigint,text),public.hl_guest_email_finish(uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.hl_guest_email_claim(uuid,bigint,text),public.hl_guest_email_finish(uuid,uuid,text,uuid) to service_role;
