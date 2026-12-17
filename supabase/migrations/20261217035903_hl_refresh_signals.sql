-- Only opaque invalidations, never message bodies or guest data.
create table public.hl_refresh_signals (
  topic text primary key,
  property_id uuid,
  revision uuid not null default gen_random_uuid(),
  constraint hl_signal_scope check (
    (property_id is null and topic in ('team','inbox','tasks')) or
    (property_id is not null and topic='support:'||property_id::text)
  )
);
alter table public.hl_refresh_signals enable row level security;
revoke all on public.hl_refresh_signals from public, anon, authenticated;
grant select on public.hl_refresh_signals to authenticated;
create policy hl_signal_reader on public.hl_refresh_signals for select to authenticated using (
  case when property_id is not null then private.user_has_property_access(property_id)
       when topic='team' then (select public.hl_is_internal_team()) or (select public.hl_is_platform_admin())
       else (select public.hl_is_platform_admin()) end
);
create function private.hl_signal_refresh() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  pid uuid;
begin
  insert into public.hl_refresh_signals(topic) values (tg_argv[0])
    on conflict(topic) do update set revision=gen_random_uuid();
  if tg_nargs>1 then
    pid:=case when tg_op='DELETE' then old.property_id else new.property_id end;
    if pid is not null then
      insert into public.hl_refresh_signals(topic,property_id) values ('support:'||pid::text,pid)
        on conflict(topic) do update set revision=gen_random_uuid();
    end if;
    if tg_op='UPDATE' and old.property_id is distinct from pid then
      update public.hl_refresh_signals set revision=gen_random_uuid() where property_id=old.property_id;
    end if;
  end if;
  return null;
exception when others then
  raise warning 'refresh signal unavailable for % (%)',tg_table_name,sqlstate;
  return null;
end $$;
revoke all on function private.hl_signal_refresh() from public,anon,authenticated;
create trigger hl_refresh_after_write after insert or update or delete on public.hl_admin_internal_messages
  for each row execute function private.hl_signal_refresh('team');
create trigger hl_refresh_after_write after insert or update or delete on public.hl_admin_assistant_messages
  for each row execute function private.hl_signal_refresh('team');
create trigger hl_refresh_after_write after insert or update or delete on public.hl_admin_assistant_receipts
  for each row execute function private.hl_signal_refresh('team');
create trigger hl_refresh_after_write after insert or update or delete on public.hl_commercial_requests
  for each row execute function private.hl_signal_refresh('inbox');
create trigger hl_refresh_after_write after insert or update or delete on public.hotel_support_threads
  for each row execute function private.hl_signal_refresh('inbox','hotel');
create trigger hl_refresh_after_write after insert or update or delete on public.hotel_support_messages
  for each row execute function private.hl_signal_refresh('inbox','hotel');
create trigger hl_refresh_after_write after insert or update or delete on public.hotel_product_feedback
  for each row execute function private.hl_signal_refresh('inbox','hotel');
create trigger hl_refresh_after_write after insert or update or delete on public.hl_client_work_items
  for each row execute function private.hl_signal_refresh('tasks');
alter publication supabase_realtime add table public.hl_refresh_signals;
