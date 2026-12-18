-- Coalesce bulk calendar edits per hub in the same transaction as the edit.
-- A fresh generation survives the completion of an older snapshot.
create table if not exists private.hl_channel_dirty (
 hub uuid primary key references public.hotel_channel_hubs(id) on delete cascade,
 generation uuid not null default gen_random_uuid(), changed_at timestamptz not null default now()
);
alter table private.hl_channel_dirty enable row level security;
revoke all on private.hl_channel_dirty from public,anon,authenticated,service_role;
alter table private.hl_channel_runs add column if not exists verified_at timestamptz;
alter table private.hl_channel_runs add column if not exists retry_at timestamptz;
alter table private.hl_channel_runs add column if not exists failures int not null default 0;

create or replace function private.hl_mark_channel_dirty()
returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 insert into private.hl_channel_dirty(hub)
 select distinct h.id from public.hotel_channel_hubs h join changed_rows r on h.property_id=r.property_id
 where h.provider='channex' and h.mode='staging' and h.status='staging' and h.external_property_id is not null
 order by h.id
 on conflict(hub) do update set generation=excluded.generation,changed_at=excluded.changed_at;
 return null;
end $$;
revoke all on function private.hl_mark_channel_dirty() from public,anon,authenticated,service_role;

do $$
declare t text; op text;
begin
 foreach t in array array['reservas','bloqueos','hotel_group_inventory_blocks','hotel_rate_calendar',
    'hotel_distribution_calendar','hotel_room_types','habitaciones','hotel_channel_hub_mappings','property_settings']
 loop
  foreach op in array array['insert','update','delete'] loop
   execute format('create or replace trigger %I after %s on public.%I referencing %s table as changed_rows for each statement execute function private.hl_mark_channel_dirty()',
    'hl_channex_dirty_'||op,op,t,case when op='delete' then 'old' else 'new' end);
  end loop;
 end loop;
end $$;

create or replace function public.hl_worker_batch(p_lease uuid)
returns jsonb language sql security definer set search_path=pg_catalog,pg_temp as $$
 select jsonb_build_object('generation',d.generation,'scan',
    d.hub is not null or r.verified_at is null or r.verified_at<=now()-interval '15 minutes'
    or (r.report->>'error') is not null or r.report->>'phase' is distinct from 'verified',
    'previous',r.report - array['received','pending','backlog','phase','error','runner','generation','idle'])
 from private.hl_channel_runs r left join private.hl_channel_dirty d on d.hub=r.hub
 where r.lease=p_lease and r.expires>now() and private.hl_channel_ready(r.hub,r.external_id)
$$;
revoke all on function public.hl_worker_batch(uuid) from public,anon,authenticated;
grant execute on function public.hl_worker_batch(uuid) to service_role;

create or replace function private.hl_channel_dispatch(p_endpoint text)
returns integer language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare item record; n int:=0;
begin
 if p_endpoint is null or p_endpoint !~ '^https://[a-z0-9]+[.]supabase[.]co/functions/v1/hl-channel-sync-staging$'
 then raise exception 'bad_destination'; end if;
 if not pg_try_advisory_xact_lock(hashtextextended('hl-staging-dispatch',0)) then return 0; end if;
 for item in
  select h.id from public.hotel_channel_hubs h left join private.hl_channel_runs j on j.hub=h.id
  where h.mode='staging' and h.status='staging' and (j.expires is null or j.expires<now())
    and (j.attempted_at is null or j.attempted_at<now()-interval '45 seconds')
    and (j.retry_at is null or j.retry_at<=now() or j.external_id<>h.external_property_id)
    and private.hl_channel_ready(h.id,h.external_property_id)
  order by j.attempted_at nulls first,h.id limit 10
 loop
  begin
   perform private.hl_channel_tick(item.id,p_endpoint);
   update private.hl_channel_runs set attempted_at=now() where hub=item.id and ticket is not null;
   if found then n:=n+1; end if;
  exception when others then
   raise warning 'Channex staging dispatch failed: %',sqlstate;
  end;
 end loop;
 return n;
end $$;
revoke all on function private.hl_channel_dispatch(text) from public,anon,authenticated,service_role;

create or replace function public.hl_worker_finish(p_lease uuid,p_report jsonb)
returns boolean language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare j private.hl_channel_runs%rowtype;
 done boolean:=coalesce(p_report->>'phase'='verified' and not (p_report?'error') and not (p_report?'idle'),false);
 transient boolean:=coalesce(p_report->>'error' ~ '^(http_(429|5[0-9]{2})|timeout|rpc_5[0-9]{2})$',false);
begin
 update private.hl_channel_runs set expires=null,lease=null,finished=now(),report=p_report-array['tasks','generation'],
   verified_at=case when done then now() else verified_at end,
   failures=case when transient then least(failures+1,5) else 0 end,
   retry_at=case when transient then now()+make_interval(mins=>least(15,2<<failures)) else null end
 where lease=p_lease and expires>now() returning * into j;
 if not found then return false; end if;
 if done then
  delete from private.hl_channel_dirty where hub=j.hub and generation=(p_report->>'generation')::uuid;
 end if;
 insert into private.hl_channel_tasks(hub,external_id,task_id,operation)
 select j.hub,j.external_id,(t->>'id')::uuid,t->>'operation' from jsonb_array_elements(p_report->'tasks') t
 on conflict do nothing;
 update public.hotel_channel_hubs set diagnostics=coalesce(diagnostics,'{}'::jsonb) ||
   jsonb_build_object('automatic',j.report||jsonb_build_object('at',now(),'inventory_at',j.verified_at)),
   last_sync_at=case when done and j.report->>'pending'='0'
     then now() else last_sync_at end
 where id=j.hub and external_property_id=j.external_id and mode='staging' and status='staging';
 return true;
end $$;
revoke all on function public.hl_worker_finish(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.hl_worker_finish(uuid,jsonb) to service_role;
