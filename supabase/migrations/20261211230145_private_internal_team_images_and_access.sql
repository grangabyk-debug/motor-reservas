-- The internal collaboration workspace is limited to the two verified accounts.
create or replace function public.hl_is_internal_team()
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.platform_admins a join auth.users u on u.id=a.user_id
 where a.user_id=auth.uid() and
 ((a.user_id='3dcb8ad3-36eb-4d7c-bc27-598bee74a4f0'::uuid and lower(u.email)='grangabyk@gmail.com')
 or (a.user_id='a9cc421b-27ef-4df0-ac8e-d4a5ce785b6b'::uuid and lower(u.email)='vanina.g.trejo@gmail.com')))
$$;
revoke all on function public.hl_is_internal_team() from public,anon,authenticated;
grant execute on function public.hl_is_internal_team() to authenticated;
create policy hl_internal_team_only on public.hl_admin_internal_messages as restrictive for all to authenticated using ((select public.hl_is_internal_team())) with check ((select public.hl_is_internal_team()));
create policy hl_internal_notes_team_only on public.hl_client_work_items as restrictive for all to authenticated using ((select public.hl_is_internal_team())) with check ((select public.hl_is_internal_team()));
create policy hl_internal_templates_team_only on public.hl_admin_message_templates as restrictive for all to authenticated using ((select public.hl_is_internal_team())) with check ((select public.hl_is_internal_team()));
alter table public.hl_admin_internal_messages add column attachment_path text;
alter table public.hl_admin_internal_messages drop constraint hl_admin_internal_messages_body_check;
alter table public.hl_admin_internal_messages add constraint hl_internal_message_content check (char_length(trim(body))<=4000 and (char_length(trim(body))>0 or attachment_path is not null));
create unique index hl_internal_message_image_unique on public.hl_admin_internal_messages(attachment_path) where attachment_path is not null;
grant insert(attachment_path) on public.hl_admin_internal_messages to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('hl-admin-internal-images','hl-admin-internal-images',false,5242880,array['image/jpeg','image/png','image/webp']);
create policy hl_internal_image_upload on storage.objects for insert to authenticated with check (
 bucket_id='hl-admin-internal-images' and (select public.hl_is_internal_team()) and
 name ~ ('^'||auth.uid()::text||'/[0-9a-f-]{36}\\.(jpg|png|webp)$'));
create policy hl_internal_image_read on storage.objects for select to authenticated using (
 bucket_id='hl-admin-internal-images' and (select public.hl_is_internal_team()) and
 ((storage.foldername(name))[1]=auth.uid()::text or exists(select 1 from public.hl_admin_internal_messages m where m.attachment_path=objects.name)));
create policy hl_internal_image_discard on storage.objects for delete to authenticated using (
 bucket_id='hl-admin-internal-images' and (select public.hl_is_internal_team()) and (storage.foldername(name))[1]=auth.uid()::text
 and not exists(select 1 from public.hl_admin_internal_messages m where m.attachment_path=objects.name));
create or replace function private.hl_validate_internal_image() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not public.hl_is_internal_team() or new.sender_id is distinct from auth.uid() then raise exception 'Not authorized' using errcode='42501'; end if;
 if new.attachment_path is not null and (new.attachment_path !~ ('^'||auth.uid()::text||'/[0-9a-f-]{36}\\.(jpg|png|webp)$') or not exists(select 1 from storage.objects o where o.bucket_id='hl-admin-internal-images' and o.name=new.attachment_path)) then
 raise exception 'Invalid private attachment' using errcode='22023'; end if;
 return new;
end $$;
revoke all on function private.hl_validate_internal_image() from public,anon,authenticated;
create trigger hl_validate_internal_image before insert on public.hl_admin_internal_messages for each row execute function private.hl_validate_internal_image();
create or replace function public.hl_admin_internal_read(p_ids uuid[]) returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if not public.hl_is_internal_team() then raise exception 'Not authorized' using errcode='42501';end if;
 if coalesce(cardinality(p_ids),0)>200 then raise exception 'Too many messages';end if;
 update public.hl_admin_internal_messages set read_at=clock_timestamp() where id=any(p_ids) and sender_id<>auth.uid() and read_at is null;
 get diagnostics n=row_count;return n;
end $$;

