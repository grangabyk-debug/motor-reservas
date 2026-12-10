create table public.hl_admin_internal_messages (
 id uuid primary key default gen_random_uuid(),
 sender_id uuid not null default auth.uid() references auth.users(id),
 body text not null check (char_length(trim(body)) between 1 and 4000),
 created_at timestamptz not null default clock_timestamp(),
 read_at timestamptz
);
create index hl_admin_internal_messages_recent on public.hl_admin_internal_messages(created_at desc,id desc);
create index hl_admin_internal_messages_unread on public.hl_admin_internal_messages(sender_id) where read_at is null;
alter table public.hl_admin_internal_messages enable row level security;
revoke all on public.hl_admin_internal_messages from public,anon,authenticated;
grant select on public.hl_admin_internal_messages to authenticated;
grant insert(body) on public.hl_admin_internal_messages to authenticated;
create policy hl_internal_messages_read on public.hl_admin_internal_messages for select to authenticated using ((select public.hl_is_platform_admin()));
create policy hl_internal_messages_send on public.hl_admin_internal_messages for insert to authenticated with check ((select public.hl_is_platform_admin()) and sender_id=(select auth.uid()) and read_at is null);
create function public.hl_admin_internal_read(p_ids uuid[]) returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if not public.hl_is_platform_admin() then raise exception 'Not authorized' using errcode='42501';end if;
 if coalesce(cardinality(p_ids),0)>200 then raise exception 'Too many messages';end if;
 update public.hl_admin_internal_messages set read_at=clock_timestamp() where id=any(p_ids) and sender_id<>auth.uid() and read_at is null;
 get diagnostics n=row_count;return n;
end $$;
revoke all on function public.hl_admin_internal_read(uuid[]) from public,anon,authenticated;
grant execute on function public.hl_admin_internal_read(uuid[]) to authenticated;
create function public.hl_admin_support_inbox() returns table(id uuid,property_id uuid,property_name text,subject text,status text,priority text,last_message_at timestamptz) language plpgsql stable security definer set search_path='' as $$
begin
 if not public.hl_is_platform_admin() then raise exception 'Not authorized' using errcode='42501';end if;
 return query select t.id,t.property_id,p.name,t.subject,t.status,t.priority,t.last_message_at from public.hotel_support_threads t join public.properties p on p.id=t.property_id where t.status not in ('closed','resolved') order by case when t.status in ('open','waiting_support') then 0 else 1 end,case t.priority when 'urgent' then 0 when 'high' then 1 else 2 end,t.last_message_at desc limit 100;
end $$;
revoke all on function public.hl_admin_support_inbox() from public,anon,authenticated;
grant execute on function public.hl_admin_support_inbox() to authenticated;
create function public.hl_admin_support_reply(p_thread_id uuid,p_expected_last_message_at timestamptz,p_body text) returns uuid language plpgsql security definer set search_path='' as $$
declare t public.hotel_support_threads%rowtype;m uuid;
begin
 if not public.hl_is_platform_admin() then raise exception 'Not authorized' using errcode='42501';end if;
 if p_body is null or char_length(trim(p_body)) not between 1 and 12000 then raise exception 'Mensaje inválido';end if;
 select * into t from public.hotel_support_threads where id=p_thread_id for update;
 if not found or t.status in ('closed','resolved') then raise exception 'La conversación ya fue cerrada';end if;
 if t.last_message_at is distinct from p_expected_last_message_at then raise exception 'Hay mensajes nuevos. Revisá la conversación antes de enviar.' using errcode='40001';end if;
 insert into public.hotel_support_messages(thread_id,property_id,sender_user_id,sender_kind,body) values(t.id,t.property_id,auth.uid(),'support',trim(p_body)) returning id into m;
 return m;
end $$;
revoke all on function public.hl_admin_support_reply(uuid,timestamptz,text) from public,anon,authenticated;
grant execute on function public.hl_admin_support_reply(uuid,timestamptz,text) to authenticated;
