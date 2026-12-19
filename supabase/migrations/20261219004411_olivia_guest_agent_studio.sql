-- Editor de OlivIA. La configuración en preparación no altera el agente del portal.
create table private.hl_agent_studio (
 property_id uuid primary key references public.properties(id) on delete cascade,
 draft jsonb not null check(jsonb_typeof(draft)='object' and octet_length(draft::text)<=160000),
 revision uuid not null default gen_random_uuid(),
 updated_by uuid not null, updated_at timestamptz not null default clock_timestamp(),
 applied_revision uuid, applied_at timestamptz, portal_at timestamptz, public_answers jsonb
);
alter table private.hl_agent_studio enable row level security;
revoke all on private.hl_agent_studio from public,anon,authenticated;

create function private.hl_agent_studio_rpc(pid uuid, op text, arg jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); item private.hl_agent_studio; d jsonb:=arg->'draft'; source jsonb;
 entry jsonb; live jsonb; snapshot jsonb; facts jsonb; msg uuid; settings jsonb;
begin
 if actor is null or not coalesce(private.hl_operational_property_access(pid)
   and private.property_has_module(pid,'ai')
   and private.user_has_property_role(pid,array['owner','admin','manager','reception','night_audit']),false)
   or not exists(select from public.hotel_subscriptions where property_id=pid)
 then raise exception 'Acceso restringido' using errcode='42501'; end if;

 if op='result' then
   msg:=(arg->>'message')::uuid;
   live:=private.hl_agent_manage(pid,'result',null,msg);
   if live ? 'name' then return live; end if;
   -- La bandeja recibe solamente las preguntas aprobadas al aplicar la última versión.
   select h.public_answers into snapshot
   from private.hl_agent_studio h join private.hl_agent_config c
     on c.property_id=h.property_id and c.updated_at=h.applied_at and c.mode in ('suggest','auto')
   join public.inbox_conversations t on t.property_id=h.property_id and t.channel='guest_portal' and t.status='open'
   join public.inbox_messages m on m.conversation_id=t.id and m.id=msg and m.direction='inbound'
   where h.property_id=pid and m.payload->>'source'='guest_portal';
   return coalesce(snapshot,'{}'::jsonb);
 end if;
 if not coalesce(private.user_has_property_role(pid,array['owner','admin','manager']),false)
 then raise exception 'Administración restringida' using errcode='42501'; end if;
 if op is null or op not in ('load','save','apply') or jsonb_typeof(arg) is distinct from 'object'
 then raise exception 'Acción inválida' using errcode='22023'; end if;
 if op<>'load' then
   perform pg_advisory_xact_lock(hashtextextended('agent_studio:'||pid::text,0));
   perform 1 from private.hl_agent_config where property_id=pid for update;
 end if;
 select * into item from private.hl_agent_studio where property_id=pid;
 live:=private.hl_agent_manage(pid,'load',null,null);
 if op<>'load' and (item.revision is distinct from (arg->>'revision')::uuid
     or (arg->>'portalAt')::timestamptz is distinct from (live->>'updated')::timestamptz
     or (item.property_id is not null and item.portal_at is distinct from (live->>'updated')::timestamptz and not (op='save' and arg->'rebase' is not distinct from 'true'::jsonb)))
 then raise exception 'Versión desactualizada' using errcode='P0002'; end if;
 if op='save' then
   if arg->'rebase'='true'::jsonb then
     d:=jsonb_set(jsonb_set(d,'{channels,portal}',live->'mode'),'{rules}',live->'rules');
   end if;
   if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>160000
      or d-array['name','tone','welcome','instructions','channels','rules','sources','faqs']<>'{}'::jsonb
      or jsonb_typeof(d->'name') is distinct from 'string' or length(btrim(d->>'name')) not between 1 and 60
      or jsonb_typeof(d->'welcome') is distinct from 'string' or length(d->>'welcome')>600
      or jsonb_typeof(d->'instructions') is distinct from 'string' or length(d->>'instructions')>3000
      or coalesce(d->>'tone','') not in ('friendly','professional','empathetic','concise','cheerful')
      or jsonb_typeof(d->'sources') is distinct from 'array' or jsonb_typeof(d->'faqs') is distinct from 'array'
      or jsonb_typeof(d->'channels') is distinct from 'object' or not (d->'channels' ? 'portal')
      or exists(select from jsonb_each_text(d->'channels') c where c.key not in
        ('portal','chat','sms','whatsapp','email','telegram','airbnb','booking','expedia') or coalesce(c.value,'') not in ('off','suggest','auto'))
      or jsonb_array_length(d->'sources')>24 or jsonb_array_length(d->'faqs')>100
      or (select count(distinct j->>'id') from jsonb_array_elements(d->'sources') j)<>jsonb_array_length(d->'sources')
      or (select count(distinct j->>'id') from jsonb_array_elements(d->'faqs') j)<>jsonb_array_length(d->'faqs')
   then raise exception 'Revisá el perfil y los límites del agente' using errcode='22023'; end if;
   for source in select * from jsonb_array_elements(d->'sources') loop
     if jsonb_typeof(source) is distinct from 'object' or source-array['id','kind','title','body','url','private','updated']<>'{}'::jsonb
       or exists(select from jsonb_each(source) k where jsonb_typeof(k.value)<>case when k.key='private' then 'boolean' else 'string' end)
       or coalesce(source->>'kind','') not in ('web','doc') or not (source ?& array['id','title','body','private','url','updated'])
       or source->>'id'='pms' or length(source->>'id') not between 1 and 60 or length(btrim(source->>'title')) not between 1 and 100
       or length(source->>'body')>20000 or (source->>'kind'='doc' and btrim(source->>'body')='')
       or length(source->>'url')>500 or (source->>'kind'='web' and source->>'url' !~ '^https://[^/@[:space:]]+(/[^[:space:]]*)?$')
     then raise exception 'Revisá la fuente' using errcode='22023'; end if;
   end loop;
   for entry in select * from jsonb_array_elements(d->'faqs') loop
     if jsonb_typeof(entry) is distinct from 'object' or entry-array['id','group','question','answer','source','active']<>'{}'::jsonb
       or not (entry ?& array['id','group','question','answer','source','active'])
       or exists(select from jsonb_each(entry) k where jsonb_typeof(k.value)<>case when k.key='active' then 'boolean' else 'string' end)
       or length(entry->>'id') not between 1 and 60 or length(entry->>'group') not between 1 and 60
       or length(btrim(entry->>'question')) not between 3 and 200 or length(entry->>'answer')>1500
       or (entry->>'active'='true' and btrim(entry->>'answer')='')
       or (entry->>'source' not in ('','pms') and not exists(select from jsonb_array_elements(d->'sources') a
           where a->>'id'=entry->>'source' and a->>'private'='false'))
     then raise exception 'Revisá la pregunta y la visibilidad de la fuente' using errcode='22023'; end if;
   end loop;
   -- Reutilizar las mismas validaciones y prioridades que usa el agente instalado.
   perform private.hl_agent_manage(pid,'preview',jsonb_build_object('mode',d#>>'{channels,portal}','rules',d->'rules','sample',''),null);
   if exists(select from jsonb_array_elements(d->'rules') r where
      exists(select from jsonb_array_elements(r->'terms') v where jsonb_typeof(v)<>'string')
      or jsonb_typeof(r->'name')<>'string' or jsonb_typeof(r->'reply')<>'string'
      or (r?'category' and jsonb_typeof(r->'category')<>'string')
      or (r?'updated' and jsonb_typeof(r->'updated')<>'string'))
   then raise exception 'Revisá el flujo' using errcode='22023'; end if;
   insert into private.hl_agent_studio(property_id,draft,updated_by,portal_at) values(pid,d,actor,(live->>'updated')::timestamptz)
    on conflict(property_id) do update set draft=excluded.draft,revision=gen_random_uuid(),
      updated_by=actor,updated_at=clock_timestamp() returning * into item;
 elsif op='apply' then
   if item.property_id is null or arg->'confirmed' is distinct from 'true'::jsonb
      or item.applied_revision=item.revision then raise exception 'Revisá los cambios' using errcode='22023'; end if;
   d:=item.draft;
   live:=private.hl_agent_manage(pid,'save',jsonb_build_object('mode',d#>>'{channels,portal}','rules',d->'rules'),null);
   select jsonb_build_object('tone',d->>'tone','faqs',coalesce(jsonb_agg(jsonb_build_object(
     'question',f->>'question','answer',f->>'answer') order by n),'[]'::jsonb)) into snapshot
     from jsonb_array_elements(d->'faqs') with ordinality a(f,n) where f->>'active'='true';
   update private.hl_agent_studio set public_answers=snapshot, applied_revision=revision,
     applied_at=(live->>'updated')::timestamptz,portal_at=(live->>'updated')::timestamptz
     where property_id=pid returning * into item;
 end if;
 select ps.settings into settings from public.property_settings ps where ps.property_id=pid;
 facts:=jsonb_build_object('checkin',settings#>>'{preferences,checkin_time}','checkout',settings#>>'{preferences,checkout_time}',
   'city',(select city from public.properties where id=pid));
 return jsonb_build_object('draft',item.draft,'revision',item.revision,'applied',item.applied_revision,
   'mayTicket',private.property_has_module(pid,'maintenance') and private.property_has_module(pid,'automations'),
   'mayAuto',private.property_has_module(pid,'automations'),'portalAt',live->'updated','mode',live->'mode','rules',live->'rules',
   'outdated',item.property_id is not null and item.portal_at is distinct from (live->>'updated')::timestamptz,'facts',facts);
end $$;
create function public.hl_agent_studio(pid uuid,op text,arg jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select private.hl_agent_studio_rpc(pid,op,arg)
$$;
revoke all on function public.hl_agent_studio(uuid,text,jsonb),private.hl_agent_studio_rpc(uuid,text,jsonb) from public,anon;
grant execute on function public.hl_agent_studio(uuid,text,jsonb),private.hl_agent_studio_rpc(uuid,text,jsonb) to authenticated;
