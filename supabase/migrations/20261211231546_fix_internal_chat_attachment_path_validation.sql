-- Use [.] for literal extension separator, avoiding SQL/backslash escape ambiguity.
alter policy hl_internal_image_upload on storage.objects with check (
 bucket_id='hl-admin-internal-images' and (select public.hl_is_internal_team()) and
 name ~ ('^'||auth.uid()::text||'/[0-9a-f-]{36}[.](jpg|png|webp)$'));
create or replace function private.hl_validate_internal_image() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not public.hl_is_internal_team() or new.sender_id is distinct from auth.uid() then raise exception 'Not authorized' using errcode='42501'; end if;
 if new.attachment_path is not null and (new.attachment_path !~ ('^'||auth.uid()::text||'/[0-9a-f-]{36}[.](jpg|png|webp)$') or not exists(select 1 from storage.objects o where o.bucket_id='hl-admin-internal-images' and o.name=new.attachment_path)) then
 raise exception 'Invalid private attachment' using errcode='22023'; end if;
 return new;
end $$;

