-- Preparación de campañas. Sin cola, programador, proveedores ni destinatarios almacenados.
create table private.hl_crm_drafts (
  property_id uuid not null references public.properties(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision uuid not null default gen_random_uuid(),
  author uuid not null, updated_by uuid not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default clock_timestamp(),
  kind text not null check(kind in ('campaign','segment','template')),
  archived boolean not null default false,
  content jsonb not null check (jsonb_typeof(content)='object' and octet_length(content::text)<=55000),
  primary key(property_id,id)
);
alter table private.hl_crm_drafts enable row level security;
revoke all on private.hl_crm_drafts from public,anon,authenticated;
create index hl_crm_drafts_recent on private.hl_crm_drafts(property_id,updated_at desc);

-- Los datos de contacto quedan en la base. Un consentimiento de un perfil no levanta
-- una baja de la misma dirección en otro perfil del alojamiento.
create function private.hl_crm_audience(pid uuid, today date, zone_name text)
returns jsonb language sql stable security invoker set search_path='' as $$
with recursive profiles as materialized (
  select g.id,g.merged_into_id,g.vip_level,g.birth_date,g.status,lower(btrim(coalesce(g.email,''))) email,
    coalesce(g.preferences->'marketing','{}'::jsonb) m
  from public.hotel_guest_profiles g where g.property_id=pid
), roots(id,root_id) as (
  select id,id from profiles where merged_into_id is null
  union all
  select p.id,r.root_id from profiles p join roots r on r.id=p.merged_into_id
), reservations as materialized (
  select r.id,r.guest_profile_id gid,r.estado,r.fecha_entrada arrival,
    coalesce((r.checkout_real_at at time zone zone_name)::date,r.fecha_salida) departure,
    coalesce(r.canal_reserva,'') channel
  from public.reservas r where r.property_id=pid and not coalesce(r.no_show,false)
    and r.merged_into_id is null and r.estado in ('confirmada','alojado','finalizada','pendiente','tentativa')
    and not (r.estado='tentativa' and (r.tentative_expired_at is not null or coalesce(r.tentative_expires_at<=now(),false)))
), links as (
  select g.root_id,r.id from reservations r join roots g on g.id=r.gid
  union
  select g.root_id,u.reservation_id from public.hotel_reservation_guests u join roots g on g.id=u.guest_profile_id
   where u.property_id=pid
), visits as (
  select l.root_id,count(*) filter(where r.estado in ('finalizada','alojado')) stays,
    max(r.departure) filter(where r.estado='finalizada') last_stay,
    bool_or(r.estado='alojado') present,
    bool_or(r.arrival>=today and r.estado in ('confirmada','pendiente','tentativa')) upcoming,
    count(*) filter(where r.estado in ('finalizada','alojado') and
      r.channel ~* '(booking|airbnb|expedia|despegar|agoda|hotels\.com|hostelworld|vrbo|trivago|almundo)') ota
  from links l join reservations r using(id) group by l.root_id
), prefs as (
  select p.*,coalesce(v.stays,0) stays,v.last_stay,coalesce(v.present,false) present,
    coalesce(v.upcoming,false) upcoming,coalesce(v.ota,0) ota,
    coalesce(p.m->'email'='true'::jsonb,false) opted,
    coalesce(p.status,'') not in ('active','watch') or exists (
      select from unnest(array['do_not_contact','suppressed','email_suppressed','email_unsubscribed']) f
        where lower(coalesce(p.m->>f,'false')) <> 'false'
    ) blocked
  from profiles p left join visits v on p.id=v.root_id
), flagged as (
  select p.*,bool_or(blocked) over(partition by email) veto,
    bool_or(upcoming) over(partition by email) booked
  from prefs p
), audience as (
  select p.*,s.code,case
    when p.email !~ '^[^@[:space:]<>;,]+@[^@[:space:]<>;,]+\.[[:alpha:]]{2,}$'
      or p.email ~ '@([^@]+\.)?(guest\.booking\.com|guest\.airbnb\.com|guest\.expediapartnercentral\.com)$'
      or length(p.email)>254 then 'invalid'
    when veto then 'blocked'
    when not opted then 'permission'
    else 'ok' end reason
  from flagged p cross join lateral (values
    ('all',true),('repeat',stays>=2),('loyal',stays>=3),
    ('vip',vip_level in ('vip','signature')),('upcoming',upcoming),('inhouse',present),
    ('birthday',birth_date is not null and exists(select from generate_series(0,30) d
      where to_char(today+d,'MMDD')=to_char(birth_date,'MMDD'))),
    ('dormant',not present and not upcoming and last_stay<=today-180),
    ('ota_repeat',ota>=2),('checkout_yesterday',not present and last_stay=today-1)
  ) s(code,matched)
  where p.merged_into_id is null and s.matched
), matched as (
  select a.code||'|'||b.code as bucket,a.email,a.booked,a.reason
  from audience a join audience b on a.id=b.id
), counts as (
  select bucket,count(*) total,count(*) filter(where reason='invalid') invalid,
    count(*) filter(where reason='permission') missing,count(*) filter(where reason='blocked') blocked,
    count(*) filter(where reason='ok')-count(distinct email) filter(where reason='ok') duplicates,
    count(distinct email) filter(where reason='ok' and booked) future,
    count(distinct email) filter(where reason='ok') eligible
  from matched group by bucket
) select coalesce(jsonb_object_agg(bucket,to_jsonb(counts)-'bucket'),'{}'::jsonb) from counts
$$;
revoke all on function private.hl_crm_audience(uuid,date,text) from public,anon,authenticated;

create function private.hl_crm_campaigns(pid uuid, op text, arg jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid(); who text; cfg jsonb; allowed jsonb; zone_name text; today date;
  item private.hl_crm_drafts; payload jsonb:=arg->'content'; resource text:=arg->>'kind'; ids uuid;
  segments text[]:=array['all','repeat','loyal','vip','upcoming','inhouse','birthday','dormant','ota_repeat','checkout_yesterday'];
  identity_email text; cards jsonb;
begin
  if actor is null or not coalesce(private.hl_operational_property_access(pid)
    and private.property_has_module(pid,'core_pms') and private.property_has_module(pid,'guest_crm'),false)
    or not exists(select from public.hotel_subscriptions s where s.property_id=pid)
  then raise exception 'Sin acceso a CRM Marketing.' using errcode='42501'; end if;
  select case when p.owner_id=actor then 'owner' else pm.role end,coalesce(ps.settings,'{}'::jsonb)
    into who,cfg from public.properties p left join public.property_members pm
    on pm.property_id=p.id and pm.user_id=actor left join public.property_settings ps on ps.property_id=p.id where p.id=pid;
  allowed:=cfg->'role_permissions'->who;
  if who is null or (who not in ('owner','manager','admin') and not
    (case when jsonb_typeof(allowed)='array' then allowed ? 'growth' else who='revenue' end))
  then raise exception 'Sin permiso para CRM Marketing.' using errcode='42501'; end if;
  if op is null or op not in ('read','save','archive','restore') or jsonb_typeof(arg) is distinct from 'object'
    or octet_length(arg::text)>57000 then raise exception 'Solicitud no válida.' using errcode='22023'; end if;
  if op='read' then
    zone_name:=coalesce(nullif(cfg#>>'{preferences,timezone}',''),'America/Argentina/Buenos_Aires');
    begin today:=(now() at time zone zone_name)::date;
    exception when invalid_parameter_value then zone_name:='America/Argentina/Buenos_Aires';today:=(now() at time zone zone_name)::date; end;
    select coalesce(nullif(btrim(cfg#>>'{guest_emails,contact,email}'),''),(
      select btrim(e.contact_email) from public.hotel_booking_engines e where e.property_id=pid limit 1),'') into identity_email;
    select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'kind',d.kind,'revision',d.revision,'content',d.content,
      'updated',d.updated_at,'archived',d.archived) order by d.updated_at desc,d.id),'[]'::jsonb)
      into cards from private.hl_crm_drafts d where d.property_id=pid;
    return jsonb_build_object('items',cards,'stats',private.hl_crm_audience(pid,today,zone_name),
      'today',today,'zone',zone_name,'sender',identity_email,'checked',clock_timestamp());
  end if;

  if arg->>'id' is not null then
    ids:=(arg->>'id')::uuid;
    select * into item from private.hl_crm_drafts d where d.property_id=pid and d.id=ids for update;
    if not found or item.revision is distinct from (arg->>'revision')::uuid
      or (item.archived and op<>'restore') or (not item.archived and op='restore')
    then raise exception 'La versión cambió.' using errcode='P0002'; end if;
  elsif op<>'save' then raise exception 'Falta el identificador.' using errcode='22023';
  end if;
  if op='save' then
    if resource is null or resource not in ('campaign','segment','template')
      or (ids is not null and resource<>item.kind)
      or jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>55000
      or jsonb_typeof(payload->'name') is distinct from 'string' or coalesce(length(btrim(payload->>'name')),0) not between 1 and 100
      or (payload - array['name','type','subject','preview','sender','from','method','theme','blocks','segment','refine','exclude','timing','date','time','event','offset','link']) <> '{}'::jsonb
    then raise exception 'Revisá el borrador.' using errcode='22023'; end if;
    if exists(select 1 from jsonb_each(payload) kv where
        jsonb_typeof(kv.value)<>case when kv.key='blocks' then 'array' when kv.key='exclude' then 'boolean' else 'string' end)
      or (resource in ('campaign','segment') and not coalesce((payload->>'segment')=any(segments) and (payload->>'refine')=any(segments),false))
      or (resource='campaign' and (coalesce(payload->>'type','') not in
         ('offer','event','news','miss','other','arrival','welcome','qualified','return','ota','birthday','optin')
         or coalesce(payload->>'timing','') not in ('now','date','event')))
    then raise exception 'Revisá las opciones.' using errcode='22023'; end if;
    if resource<>'segment' then
      if jsonb_typeof(payload->'blocks') is distinct from 'array' or jsonb_array_length(payload->'blocks')>30
         or coalesce(payload->>'method','') not in ('','blocks','rich','html')
         or exists(select 1 from jsonb_array_elements(payload->'blocks') b
            where jsonb_typeof(b)<>'object' or b-array['kind','text','url']<>'{}'::jsonb
               or coalesce(b->>'kind','') not in ('title','text','button','line','html','image')
               or jsonb_typeof(b->'text') is distinct from 'string'
               or (b?'url' and jsonb_typeof(b->'url')<>'string'))
      then raise exception 'Revisá el diseño.' using errcode='22023'; end if;
    end if;
    if ids is null then
      insert into private.hl_crm_drafts(property_id,kind,author,updated_by,content)
        values(pid,resource,actor,actor,payload) returning * into item;
    else
      update private.hl_crm_drafts d set content=payload,updated_by=actor,updated_at=clock_timestamp(),revision=gen_random_uuid()
        where d.property_id=pid and d.id=ids returning * into item;
    end if;
  else
    update private.hl_crm_drafts d set archived=(op='archive'),updated_by=actor,updated_at=clock_timestamp(),revision=gen_random_uuid()
      where d.property_id=pid and d.id=ids returning * into item;
  end if;
  return jsonb_build_object('id',item.id,'kind',item.kind,'revision',item.revision,'content',item.content,
      'updated',item.updated_at,'archived',item.archived);
end $$;
create function public.hl_crm_campaigns(p_property uuid,p_action text,p_input jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select private.hl_crm_campaigns(p_property,p_action,p_input)
$$;
revoke all on function public.hl_crm_campaigns(uuid,text,jsonb),private.hl_crm_campaigns(uuid,text,jsonb) from public,anon;
grant execute on function public.hl_crm_campaigns(uuid,text,jsonb),private.hl_crm_campaigns(uuid,text,jsonb) to authenticated;
