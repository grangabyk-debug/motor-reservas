-- Portal only. No default configuration, external providers or backfill.
create table private.hl_agent_config(
 property_id uuid primary key references public.properties on delete cascade,
 mode text not null check(mode in ('off','suggest','auto')),
 rules jsonb not null, updated_at timestamptz not null default now(), updated_by uuid not null
);
create table private.hl_agent_runs(
 message_id uuid primary key references public.inbox_messages(id) on delete cascade,
 property_id uuid not null references public.properties on delete cascade,
 conversation_id uuid not null references public.inbox_conversations on delete cascade,
 rule_name text not null, outcome text not null, suggestion text, ticket_id uuid,
 created_at timestamptz not null default now()
);
create index hl_agent_run_lookup on private.hl_agent_runs(property_id,conversation_id,created_at desc);
alter table private.hl_agent_config enable row level security;
alter table private.hl_agent_runs enable row level security;
revoke all on private.hl_agent_config,private.hl_agent_runs from public,anon,authenticated;

create function private.hl_agent_match(rules jsonb,body text) returns jsonb
language sql immutable set search_path='' as $$
 select item from jsonb_array_elements(rules) with ordinality r(item,pos)
 where item->>'enabled'='true' and exists(
 select from jsonb_array_elements_text(item->'terms') t(term)
 where length(btrim(term))>=3 and strpos(lower(body),lower(btrim(term)))>0)
 order by pos limit 1
$$;
revoke all on function private.hl_agent_match(jsonb,text) from public,anon,authenticated;

