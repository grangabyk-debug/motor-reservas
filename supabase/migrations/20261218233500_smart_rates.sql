-- Tarifas inteligentes. Sin procesos en segundo plano ni cambios en el catálogo comercial.
create table private.hl_smart_rules (
  property_id uuid primary key references public.properties(id) on delete cascade,
  rules jsonb not null, revision uuid not null default gen_random_uuid(),
  actor uuid not null, changed_at timestamptz not null default now()
);
create table private.hl_smart_decisions (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  room_type text not null, night date not null, decision text not null check(decision in ('apply','dismiss')),
  actor uuid not null, decided_at timestamptz not null default clock_timestamp(),
  before_net numeric not null, after_signature text, detail jsonb not null,
  undone_at timestamptz, undone_by uuid, superseded_at timestamptz
);
create unique index hl_smart_one_decision on private.hl_smart_decisions(property_id,night,room_type) where undone_at is null and superseded_at is null;
create index hl_smart_history on private.hl_smart_decisions(property_id,decided_at desc);
alter table private.hl_smart_rules enable row level security;
alter table private.hl_smart_decisions enable row level security;
revoke all on private.hl_smart_rules, private.hl_smart_decisions from public,anon,authenticated;

-- Use the same room assignments, individual checkout dates and pending inventory as Planning.
-- A block on an occupied room must not remove a second room from available inventory.
create function private.hl_smart_nights(
  pid uuid, first_day date, span int, today date, cfg jsonb, special jsonb, pricing jsonb
) returns table(night date, category text, net numeric, signature text, item jsonb)
language sql stable security invoker set search_path='' as $$
with days as (
  select first_day+i d from generate_series(0,span-1) i
), rooms as materialized (
  select h.id, coalesce(nullif(trim(h.tipo),''),'Habitación') typ,
    lower(coalesce(h.estado,'')) not in ('mantenimiento','fuera_servicio','fuera de servicio') usable
  from public.habitaciones h where h.property_id=pid and h.activa is not false
), bookings as materialized (
  select r.habitaciones_ids,r.habitacion_id,r.habitaciones_detalle,r.room_checkout_dates,
         r.fecha_entrada,r.fecha_salida,r.created_at,r.planning_pending_rooms
  from public.reservas r where r.property_id=pid and r.fecha_salida>=first_day and r.fecha_entrada<first_day+span
    and r.estado not in ('cancelada','finalizada','cancelled','no_show','fusionada','presupuesto','borrador','anulada','cotizacion','cotización') and not coalesce(r.no_show,false)
    and r.merged_into_id is null and not (r.estado='tentativa' and
      (r.tentative_expired_at is not null or coalesce(r.tentative_expires_at<=now(),false)))
), occupied as (
  select d,x.room_id,bool_or(public.hl_reservation_room_start_date(b.habitaciones_detalle,x.room_id,b.fecha_entrada)=d) arrival,bool_or(b.created_at>=now()-interval '7 days') recent,
         bool_or(b.created_at>=now()-interval '14 days' and b.created_at<now()-interval '7 days') prior
  from bookings b cross join lateral unnest(case when cardinality(b.habitaciones_ids)>0
    then b.habitaciones_ids else array[b.habitacion_id] end) x(room_id)
  join days on d>=public.hl_reservation_room_start_date(b.habitaciones_detalle,x.room_id,b.fecha_entrada)
    and d<public.hl_reservation_room_effective_end_date(b.habitaciones_detalle,b.room_checkout_dates,x.room_id,b.fecha_salida)
  group by d,x.room_id
), leaving as (
  select d,r.typ,count(distinct r.id) qty from bookings b
  cross join lateral unnest(case when cardinality(b.habitaciones_ids)>0 then b.habitaciones_ids else array[b.habitacion_id] end) x(room_id)
  join rooms r on r.id=x.room_id
  join days on d=public.hl_reservation_room_effective_end_date(b.habitaciones_detalle,b.room_checkout_dates,x.room_id,b.fecha_salida)
  group by 1,2
), pending as (
  select d,x->>'category' typ,count(*) qty,count(*) filter(where (x->>'start')::date=d) arrivals,count(*) filter(where b.created_at>=now()-interval '7 days') recent,
         count(*) filter(where b.created_at>=now()-interval '14 days' and b.created_at<now()-interval '7 days') prior
  from bookings b cross join lateral jsonb_array_elements(b.planning_pending_rooms) x
  join days on d>=(x->>'start')::date and d<(x->>'end')::date group by 1,2
), holds as (
  select d,lower(trim(g.room_type)) typ,sum(g.quantity) qty
  from public.hotel_group_inventory_blocks g join days on d>=g.arrival_date and d<g.departure_date
  where g.property_id=pid and lower(coalesce(g.status,'')) not in ('cancelled','canceled','released')
    and (g.release_date is null or g.release_date>=today or lower(g.status) in ('confirmed','inhouse')) group by 1,2
), blocks as (
  select distinct b.habitacion_id,d from public.bloqueos b join days on d>=b.fecha_desde and d<b.fecha_hasta
  where b.property_id=pid
), matrix as (
  select d.d,r.typ,
    count(*) filter(where (r.usable and b.habitacion_id is null) or o.room_id is not null) capacity,
    count(o.room_id) booked, count(*) filter(where o.arrival) arriving, count(*) filter(where o.recent) recent,count(*) filter(where o.prior) prior,
    min(c.price) base, count(*)<>count(c.price) missing,
    count(distinct c.price)>1 mixed, bool_or(c.stop_sell) closed,
    bool_or(c.closed_to_arrival) cta,bool_or(c.closed_to_departure) ctd,
    max(coalesce(c.min_stay,1)) min_stay,min(nullif(c.max_stay,0)) max_stay,
    md5(jsonb_agg(jsonb_build_array(r.id,c.id,c.price,c.updated_at,c.stop_sell,c.min_stay,c.max_stay,
      c.closed_to_arrival,c.closed_to_departure,c.season_name,c.notes) order by r.id)::text) sig
  from days d cross join rooms r
  left join public.hotel_rate_calendar c on c.property_id=pid and c.habitacion_id=r.id and c.stay_date=d.d
  left join occupied o on o.room_id=r.id and o.d=d.d
  left join blocks b on b.habitacion_id=r.id and b.d=d.d
  group by d.d,r.typ
), metrics as (
  select m.*, m.arriving+coalesce(p.arrivals,0) arrivals,coalesce(l.qty,0) departures,m.booked+coalesce(p.qty,0) sold,m.recent+coalesce(p.recent,0) pickup,
    m.prior+coalesce(p.prior,0) previous,coalesce(h.qty,0) held,
    greatest(0,m.capacity-m.booked-coalesce(p.qty,0)-coalesce(h.qty,0)) remaining,
    case when not m.mixed and not m.missing and m.base>0 then round(m.base*(pricing->>'final_multiplier')::numeric,2) end price,
    coalesce((cfg->'bounds'->m.typ->>'min')::numeric,0.01) floor_price,
    coalesce((cfg->'bounds'->m.typ->>'max')::numeric,999999999999) ceiling_price,
    (select e->>'name' from jsonb_array_elements(cfg->'events') e where m.d between
      (e->>'from')::date and (e->>'to')::date limit 1) local_event,
    case when (cfg->>'holidays')::boolean then left(special->>m.d::text,120) end holiday,
    extract(isodow from m.d) in (5,6) weekend, case when a.decision='apply' and a.after_signature is not null and a.after_signature<>m.sig then null else a.decision end decision
  from matrix m left join holds h on h.d=m.d and h.typ=lower(m.typ)
  left join leaving l on l.d=m.d and l.typ=m.typ
  left join pending p on p.d=m.d and p.typ=m.typ
  left join private.hl_smart_decisions a on a.property_id=pid and a.room_type=m.typ and a.night=m.d and a.undone_at is null and a.superseded_at is null
), signals as (
  select *,coalesce(100.0*sold/nullif(capacity,0),0) occ,
    pickup>previous and pickup>0 rising,
    local_event is not null or holiday is not null special_night,
    case when closed then 'closed' when missing or price is null and not mixed then 'missing'
         when mixed then 'mixed' when remaining=0 then 'full'
         when price<floor_price or price>ceiling_price then 'outside' end blocked
  from metrics
), matched as (
  select s.*,hit.rule,hit.ratio from signals s
  left join lateral (
    select j.rule, stat.ratio from jsonb_array_elements(cfg->'custom') with ordinality j(rule,ord)
    cross join lateral (
      select case when j.rule->>'scope'='each' then s.occ else
        100.0*sum(m.sold)/nullif(sum(m.capacity),0) end ratio
      from metrics m where m.d=s.d and
        (j.rule->>'scope'<>'combined' or j.rule->'types' ? m.typ)
    ) stat
    where (j.rule->>'enabled')::boolean and (j.rule->'types'='[]'::jsonb or j.rule->'types' ? s.typ)
      and s.d between coalesce((j.rule->>'from')::date,today) and coalesce((j.rule->>'to')::date,today+364)
      and s.d-today between (j.rule->>'earliest')::int and (j.rule->>'latest')::int
      and case when j.rule->>'test'='gte' then stat.ratio>=(j.rule->>'threshold')::int else stat.ratio<(j.rule->>'threshold')::int end
    order by j.ord limit 1
  ) hit on true
), proposal as (
  select *,case
    when blocked is not null or decision is not null then 0
    when rule is not null then (rule->>'change')::numeric
    when occ>=(cfg->>'high')::numeric then (cfg->>'up')::int
    when special_night then (cfg->>'eventUp')::int
    when rising and occ>=(cfg->>'low')::numeric then ceil((cfg->>'up')::numeric/2)
    when occ<(cfg->>'low')::numeric and d-today<=(cfg->>'lead')::int
      and not rising and not (weekend and (cfg->>'protect')::boolean) then -(cfg->>'down')::int
    else 0 end pct
  from matched
), priced as (
  select *,case when pct<>0 then greatest(floor_price,least(ceiling_price,rounded)) else price end target
  from proposal cross join lateral (
    select case when (rule->>'round')::int>0
      then case when pct>0 then greatest(price,round(price*(1+pct/100.0)/(rule->>'round')::int)*(rule->>'round')::int) else least(price,greatest(0.01,round(price*(1+pct/100.0)/(rule->>'round')::int)*(rule->>'round')::int)) end
      else round(price*(1+pct/100.0),2) end rounded
  ) amt
), rows as (
  select d,typ,base,sig,jsonb_build_object(
    'day',d,'type',typ,'capacity',capacity,'sold',sold,'left',case when closed then 0 else remaining end,
    'arrivals',arrivals,'departures',departures,'held',held,'pickup',pickup,'previous',previous,'occ',round(occ,1),'minStay',min_stay,'maxStay',max_stay,
    'cta',cta,'ctd',ctd,'event',local_event,'holiday',holiday,'weekend',weekend,
    'current',price,'target',target,'pct',pct,'blocked',blocked,'decision',decision,
    'limited',pct<>0 and target<>rounded,'rule',rule->>'name','ratio',round(ratio,1),
    'reason',case when rule is not null then 'rule' when pct<0 then 'late' when pct>0 and occ>=(cfg->>'high')::numeric then 'high'
         when pct>0 and special_night then 'event' when pct>0 then 'pace'
         when rising then 'rising' when weekend and (cfg->>'protect')::boolean then 'weekend' else 'hold' end,
    'stayAdvice',occ>=(cfg->>'high')::numeric and (weekend or special_night) and min_stay<2
      and coalesce(max_stay,2)>=2 and not coalesce(cta,false) and blocked is null
  ) info from priced
)
select d,typ,base,sig,info||jsonb_build_object('rev',md5(jsonb_build_array(sig,info,cfg,pricing,today)::text))
from rows order by d,typ
$$;
revoke all on function private.hl_smart_nights(uuid,date,int,date,jsonb,jsonb,jsonb) from public,anon,authenticated;

