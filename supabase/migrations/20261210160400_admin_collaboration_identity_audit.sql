alter table public.platform_admins add column display_name text, add column signature_color text;
update public.platform_admins set display_name='Gabriel',signature_color='blue' where user_id='3dcb8ad3-36eb-4d7c-bc27-598bee74a4f0';
insert into public.platform_admins(user_id,display_name,signature_color)
select u.id,'Vanina','pink' from auth.users u join public.property_members m on m.user_id=u.id where u.id='a9cc421b-27ef-4df0-ac8e-d4a5ce785b6b' and lower(u.email)='vanina.g.trejo@gmail.com' and m.property_id='9119725e-ce1b-4495-a3dc-d7ac9b232483' and m.role='owner'
on conflict(user_id) do update set display_name=excluded.display_name,signature_color=excluded.signature_color;
do $$begin if (select count(*) from public.platform_admins)<>2 or (select count(*) from public.platform_admins where display_name in ('Gabriel','Vanina'))<>2 then raise exception 'Unexpected administrator roster'; end if;end$$;
create function public.hl_admin_team() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.hl_is_platform_admin() then raise exception 'Not authorized' using errcode='42501'; end if;
 return jsonb_build_object('current_user_id',auth.uid(),'members',(select jsonb_agg(jsonb_build_object('id',user_id,'name',display_name,'color',signature_color) order by display_name) from public.platform_admins));
end $$;
revoke all on function public.hl_admin_team() from public,anon,authenticated;
grant execute on function public.hl_admin_team() to authenticated;
alter table public.hl_admin_message_templates add column updated_by uuid references auth.users(id),add column updated_at timestamptz not null default now();
alter table public.hl_commercial_requests add column handled_by uuid references auth.users(id),add column handled_at timestamptz;
create function public.hl_admin_stamp_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='hl_admin_message_templates' then new.updated_by:=auth.uid();new.updated_at:=clock_timestamp();
 elsif tg_table_name='hl_commercial_requests' and new.status is distinct from old.status then new.handled_by:=auth.uid();new.handled_at:=clock_timestamp();
 end if;
 return new;
end $$;
create trigger hl_admin_template_stamp before insert or update on public.hl_admin_message_templates for each row execute function public.hl_admin_stamp_change();
create trigger hl_admin_request_stamp before update on public.hl_commercial_requests for each row execute function public.hl_admin_stamp_change();
create function public.hl_admin_collaboration_audit() returns trigger language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid();p uuid;event text;details jsonb;v jsonb;
begin
 if a is null or not public.hl_is_platform_admin() then return coalesce(new,old); end if;
 v:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 if tg_table_name='hl_client_work_items' then
 p:=new.property_id;
 if tg_op='INSERT' then event:=case when new.kind='note' then 'client_note_added' else 'client_task_added' end;
 elsif new.status is distinct from old.status then event:=case when new.status='done' then 'client_task_completed' else 'client_task_reopened' end;else return new;end if;
 details:=jsonb_build_object('item_id',new.id,'kind',new.kind);
 elsif tg_table_name='hl_admin_message_templates' then
 event:=case tg_op when 'INSERT' then 'template_created' when 'UPDATE' then 'template_updated' else 'template_deleted' end;
 details:=jsonb_build_object('template_id',v->>'id','title',v->>'title');
 elsif tg_table_name='hl_commercial_requests' then
 if new.status is not distinct from old.status then return new;end if;
 event:='commercial_request_updated';details:=jsonb_build_object('request_id',new.id,'property_name',new.property_name,'previous_status',old.status,'status',new.status);
 elsif tg_table_name='hotel_support_messages' then
 if new.sender_kind<>'support' then return new;end if;
 p:=new.property_id;event:='support_reply_sent';details:=jsonb_build_object('thread_id',new.thread_id,'message_id',new.id);
 elsif tg_table_name='hotel_support_threads' then
 if new.status is not distinct from old.status and new.priority is not distinct from old.priority then return new;end if;
 p:=new.property_id;event:='support_status_updated';details:=jsonb_build_object('thread_id',new.id,'status',new.status,'priority',new.priority);
 elsif tg_table_name='hotel_product_feedback' then
 if new.status is not distinct from old.status and new.support_note is not distinct from old.support_note then return new;end if;
 p:=new.property_id;event:='feedback_updated';details:=jsonb_build_object('feedback_id',new.id,'status',new.status);
 else return coalesce(new,old);end if;
 insert into public.platform_admin_audit_log(actor_user_id,property_id,action,payload) values(a,p,event,details);
 return coalesce(new,old);
end $$;
create trigger hl_admin_work_audit after insert or update on public.hl_client_work_items for each row execute function public.hl_admin_collaboration_audit();
create trigger hl_admin_template_audit after insert or update or delete on public.hl_admin_message_templates for each row execute function public.hl_admin_collaboration_audit();
create trigger hl_admin_request_audit after update on public.hl_commercial_requests for each row execute function public.hl_admin_collaboration_audit();
create trigger hl_admin_reply_audit after insert on public.hotel_support_messages for each row execute function public.hl_admin_collaboration_audit();
create trigger hl_admin_thread_audit after update on public.hotel_support_threads for each row execute function public.hl_admin_collaboration_audit();
create trigger hl_admin_feedback_audit after update on public.hotel_product_feedback for each row execute function public.hl_admin_collaboration_audit();
create function public.hl_admin_audit_feed(p_property_id uuid default null) returns setof public.platform_admin_audit_log language plpgsql stable security definer set search_path='' as $$
begin
 if not public.hl_is_platform_admin() then raise exception 'Not authorized' using errcode='42501'; end if;
 return query select a.* from public.platform_admin_audit_log a where p_property_id is null or a.property_id=p_property_id order by a.created_at desc,a.id desc limit 200;
end $$;
revoke all on function public.hl_admin_audit_feed(uuid) from public,anon,authenticated;
grant execute on function public.hl_admin_audit_feed(uuid) to authenticated;
