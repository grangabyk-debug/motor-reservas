-- Private team work center. Reuse existing work items and preserve existing records.
alter table public.hl_client_work_items add column priority text not null default 'normal' check(priority in ('low','normal','high','urgent')), add column reminder_at timestamptz, add column source_message_id uuid references public.hl_admin_internal_messages(id), add column reminder_scope text not null default 'shared' check(reminder_scope in ('shared','personal'));
grant insert(priority,reminder_at,source_message_id,reminder_scope) on public.hl_client_work_items to authenticated;
alter table public.hl_admin_internal_messages add column reply_to uuid references public.hl_admin_internal_messages(id);
grant insert(reply_to) on public.hl_admin_internal_messages to authenticated;
create table public.hl_admin_chat_pins(message_id uuid primary key references public.hl_admin_internal_messages(id) on delete cascade,pinned_by uuid not null default auth.uid() references auth.users(id),created_at timestamptz not null default now());
alter table public.hl_admin_chat_pins enable row level security;
revoke all on public.hl_admin_chat_pins from public,anon,authenticated;
grant select,delete on public.hl_admin_chat_pins to authenticated;
grant insert(message_id) on public.hl_admin_chat_pins to authenticated;
create policy hl_private_pins_read on public.hl_admin_chat_pins for select to authenticated using ((select public.hl_is_internal_team()));
create policy hl_private_pins_insert on public.hl_admin_chat_pins for insert to authenticated with check ((select public.hl_is_internal_team()) and pinned_by=(select auth.uid()));
create policy hl_private_pins_delete on public.hl_admin_chat_pins for delete to authenticated using ((select public.hl_is_internal_team()));
create table public.hl_admin_shared_files(id uuid primary key default gen_random_uuid(),property_id uuid references public.properties(id),name text not null check(char_length(trim(name)) between 1 and 180),object_path text not null unique,mime_type text not null,byte_size integer not null check(byte_size between 1 and 10485760),created_by uuid not null default auth.uid() references auth.users(id),created_at timestamptz not null default now());
alter table public.hl_admin_shared_files enable row level security;
revoke all on public.hl_admin_shared_files from public,anon,authenticated;
grant select on public.hl_admin_shared_files to authenticated;
grant insert(property_id,name,object_path,mime_type,byte_size) on public.hl_admin_shared_files to authenticated;
create policy hl_private_files_read on public.hl_admin_shared_files for select to authenticated using ((select public.hl_is_internal_team()));
create policy hl_private_files_insert on public.hl_admin_shared_files for insert to authenticated with check ((select public.hl_is_internal_team()) and created_by=(select auth.uid()) and object_path ~ ('^'||auth.uid()::text||'/[0-9a-f-]{36}[.](pdf|docx|xlsx|txt|png|jpg|webp)$') and exists(select 1 from storage.objects o where o.bucket_id='hl-admin-shared-files' and o.name=object_path));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('hl-admin-shared-files','hl-admin-shared-files',false,10485760,array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/plain','image/png','image/jpeg','image/webp']);
create policy hl_private_file_upload on storage.objects for insert to authenticated with check(bucket_id='hl-admin-shared-files' and (select public.hl_is_internal_team()) and name ~ ('^'||auth.uid()::text||'/[0-9a-f-]{36}[.](pdf|docx|xlsx|txt|png|jpg|webp)$'));
create policy hl_private_file_read on storage.objects for select to authenticated using(bucket_id='hl-admin-shared-files' and (select public.hl_is_internal_team()));
create policy hl_private_file_discard on storage.objects for delete to authenticated using(bucket_id='hl-admin-shared-files' and (select public.hl_is_internal_team()) and (storage.foldername(name))[1]=auth.uid()::text and not exists(select 1 from public.hl_admin_shared_files f where f.object_path=objects.name));
create or replace function public.hl_internal_hotel_monitor() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;today date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
 if not public.hl_is_internal_team() then raise exception 'Not authorized' using errcode='42501';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,
 'rooms',(select count(*) from public.habitaciones h where h.property_id=p.id and h.activa=true),
 'occupied',(select count(distinct h.id) from public.reservas r join public.habitaciones h on h.property_id=r.property_id and h.activa=true and (h.id=r.habitacion_id or h.id=any(r.habitaciones_ids)) where r.property_id=p.id and r.fecha_entrada<=today and r.fecha_salida>today and not coalesce(r.no_show,false) and coalesce(r.estado,'') not in ('cancelada','cancelado','cancelled','no_show','finalizada') and r.merged_into_id is null),
 'arrivals',(select count(*) from public.reservas r where r.property_id=p.id and r.fecha_entrada=today and not coalesce(r.no_show,false) and coalesce(r.estado,'') not in ('cancelada','cancelado','cancelled','no_show') and r.merged_into_id is null),
 'departures',(select count(*) from public.reservas r where r.property_id=p.id and r.fecha_salida=today and not coalesce(r.no_show,false) and coalesce(r.estado,'') not in ('cancelada','cancelado','cancelled','no_show') and r.merged_into_id is null),
 'collections',coalesce((select jsonb_agg(jsonb_build_object('currency',x.currency,'amount',x.amount)) from (select upper(coalesce(nullif(g.moneda,''),'ARS')) currency,sum(greatest(0,coalesce(g.monto,0)-coalesce(g.refunded_amount,0))) amount from public.pagos g where g.property_id=p.id and g.created_at>=(today::timestamp at time zone 'America/Argentina/Buenos_Aires') and g.created_at<((today+1)::timestamp at time zone 'America/Argentina/Buenos_Aires') and lower(coalesce(g.estado,'')) not in ('void','cancelado','anulado','cancelled') group by 1)x),'[]'::jsonb),
 'support_pending',(select count(*) from public.hotel_support_threads t where t.property_id=p.id and t.status in ('open','waiting_support')),
 'maintenance',(select count(*) from public.hotel_maintenance_tickets t where t.property_id=p.id and coalesce(t.status,'open') not in ('closed','resolved','cancelled')),
 'tasks_overdue',(select count(*) from public.hl_client_work_items w where w.property_id=p.id and w.kind='task' and w.status='open' and w.due_on<today),
 'has_subscription',exists(select 1 from public.hotel_subscriptions s where s.property_id=p.id)
 ) order by p.name),'[]'::jsonb) into result from public.properties p;
 return result;
end $$;
revoke all on function public.hl_internal_hotel_monitor() from public,anon,authenticated;
grant execute on function public.hl_internal_hotel_monitor() to authenticated;

