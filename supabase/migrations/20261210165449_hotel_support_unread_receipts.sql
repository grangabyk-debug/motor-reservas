create table private.hl_hotel_support_read_receipts (
 user_id uuid not null references auth.users(id) on delete cascade,
 message_id uuid not null references public.hotel_support_messages(id) on delete cascade,
 read_at timestamptz not null default clock_timestamp(),
 primary key(user_id,message_id)
);
alter table private.hl_hotel_support_read_receipts enable row level security;
revoke all on private.hl_hotel_support_read_receipts from public,anon,authenticated;
create index hl_support_incoming_property on public.hotel_support_messages(property_id,thread_id,created_at desc,id desc) where sender_kind='support';
create function public.hl_hotel_support_unread(p_property_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not private.user_has_property_access(p_property_id) then raise exception 'Not authorized' using errcode='42501';end if;
 with unread as (
 select m.id,m.thread_id,m.created_at from public.hotel_support_messages m
 where m.property_id=p_property_id and m.sender_kind='support' and not exists(select 1 from private.hl_hotel_support_read_receipts r where r.user_id=auth.uid() and r.message_id=m.id)
 ), grouped as (
 select thread_id,count(*) as unread_count,max(created_at) as last_at from unread group by thread_id
 ), latest as (select id,thread_id,created_at from unread order by created_at desc,id desc limit 1)
 select jsonb_build_object('count',(select count(*) from unread),'threads',coalesce((select jsonb_agg(jsonb_build_object('id',thread_id,'count',unread_count) order by last_at desc) from grouped),'[]'::jsonb),'latest',(select to_jsonb(latest) from latest)) into result;
 return result;
end $$;
create function public.hl_hotel_support_mark_read(p_property_id uuid,p_message_ids uuid[]) returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if auth.uid() is null or not private.user_has_property_access(p_property_id) then raise exception 'Not authorized' using errcode='42501';end if;
 if coalesce(cardinality(p_message_ids),0)>200 then raise exception 'Too many messages';end if;
 insert into private.hl_hotel_support_read_receipts(user_id,message_id)
 select auth.uid(),m.id from public.hotel_support_messages m where m.property_id=p_property_id and m.sender_kind='support' and m.id=any(p_message_ids)
 on conflict do nothing;
 get diagnostics n=row_count;return n;
end $$;
revoke all on function public.hl_hotel_support_unread(uuid),public.hl_hotel_support_mark_read(uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.hl_hotel_support_unread(uuid),public.hl_hotel_support_mark_read(uuid,uuid[]) to authenticated;
