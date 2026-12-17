create table private.hl_inbox_staff_entries(
 id uuid primary key default gen_random_uuid(),
 property_id uuid not null references public.properties(id) on delete cascade,
 conversation_id uuid not null references public.inbox_conversations(id) on delete cascade,
 author uuid not null,
 body text not null check(length(btrim(body)) between 1 and 2000),
 created_at timestamptz not null default now(),
 review_at timestamptz,
 closed_at timestamptz
);
alter table private.hl_inbox_staff_entries enable row level security;
revoke all on private.hl_inbox_staff_entries from public,anon,authenticated;
create index hl_staff_thread_idx on private.hl_inbox_staff_entries(property_id,conversation_id,created_at desc);
create index hl_staff_review_idx on private.hl_inbox_staff_entries(property_id,review_at) where closed_at is null and review_at is not null;

create function private.hl_inbox_desk_impl(p_property_id uuid,p_action text,p_thread uuid,p_stay bigint,p_body text,p_due timestamptz,p_entry uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_user uuid:=auth.uid();
 v_id uuid:=p_thread;
 v_stay bigint:=p_stay;
 v_result jsonb;
begin
 if v_user is null or not coalesce(private.user_has_property_role(p_property_id,array['owner','admin','manager','reception','night_audit']),false)
 then raise exception 'Sin acceso a la bandeja'; end if;
 if p_action='stays' then
   return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',r.nombre_huesped,'arrival',r.fecha_entrada,'departure',r.fecha_salida) order by r.nombre_huesped)
    from public.reservas r where r.property_id=p_property_id and r.merged_into_id is null and lower(r.estado)='alojado' and not coalesce(r.no_show,false) and r.checkout_real_at is null
    and exists(select from public.hotel_guest_stay_portals a where a.reservation_id=r.id and a.property_id=p_property_id and a.revoked_at is null and now()>=a.valid_from and now()<a.valid_until)),'[]'::jsonb);
 elsif p_action='agenda' then
   return coalesce((select jsonb_agg(to_jsonb(q) order by q.review_at) from (
    select e.id,e.conversation_id,e.review_at,e.body,c.contact_name,c.reservation_id
    from private.hl_inbox_staff_entries e join public.inbox_conversations c on c.id=e.conversation_id and c.property_id=e.property_id
    where e.property_id=p_property_id and e.review_at is not null and e.closed_at is null order by e.review_at limit 200
   ) q),'[]'::jsonb);
 end if;
 if p_action<>'start' then
   select c.reservation_id into v_stay from public.inbox_conversations c where c.property_id=p_property_id and c.id=v_id
    and (p_action<>'reply' or (c.channel='guest_portal' and c.status='open' and c.external_thread_id='stay:'||c.reservation_id::text));
   if not found then raise exception 'Conversación no disponible'; end if;
 end if;
 if p_action in ('start','reply') then
   perform 1 from public.reservas r join public.hotel_guest_stay_portals a on a.reservation_id=r.id and a.property_id=r.property_id
    where r.id=v_stay and r.property_id=p_property_id and r.merged_into_id is null and lower(r.estado)='alojado' and not coalesce(r.no_show,false) and r.checkout_real_at is null
    and a.revoked_at is null and now()>=a.valid_from and now()<a.valid_until for share of r,a;
   if not found then raise exception 'El portal de esta estadía ya no está disponible'; end if;
   if p_action='start' then
     v_id:=guest_portal_private.ensure_guest_portal_conversation(p_property_id,v_stay);
     if v_id is null then raise exception 'No se pudo abrir la conversación'; end if;
   end if;
   v_result:=guest_portal_private.hl_guest_portal_reply_internal(p_property_id,v_id,p_body);
   return v_result;
 elsif p_action='notes' then
   return coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc) from (
     select id,body,created_at,author=v_user as mine from private.hl_inbox_staff_entries
     where property_id=p_property_id and conversation_id=v_id and review_at is null order by created_at desc limit 100
   ) q),'[]'::jsonb);
 elsif p_action in ('note','schedule') then
   if p_action='schedule' and (p_due is null or p_due<=now() or not isfinite(p_due)) then raise exception 'Elegí una fecha futura'; end if;
   insert into private.hl_inbox_staff_entries(property_id,conversation_id,author,body,review_at)
   values(p_property_id,v_id,v_user,btrim(p_body),case when p_action='schedule' then p_due end);
 elsif p_action='close' then
   update private.hl_inbox_staff_entries set closed_at=now() where id=p_entry and property_id=p_property_id and conversation_id=v_id and review_at is not null and closed_at is null;
   if not found then raise exception 'El recordatorio ya no está disponible'; end if;
 else raise exception 'Acción no disponible';
 end if;
 return jsonb_build_object('ok',true);
end $$;
create function public.hl_inbox_desk(p_property_id uuid,p_action text,p_thread uuid default null,p_stay bigint default null,p_body text default null,p_due timestamptz default null,p_entry uuid default null)
returns jsonb language sql security invoker set search_path='' as $$
 select private.hl_inbox_desk_impl(p_property_id,p_action,p_thread,p_stay,p_body,p_due,p_entry)
$$;
revoke all on function private.hl_inbox_desk_impl(uuid,text,uuid,bigint,text,timestamptz,uuid),public.hl_inbox_desk(uuid,text,uuid,bigint,text,timestamptz,uuid) from public,anon;
grant execute on function private.hl_inbox_desk_impl(uuid,text,uuid,bigint,text,timestamptz,uuid),public.hl_inbox_desk(uuid,text,uuid,bigint,text,timestamptz,uuid) to authenticated;
