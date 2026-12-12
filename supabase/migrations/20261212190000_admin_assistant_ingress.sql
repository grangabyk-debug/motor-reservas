-- Private write-only ingress for assistant notices. No changes to human chat, Auth or memberships.
create role hl_assistant_sender nologin noinherit nobypassrls;
grant hl_assistant_sender to postgres with inherit false, set true;
create schema hl_assistant_ingress;
revoke all on schema hl_assistant_ingress from public, anon, authenticated, service_role;
grant usage on schema hl_assistant_ingress to hl_assistant_sender;

create table public.hl_admin_assistant_messages (
 id uuid primary key,
 body text not null check (char_length(btrim(body)) between 1 and 4000),
 created_at timestamptz not null default clock_timestamp()
);
create table public.hl_admin_assistant_receipts (
 message_id uuid not null references public.hl_admin_assistant_messages(id) on delete cascade,
 reader_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 read_at timestamptz not null default clock_timestamp(),
 primary key(message_id, reader_id)
);
alter table public.hl_admin_assistant_messages enable row level security;
alter table public.hl_admin_assistant_receipts enable row level security;
revoke all on public.hl_admin_assistant_messages, public.hl_admin_assistant_receipts from public, anon, authenticated, service_role, hl_assistant_sender;
grant select on public.hl_admin_assistant_messages to authenticated;
grant select on public.hl_admin_assistant_receipts to authenticated;
grant insert(message_id) on public.hl_admin_assistant_receipts to authenticated;
create policy hl_assistant_team_read on public.hl_admin_assistant_messages for select to authenticated using ((select public.hl_is_internal_team()));
create policy hl_assistant_own_receipt_read on public.hl_admin_assistant_receipts for select to authenticated using ((select public.hl_is_internal_team()) and reader_id=(select auth.uid()));
create policy hl_assistant_own_receipt_insert on public.hl_admin_assistant_receipts for insert to authenticated with check ((select public.hl_is_internal_team()) and reader_id=(select auth.uid()));
create view public.hl_admin_assistant_chat with (security_invoker=true, security_barrier=true) as
 select m.id,m.body,m.created_at,r.read_at
 from public.hl_admin_assistant_messages m
 left join public.hl_admin_assistant_receipts r on r.message_id=m.id and r.reader_id=(select auth.uid());
revoke all on public.hl_admin_assistant_chat from public, anon, authenticated, service_role, hl_assistant_sender;
grant select on public.hl_admin_assistant_chat to authenticated;
create function hl_assistant_ingress.send_message(p_id uuid,p_body text)
returns boolean language plpgsql security definer set search_path='' as $fn$
begin
 if p_id is null or p_body is null or char_length(btrim(p_body)) not between 1 and 4000 then
  raise exception 'Invalid assistant message' using errcode='22023';
 end if;
 insert into public.hl_admin_assistant_messages(id,body) values(p_id,btrim(p_body)) on conflict(id) do nothing;
 return found;
end
$fn$;
revoke all on function hl_assistant_ingress.send_message(uuid,text) from public, anon, authenticated, service_role;
grant execute on function hl_assistant_ingress.send_message(uuid,text) to hl_assistant_sender;
