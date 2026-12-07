-- Isolated PostgreSQL regression. Actual trigger, actual column grants, synthetic identities.
begin;
grant INSERT (body,category,created_by,property_id,status,title) on public.hotel_product_feedback to authenticated;
grant UPDATE (status,support_note,updated_at) on public.hotel_product_feedback to authenticated;
grant INSERT (body,property_id,sender_kind,sender_user_id,thread_id) on public.hotel_support_messages to authenticated;
grant INSERT (created_by,priority,property_id,status,subject) on public.hotel_support_threads to authenticated;
grant UPDATE (priority,status,updated_at) on public.hotel_support_threads to authenticated;
alter table public.hotel_support_threads alter column id set default gen_random_uuid(),alter column created_at set default now(),alter column updated_at set default now(),alter column last_message_at set default now();
alter table public.hotel_support_messages alter column id set default gen_random_uuid(),alter column created_at set default now();
alter table public.hotel_product_feedback alter column id set default gen_random_uuid(),alter column created_at set default now(),alter column updated_at set default now();
CREATE OR REPLACE FUNCTION private.hl_support_message_touch()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or new.sender_user_id<>auth.uid() or not ((new.sender_kind='hotel' and private.user_has_property_access(new.property_id)) or (new.sender_kind='support' and public.hl_is_platform_admin())) then raise exception 'Not authorized'; end if;
 update public.hotel_support_threads set last_message_at=new.created_at,updated_at=now(),status=case when new.sender_kind='hotel' then 'waiting_support' else 'waiting_hotel' end where id=new.thread_id and property_id=new.property_id and status not in ('closed','resolved');
 if not found then raise exception 'Thread closed or missing'; end if;
 return new;
end $function$;
create trigger hl_support_message_touch after insert on public.hotel_support_messages for each row execute function private.hl_support_message_touch();
insert into auth.users(id) values('00000000-0000-4000-8000-000000000003');
insert into public.platform_admins(user_id,created_at) values('00000000-0000-4000-8000-000000000003',now());
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ declare tid uuid; begin
 insert into public.hotel_support_threads(property_id,created_by,subject,status,priority) values(md5('qa-hotel-1')::uuid,auth.uid(),'Synthetic ticket','waiting_support','normal') returning id into tid;
 perform set_config('qa.support_tid',tid::text,true);
 insert into public.hotel_support_messages(property_id,thread_id,sender_user_id,sender_kind,body) values(md5('qa-hotel-1')::uuid,tid,auth.uid(),'hotel','Synthetic question');
 insert into public.hotel_product_feedback(property_id,created_by,category,title,body,status) values(md5('qa-hotel-1')::uuid,auth.uid(),'idea','Synthetic idea','Synthetic feedback','received');
 begin
 insert into public.hotel_support_messages(property_id,thread_id,sender_user_id,sender_kind,body) values(md5('qa-hotel-1')::uuid,tid,auth.uid(),'support','Forged support');
 raise exception 'Impersonation allowed';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ declare tid uuid:=current_setting('qa.support_tid')::uuid; n int; begin
 if exists(select 1 from public.hotel_support_threads where id=tid) or exists(select 1 from public.hotel_support_messages where thread_id=tid) or exists(select 1 from public.hotel_product_feedback where title='Synthetic idea') then raise exception 'Hotel B read hotel A support';end if;
 update public.hotel_support_threads set status='resolved' where id=tid;
 get diagnostics n=row_count;if n<>0 then raise exception 'Hotel B closed hotel A ticket';end if;
 begin
 insert into public.hotel_support_messages(property_id,thread_id,sender_user_id,sender_kind,body) values(md5('qa-hotel-2')::uuid,tid,auth.uid(),'hotel','Cross tenant message');
 raise exception 'Foreign ticket accepted message';
 exception when insufficient_privilege or foreign_key_violation then null;end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
do $$ declare tid uuid:=current_setting('qa.support_tid')::uuid; begin
 insert into public.hotel_support_messages(property_id,thread_id,sender_user_id,sender_kind,body) values(md5('qa-hotel-1')::uuid,tid,auth.uid(),'support','Synthetic answer');
 if not exists(select 1 from public.hotel_support_threads where id=tid and status='waiting_hotel') then raise exception 'Reply did not change status';end if;
 update public.hotel_product_feedback set status='reviewing',support_note='Synthetic response' where title='Synthetic idea';
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ declare tid uuid:=current_setting('qa.support_tid')::uuid; begin
 if (select count(*) from public.hotel_support_messages where thread_id=tid)<>2 then raise exception 'Owner cannot see reply';end if;
 if not exists(select 1 from public.hotel_product_feedback where title='Synthetic idea' and status='reviewing') then raise exception 'Owner cannot see idea response';end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
update public.hotel_support_threads set status='resolved' where id=current_setting('qa.support_tid')::uuid;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ begin
 begin
 insert into public.hotel_support_messages(property_id,thread_id,sender_user_id,sender_kind,body) values(md5('qa-hotel-1')::uuid,current_setting('qa.support_tid')::uuid,auth.uid(),'hotel','Closed ticket reply');
 raise exception 'Closed ticket allowed reply';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
do $$ begin
 if has_table_privilege('anon','public.hotel_support_threads','SELECT') or has_table_privilege('anon','public.hotel_support_messages','SELECT') or has_table_privilege('anon','public.hotel_product_feedback','SELECT') then raise exception 'Anonymous support read';end if;
end $$;
do $$ begin raise notice 'PASS: support tenant boundary, impersonation, admin response, feedback and closed thread'; end $$;
rollback;