create function private.hl_agent_manage(pid uuid,op text,cfg jsonb,mid uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r jsonb; c private.hl_agent_config%rowtype;
begin
 if auth.uid() is null or not coalesce(private.property_has_module(pid,'guest_crm') and private.property_has_module(pid,'ai') and private.user_has_property_role(pid,array['owner','admin','manager','reception','night_audit']),false) then raise exception 'Acceso restringido'; end if;
 if op='result' then
  return coalesce((select jsonb_build_object('name',rule_name,'outcome',outcome,'suggestion',suggestion,'ticket',ticket_id) from private.hl_agent_runs where property_id=pid and message_id=mid),'{}'::jsonb);
 end if;
 if not coalesce(private.user_has_property_role(pid,array['owner','admin','manager']),false) then raise exception 'Sin permisos de administración'; end if;
 if op in ('save','preview') then
  if (jsonb_typeof(cfg->'rules') is distinct from 'array') or jsonb_array_length(cfg->'rules')>20 or length(cfg::text)>50000 or coalesce(cfg->>'mode','') not in ('off','suggest','auto') then raise exception 'Configuración inválida'; end if;
  for r in select * from jsonb_array_elements(cfg->'rules') loop
   if jsonb_typeof(r->'terms') is distinct from 'array' or jsonb_array_length(r->'terms') not between 1 and 12
    or exists(select from jsonb_array_elements_text(r->'terms') t(val) where length(btrim(coalesce(val,''))) not between 3 and 90)
    or length(btrim(coalesce(r->>'name',''))) not between 1 and 80 or length(btrim(coalesce(r->>'reply',''))) not between 1 and 1500
    or coalesce(r->>'priority','') not in ('normal','high','urgent') then raise exception 'Revisá las frases, nombre, prioridad y respuesta de cada flujo'; end if;
   if jsonb_typeof(r->'enabled') is distinct from 'boolean' or jsonb_typeof(r->'ticket') is distinct from 'boolean' then raise exception 'Revisá el estado del flujo'; end if;
   if op='save' and cfg->>'mode'<>'off' and r->>'enabled'='true' and r->>'ticket'='true' and not coalesce(private.property_has_module(pid,'maintenance') and private.property_has_module(pid,'automations'),false) then raise exception 'Faltan permisos de mantenimiento o automatizaciones'; end if;
  end loop;
  if op='preview' then return coalesce(private.hl_agent_match(cfg->'rules',left(cfg->>'sample',2000)),'{}'::jsonb); end if;
  if cfg->>'mode'='auto' and not coalesce(private.property_has_module(pid,'automations'),false) then raise exception 'Automatizaciones no habilitadas'; end if;
  insert into private.hl_agent_config(property_id,mode,rules,updated_by) values(pid,cfg->>'mode',cfg->'rules',auth.uid())
  on conflict(property_id) do update set mode=excluded.mode,rules=excluded.rules,updated_at=now(),updated_by=auth.uid();
 elsif op<>'load' then raise exception 'Acción inválida'; end if;
 select * into c from private.hl_agent_config where property_id=pid;
 return jsonb_build_object('mode',coalesce(c.mode,'off'),'rules',coalesce(c.rules,'[]'::jsonb),'updated',c.updated_at);
end $$;
create function public.hl_agent_manage(pid uuid,op text,cfg jsonb default null,mid uuid default null) returns jsonb
language sql security invoker set search_path='' as $$ select private.hl_agent_manage(pid,op,cfg,mid) $$;
revoke all on function public.hl_agent_manage(uuid,text,jsonb,uuid),private.hl_agent_manage(uuid,text,jsonb,uuid) from public,anon;
grant execute on function public.hl_agent_manage(uuid,text,jsonb,uuid),private.hl_agent_manage(uuid,text,jsonb,uuid) to authenticated;

-- A guest session has no staff uid. Re-evaluate the hotel's active subscription and overrides.
create function private.hl_agent_enabled(pid uuid,feature text) returns boolean
language sql stable security definer set search_path='' as $$
 with sub as (select * from public.hotel_subscriptions where property_id=pid order by created_at desc,id desc limit 1)
 select exists(select from public.hotel_module_catalog where module_code=feature and active)
 and not exists(select from sub where not coalesce(status='active' or (status='trialing' and trial_ends_at>now()) or (status='grace' and grace_ends_at>now()),false))
 and coalesce((select enabled from public.hotel_feature_entitlements where property_id=pid and feature_code=feature order by updated_at desc limit 1),
 exists(select from sub join public.hotel_plan_modules pm using(plan_code) where sub.plan_code<>'base' and pm.enabled and pm.module_code=feature))
$$;
revoke all on function private.hl_agent_enabled(uuid,text) from public,anon,authenticated;

create function private.hl_agent_incoming() returns trigger language plpgsql security definer set search_path='' as $$
declare pid uuid:=new.property_id; c private.hl_agent_config%rowtype; m record; r jsonb; tid uuid; automatic boolean; rid uuid;
begin
 select * into c from private.hl_agent_config where property_id=pid and mode<>'off';
 if not found then return new; end if;
 if not private.hl_agent_enabled(pid,'ai') or not private.hl_agent_enabled(pid,'guest_crm') then return new; end if;
 select msg.id,msg.text,conv.id as cid,res.habitacion_id as room into m
 from public.inbox_conversations conv join public.inbox_messages msg on msg.conversation_id=conv.id
 join public.reservas res on res.property_id=conv.property_id and res.id=conv.reservation_id
 join public.hotel_guest_stay_portals portal on portal.id=new.portal_id and portal.reservation_id=res.id and portal.property_id=pid
 where conv.property_id=pid and conv.channel='guest_portal' and conv.reservation_id=new.reservation_id and conv.external_thread_id='stay:'||new.reservation_id::text
 and portal.revoked_at is null and now()>=portal.valid_from and now()<portal.valid_until
 and msg.direction='inbound' and msg.payload->>'source'='guest_portal' and msg.occurred_at=now()
 and lower(res.estado)='alojado' and res.merged_into_id is null and res.checkout_real_at is null and not coalesce(res.no_show,false)
 order by msg.created_at desc limit 1;
 if not found then return new; end if;
 r:=private.hl_agent_match(c.rules,m.text);
 if r is null then return new; end if;
 automatic:=private.hl_agent_enabled(pid,'automations');
 insert into private.hl_agent_runs(message_id,property_id,conversation_id,rule_name,outcome,suggestion)
 values(m.id,pid,m.cid,r->>'name','suggest',r->>'reply') on conflict do nothing;
 if not found then return new; end if;
 if automatic and r->>'ticket'='true' and m.room is not null and private.hl_agent_enabled(pid,'maintenance') then
   select id into tid from public.hotel_maintenance_tickets where property_id=pid and reservation_id=new.reservation_id and room_id=m.room and source='guest_portal_agent' and title=r->>'name' and status not in ('resolved','cancelled') limit 1;
   if tid is null then
     insert into public.hotel_maintenance_tickets(property_id,room_id,reservation_id,title,description,priority,source)
     values(pid,m.room,new.reservation_id,r->>'name',m.text,r->>'priority','guest_portal_agent') returning id into tid;
   end if;
   update private.hl_agent_runs set ticket_id=tid where message_id=m.id;
 end if;
 if c.mode='auto' and automatic and (r->>'ticket'='false' or tid is not null)
 and not exists(select from private.hl_agent_runs where property_id=pid and conversation_id=m.cid and outcome='auto' and created_at>now()-interval '5 minutes') then
  insert into public.inbox_messages(conversation_id,external_message_id,direction,sender_external_id,text,payload,occurred_at)
  values(m.cid,gen_random_uuid()::text,'outbound','agent',r->>'reply',jsonb_build_object('source','guest_portal_agent','in_reply_to',m.id),now()+interval '1 millisecond') returning id into rid;
  update public.inbox_conversations set last_message_at=now()+interval '1 millisecond',last_message_text=r->>'reply',updated_at=now() where property_id=pid and id=m.cid;
  update private.hl_agent_runs set outcome='auto',suggestion=null where message_id=m.id;
 end if;
 return new;
exception when others then
 raise warning 'hl_agent_incoming failed %',sqlstate;
 return new;
end $$;
revoke all on function private.hl_agent_incoming() from public,anon,authenticated;
create trigger hl_agent_portal_only after insert on public.hotel_guest_portal_events for each row when (new.event_type='message_sent') execute function private.hl_agent_incoming();