create function private.hl_smart_rates(pid uuid, op text, arg jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid(); cfg jsonb; version uuid; settings_doc jsonb; can_write boolean; has_rates boolean;
  who text; permissions jsonb; pricing jsonb; today date; first_day date; span int; tz text;
  holidays jsonb; nights jsonb; history jsonb; categories jsonb; k text; v jsonb; amount numeric;
  choice jsonb; snap record; action private.hl_smart_decisions;
  inserted int:=0; target_net numeric; submitted jsonb; saved_currency text; expected int;
begin
  if uid is null or not coalesce(private.hl_operational_property_access(pid) and private.property_has_module(pid,'revenue'),false)
     or not exists(select from public.hotel_subscriptions s where s.property_id=pid)
  then raise exception 'Tarifas inteligentes no está disponible para esta propiedad.' using errcode='42501'; end if;
  if op is null or op not in ('read','save','apply','dismiss','undo') or jsonb_typeof(arg) is distinct from 'object'
     or octet_length(arg::text)>64000 then raise exception 'Solicitud inválida.'; end if;
  select case when p.owner_id=uid then 'owner' else pm.role end,coalesce(ps.settings,'{}'::jsonb)
    into who,settings_doc from public.properties p left join public.property_members pm
    on pm.property_id=p.id and pm.user_id=uid left join public.property_settings ps on ps.property_id=p.id where p.id=pid;
  permissions:=settings_doc->'role_permissions'->who;
  if who is null or (who not in ('owner','manager','admin') and not
    (case when jsonb_typeof(permissions)='array' then permissions ? 'revenue' else who='revenue' end))
  then raise exception 'Sin acceso a Tarifas inteligentes.' using errcode='42501'; end if;
  has_rates:=who in ('owner','manager','admin') or case when jsonb_typeof(permissions)='array'
    then permissions ? 'rates' else who in ('revenue','reception','night_audit') end;
  can_write:=has_rates and private.user_has_property_role(pid,array['owner','manager','revenue']);
  if op<>'read' then
    if not coalesce(can_write,false) then raise exception 'Sin permiso para modificar tarifas.' using errcode='42501'; end if;
    perform pg_advisory_xact_lock(hashtextextended('hl_smart:'||pid::text,0));
    perform 1 from public.property_settings ps where property_id=pid for share;
  end if;
  pricing:=private.hl_property_pricing_contract(pid);
  tz:=coalesce(nullif(settings_doc#>>'{preferences,timezone}',''),'America/Argentina/Buenos_Aires');
  begin today:=(now() at time zone tz)::date;
  exception when invalid_parameter_value then tz:='America/Argentina/Buenos_Aires'; today:=(now() at time zone tz)::date; end;
  select r.rules,r.revision into cfg,version from private.hl_smart_rules r where r.property_id=pid;
  cfg:=coalesce(cfg,'{"high":75,"low":35,"up":10,"down":5,"lead":7,"eventUp":8,"protect":true,"holidays":true,"quotes":[],"custom":[],"events":[],"bounds":{}}'::jsonb);
  saved_currency:=cfg->>'currency';
  if saved_currency is distinct from pricing->>'rate_currency' then
    cfg:=cfg||jsonb_build_object('currency',pricing->>'rate_currency','bounds','{}'::jsonb,'quotes','[]'::jsonb);
    if saved_currency is not null and op in ('apply','dismiss') then raise exception 'Cambió la moneda. Revisá y guardá las reglas.'; end if;
  end if;
  select coalesce(jsonb_agg(distinct coalesce(nullif(trim(h.tipo),''),'Habitación')),'[]'::jsonb)
    into categories from public.habitaciones h where h.property_id=pid and h.activa is not false;

  if op='save' then
    if (arg->>'version')::uuid is distinct from version then raise exception 'Las reglas cambiaron. Actualizá antes de guardar.'; end if;
    cfg:=arg->'rules';
    if jsonb_typeof(cfg) is distinct from 'object' or cfg->>'currency' is distinct from pricing->>'rate_currency'
       or jsonb_typeof(cfg->'holidays') is distinct from 'boolean' or jsonb_typeof(cfg->'protect') is distinct from 'boolean'
       or jsonb_typeof(cfg->'events') is distinct from 'array' or jsonb_typeof(cfg->'bounds') is distinct from 'object'
       or cfg-array['high','low','up','down','lead','eventUp','protect','holidays','events','bounds','currency','custom','quotes']<>'{}'::jsonb
    then raise exception 'Revisá los parámetros y la moneda.'; end if;
    foreach k in array array['high','low','up','down','lead','eventUp'] loop
      if jsonb_typeof(cfg->k) is distinct from 'number' or cfg->>k !~ '^[0-9]{1,3}$' then raise exception 'Usá porcentajes y días enteros.'; end if;
      amount:=(cfg->>k)::numeric;
      if amount>(case when k in ('high','low') then 100 when k='lead' then 60 else 30 end)
      then raise exception 'Umbral, días o ajuste fuera de rango.'; end if;
    end loop;
    if (cfg->>'low')::int>=(cfg->>'high')::int then raise exception 'El umbral bajo debe ser menor al alto.'; end if;
    if jsonb_array_length(cfg->'events')>30 then raise exception 'Se admiten hasta 30 eventos.'; end if;
    for v in select value from jsonb_array_elements(cfg->'events') loop
      if jsonb_typeof(v->'name') is distinct from 'string' or length(trim(v->>'name')) not between 1 and 70
         or coalesce(v->>'from','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or coalesce(v->>'to','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
         or (v->>'to')::date-(v->>'from')::date not between 0 and 60 or v-array['name','from','to']<>'{}'::jsonb
      then raise exception 'Revisá el nombre y las noches de cada evento.'; end if;
    end loop;
    if jsonb_typeof(cfg->'quotes') is distinct from 'array' or jsonb_array_length(cfg->'quotes')>100
    then raise exception 'Se admiten hasta 100 referencias.'; end if;
    for v in select value from jsonb_array_elements(cfg->'quotes') loop
      if jsonb_typeof(v->'name') is distinct from 'string' or length(trim(v->>'name')) not between 1 and 70
        or not categories ? coalesce(v->>'type','') or jsonb_typeof(v->'price') is distinct from 'number'
        or (v->>'price')::numeric not between 0.01 and 999999999999 or (v->>'day')::date is null
      then raise exception 'Revisá cada referencia de mercado.'; end if;
    end loop;
    if jsonb_typeof(cfg->'custom') is distinct from 'array' or jsonb_array_length(cfg->'custom')>20
    then raise exception 'Se admiten hasta 20 reglas.'; end if;
    for v in select value from jsonb_array_elements(cfg->'custom') loop
      if not (v ?& array['name','threshold','test','change','types','enabled','scope','earliest','latest','round'])
         or jsonb_typeof(v->'name') is distinct from 'string' or length(trim(v->>'name')) not between 1 and 70
         or coalesce(v->>'scope','') not in ('each','hotel','combined') or coalesce(v->>'test','') not in ('gte','lt')
         or jsonb_typeof(v->'enabled') is distinct from 'boolean' or jsonb_typeof(v->'types') is distinct from 'array'
         or not categories @> (v->'types') or (v->>'scope'='combined' and jsonb_array_length(v->'types')<2)
         or coalesce(v->>'round','') not in ('0','1','10','100','1000')
         or (v->>'from' is null)<>(v->>'to' is null) or (v->>'from')::date>(v->>'to')::date
      then raise exception 'Revisá el nombre, las categorías y las fechas de la regla.'; end if;
      foreach k in array array['threshold','earliest','latest','change','round'] loop
        if jsonb_typeof(v->k) is distinct from 'number' or v->>k !~ '^-?[0-9]{1,4}$'
        then raise exception 'Usá valores enteros en cada regla.'; end if;
      end loop;
      if (v->>'threshold')::int not between 0 and 100 or (v->>'change')::int not between -30 and 30
        or (v->>'earliest')::int not between 0 and 364 or (v->>'latest')::int not between (v->>'earliest')::int and 364
      then raise exception 'Revisá los días y porcentajes de cada regla.'; end if;
    end loop;
    for k,v in select key,value from jsonb_each(cfg->'bounds') loop
      if not categories ? k or jsonb_typeof(v) is distinct from 'object' or v-array['min','max']<>'{}'::jsonb
         or jsonb_typeof(v->'min') is distinct from 'number' or jsonb_typeof(v->'max') is distinct from 'number'
         or (v->>'min')::numeric<0.01 or (v->>'max')::numeric>999999999999 or (v->>'min')::numeric>=(v->>'max')::numeric
         or (v->>'min')::numeric<>round((v->>'min')::numeric,2) or (v->>'max')::numeric<>round((v->>'max')::numeric,2)
      then raise exception 'Revisá el piso y el techo de cada categoría.'; end if;
    end loop;
    insert into private.hl_smart_rules(property_id,rules,actor) values(pid,cfg,uid)
      on conflict(property_id) do update set rules=excluded.rules,revision=gen_random_uuid(),actor=uid,changed_at=now();
    return jsonb_build_object('ok',true);
  end if;

  if op='undo' then
    select * into action from private.hl_smart_decisions where property_id=pid and id=(arg->>'id')::uuid
      and undone_at is null and superseded_at is null and night>=today for update;
    if not found then raise exception 'La decisión ya no está vigente.'; end if;
    first_day:=action.night; span:=1;
  else
    first_day:=coalesce((arg->>'start')::date,today); span:=coalesce((arg->>'days')::int,14);
    if first_day<today or span not in (7,14,30) or first_day+span>today+365 then raise exception 'Elegí noches dentro de los próximos 365 días.'; end if;
  end if;
  holidays:=coalesce(arg->'holidays','{}'::jsonb);
  if jsonb_typeof(holidays)<>'object' then raise exception 'Calendario inválido.'; end if;
  if op='read' then
    select coalesce(jsonb_agg(item order by night,category),'[]'::jsonb) into nights
      from private.hl_smart_nights(pid,first_day,span,today,cfg,holidays,pricing);
    select coalesce(jsonb_agg(to_jsonb(t) order by t.decided_at desc),'[]'::jsonb) into history from (
      select id,decision,decided_at,undone_at,superseded_at,detail,actor=uid as mine from private.hl_smart_decisions
      where property_id=pid and night>=first_day and night<first_day+span order by decided_at desc limit 300
    ) t;
    return jsonb_build_object('rows',nights,'history',history,'today',today,'start',first_day,'days',span,
      'categories',categories,'rules',cfg,'version',version,'timezone',tz,'canWrite',can_write,'hasRates',has_rates,
      'currencyChanged',saved_currency is not null and saved_currency<>pricing->>'rate_currency');
  end if;

  if op='undo' then submitted:=jsonb_build_array(jsonb_build_object('type',action.room_type,'day',action.night));
  else submitted:=arg->'items'; end if;
  if jsonb_typeof(submitted) is distinct from 'array' or jsonb_array_length(submitted) not between 1 and 60
  then raise exception 'Seleccioná de 1 a 60 propuestas.'; end if;
  -- Serialize conflicting calendar edits. Recompute after locks, never accept a price from the browser.
  perform 1 from public.habitaciones h where h.property_id=pid and h.activa is not false order by id for share;
  perform 1 from public.hotel_rate_calendar c join public.habitaciones h on c.habitacion_id=h.id and h.property_id=pid
    join jsonb_array_elements(submitted) s on c.stay_date=(s->>'day')::date
      and coalesce(nullif(trim(h.tipo),''),'Habitación')=s->>'type'
    where c.property_id=pid and c.stay_date>=first_day and c.stay_date<first_day+span order by c.id for update of c;
  for snap in select * from private.hl_smart_nights(pid,first_day,span,today,cfg,holidays,pricing) n
    where exists(select from jsonb_array_elements(submitted) s where n.night=(s->>'day')::date and n.category=s->>'type')
  loop
    if op='undo' then
      if action.decision='apply' then
        if action.after_signature is distinct from snap.signature or action.detail->'pricing' is distinct from pricing
          then raise exception 'Cambió el calendario o la configuración fiscal. No se sobrescribió el precio.'; end if;
        target_net:=action.before_net;
      else target_net:=null; end if;
    else
      select value into choice from jsonb_array_elements(submitted) s where snap.night=(s->>'day')::date and snap.category=s->>'type';
      if op='apply' and choice ? 'manual' then
        amount:=(choice->>'manual')::numeric;
        if jsonb_typeof(choice->'manual') is distinct from 'number' or amount<>round(amount,2)
          or amount<coalesce((cfg->'bounds'->snap.category->>'min')::numeric,0.01)
          or amount>coalesce((cfg->'bounds'->snap.category->>'max')::numeric,999999999999)
        then raise exception 'El precio manual debe respetar los límites.'; end if;
        snap.item:=snap.item||jsonb_build_object('target',amount,'reason','manual','pct',null,'limited',false);
      end if;
      if snap.item->>'rev' is distinct from choice->>'rev' or snap.item->>'decision' is not null or snap.item->>'blocked' is not null
         or (snap.item->>'target')::numeric is not distinct from (snap.item->>'current')::numeric
      then raise exception 'Cambió la propuesta o dejó de estar disponible. Actualizá y revisá de nuevo.'; end if;
      target_net:=case when op='apply' then round((snap.item->>'target')::numeric/(pricing->>'final_multiplier')::numeric,6) end;
      if op='apply' and (target_net is null or target_net<=0 or round(target_net*(pricing->>'final_multiplier')::numeric,2)<>(snap.item->>'target')::numeric)
      then raise exception 'No se pudo representar el precio final.'; end if;
    end if;
    if target_net is not null then
      update public.hotel_rate_calendar c set price=target_net,updated_at=clock_timestamp()
        from public.habitaciones h where h.property_id=pid and c.property_id=pid and c.habitacion_id=h.id
        and h.activa is not false and coalesce(nullif(trim(h.tipo),''),'Habitación')=snap.category and c.stay_date=snap.night;
      get diagnostics expected=row_count;
      if expected=0 then raise exception 'No hay tarifas para actualizar.'; end if;
    end if;
    if op='undo' then
      update private.hl_smart_decisions set undone_at=clock_timestamp(),undone_by=uid where id=action.id and property_id=pid;
    else
      update private.hl_smart_decisions set superseded_at=clock_timestamp() where property_id=pid and room_type=snap.category
        and night=snap.night and decision='apply' and undone_at is null and superseded_at is null and after_signature<>snap.signature;
      insert into private.hl_smart_decisions(property_id,room_type,night,decision,actor,before_net,detail)
        values(pid,snap.category,snap.night,op,uid,snap.net,snap.item||jsonb_build_object('pricing',pricing));
    end if;
    inserted:=inserted+1;
  end loop;
  if inserted<>jsonb_array_length(submitted) then raise exception 'La selección cambió o contiene fechas repetidas.'; end if;
  if op='apply' then
    update private.hl_smart_decisions a set after_signature=n.signature
      from private.hl_smart_nights(pid,first_day,span,today,cfg,holidays,pricing) n
      where a.property_id=pid and a.decision='apply' and a.undone_at is null and a.after_signature is null
        and a.room_type=n.category and a.night=n.night and n.item->'current'=a.detail->'target';
    get diagnostics expected=row_count;
    if expected<>inserted then raise exception 'No se logró verificar el importe final.'; end if;
  end if;
  return jsonb_build_object('ok',true,'count',inserted);
end $$;
revoke all on function private.hl_smart_rates(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function private.hl_smart_rates(uuid,text,jsonb) to authenticated;
create function public.hl_smart_rates(p_property uuid,p_action text,p_input jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select private.hl_smart_rates(p_property,p_action,p_input)
$$;
revoke all on function public.hl_smart_rates(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.hl_smart_rates(uuid,text,jsonb) to authenticated;
