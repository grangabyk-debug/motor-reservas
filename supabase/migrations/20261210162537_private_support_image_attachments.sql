insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('hotel-support-images','hotel-support-images',false,5242880,array['image/jpeg','image/png','image/webp']);
alter table public.hotel_support_messages add column attachment_path text;
alter table public.hotel_support_messages drop constraint hotel_support_messages_body_check;
alter table public.hotel_support_messages add constraint hotel_support_messages_body_check check (char_length(btrim(body))<=12000 and (char_length(btrim(body))>=1 or attachment_path is not null));
create unique index hl_support_image_once on public.hotel_support_messages(attachment_path) where attachment_path is not null;
grant insert(attachment_path) on public.hotel_support_messages to authenticated;
create function private.hl_support_image_upload_ok(p_name text) returns boolean language sql stable security definer set search_path='' as $$
select auth.uid() is not null and exists(select 1 from public.hotel_support_threads t where t.property_id::text=split_part(p_name,'/',1) and t.id::text=split_part(p_name,'/',2) and split_part(p_name,'/',3)=auth.uid()::text and p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}[.](jpg|png|webp)$' and t.status not in ('closed','resolved') and (private.user_has_property_access(t.property_id) or public.hl_is_platform_admin()));
$$;
create function private.hl_support_image_read_ok(p_name text) returns boolean language sql stable security definer set search_path='' as $$
select auth.uid() is not null and (private.hl_support_image_upload_ok(p_name) or exists(select 1 from public.hotel_support_messages m where m.attachment_path=p_name and (private.user_has_property_access(m.property_id) or public.hl_is_platform_admin())));
$$;
create function private.hl_support_image_discard_ok(p_name text) returns boolean language sql stable security definer set search_path='' as $$
select private.hl_support_image_upload_ok(p_name) and not exists(select 1 from public.hotel_support_messages m where m.attachment_path=p_name);
$$;
revoke all on function private.hl_support_image_upload_ok(text),private.hl_support_image_read_ok(text),private.hl_support_image_discard_ok(text) from public,anon;
grant execute on function private.hl_support_image_upload_ok(text),private.hl_support_image_read_ok(text),private.hl_support_image_discard_ok(text) to authenticated;
create policy hl_support_images_insert on storage.objects for insert to authenticated with check(bucket_id='hotel-support-images' and private.hl_support_image_upload_ok(name));
create policy hl_support_images_read on storage.objects for select to authenticated using(bucket_id='hotel-support-images' and private.hl_support_image_read_ok(name));
create policy hl_support_images_discard on storage.objects for delete to authenticated using(bucket_id='hotel-support-images' and private.hl_support_image_discard_ok(name));
create function private.hl_support_attachment_validate() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.attachment_path is not null then
  if new.sender_user_id is distinct from auth.uid() or not private.hl_support_image_upload_ok(new.attachment_path) or split_part(new.attachment_path,'/',1)<>new.property_id::text or split_part(new.attachment_path,'/',2)<>new.thread_id::text or not exists(select 1 from storage.objects o where o.bucket_id='hotel-support-images' and o.name=new.attachment_path and coalesce(o.owner_id,o.owner::text)=auth.uid()::text and o.metadata->>'mimetype' in ('image/jpeg','image/png','image/webp')) then raise exception 'Adjunto inválido o no autorizado' using errcode='42501';end if;
 end if;
 return new;
end $$;
create trigger hl_support_attachment_validate before insert on public.hotel_support_messages for each row execute function private.hl_support_attachment_validate();
create function public.hl_admin_support_reply_image(p_thread_id uuid,p_expected_last_message_at timestamptz,p_body text,p_attachment_path text) returns uuid language plpgsql security definer set search_path='' as $$
declare t public.hotel_support_threads%rowtype;m uuid;
begin
 if not public.hl_is_platform_admin() then raise exception 'Not authorized' using errcode='42501';end if;
 if p_body is null or char_length(trim(p_body))>12000 or (trim(p_body)='' and p_attachment_path is null) then raise exception 'Mensaje inválido';end if;
 select * into t from public.hotel_support_threads where id=p_thread_id for update;
 if not found or t.status in ('closed','resolved') then raise exception 'La conversación ya fue cerrada';end if;
 if t.last_message_at is distinct from p_expected_last_message_at then raise exception 'Hay mensajes nuevos. Revisá la conversación antes de enviar.' using errcode='40001';end if;
 insert into public.hotel_support_messages(thread_id,property_id,sender_user_id,sender_kind,body,attachment_path) values(t.id,t.property_id,auth.uid(),'support',trim(p_body),p_attachment_path) returning id into m;
 return m;
end $$;
revoke all on function public.hl_admin_support_reply_image(uuid,timestamptz,text,text) from public,anon,authenticated;
grant execute on function public.hl_admin_support_reply_image(uuid,timestamptz,text,text) to authenticated;
