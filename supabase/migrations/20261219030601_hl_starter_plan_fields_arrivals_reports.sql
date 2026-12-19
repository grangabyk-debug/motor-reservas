-- Per-night ceilings belong to the plan. A missing key inherits its regular quota.
alter table public.hotel_direct_rate_plans add column quota_calendar jsonb not null default '{}'::jsonb,
 add column desk_version bigint not null default 1;

create table public.hl_plan_changes (
 id uuid primary key default gen_random_uuid(),
 property_id uuid not null references public.properties on delete cascade,
 plan_id uuid not null, plan_name text not null, changed_at timestamptz not null default now(),
 actor uuid default auth.uid(), changes jsonb not null
);
create index hl_plan_changes_timeline on public.hl_plan_changes(property_id,changed_at desc);
alter table public.hl_plan_changes enable row level security;
revoke all on public.hl_plan_changes from public,anon,authenticated;
grant select on public.hl_plan_changes to authenticated;
create policy plan_history_read on public.hl_plan_changes for select to authenticated
 using (private.hl_operational_property_role(property_id,array['owner','manager','revenue']));

create function private.hl_plan_version_check() returns trigger language plpgsql set search_path='' as $$
declare k text; v jsonb; n int:=0;
begin
 if tg_op='UPDATE' then
  if old.property_id<>new.property_id or old.id<>new.id then raise exception 'El plan pertenece a otra propiedad.';end if;
  new.desk_version:=old.desk_version+1;
 else new.desk_version:=1;end if;
 if jsonb_typeof(new.quota_calendar)<>'object' then raise exception 'Calendario de cupos inválido.';end if;
 for k,v in select key,value from jsonb_each(new.quota_calendar) loop
  n:=n+1;
  if n>3660 or k !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or k::date::text<>k
   or jsonb_typeof(v)<>'number' or v::text !~ '^[0-9]{1,5}$' or v::int>10000
  then raise exception 'Revisá las fechas y los cupos de cada noche.';end if;
 end loop;
 return new;
end $$;
revoke all on function private.hl_plan_version_check() from public,anon,authenticated;
create trigger hl_plan_version_check before insert or update on public.hotel_direct_rate_plans for each row execute function private.hl_plan_version_check();

create function private.hl_track_plan_dates() returns trigger language plpgsql security definer set search_path='' as $$
declare info jsonb:='{}'; delta jsonb;
begin
 if new.quota_calendar is distinct from old.quota_calendar then
  select jsonb_object_agg(day,jsonb_build_array(old.quota_calendar->day,new.quota_calendar->day)) into delta
  from (select jsonb_object_keys(old.quota_calendar||new.quota_calendar) as day) d
  where old.quota_calendar->day is distinct from new.quota_calendar->day;
  info:=info||jsonb_build_object('quota',delta);
 end if;
 if new.closed_dates is distinct from old.closed_dates then
  info:=info||jsonb_build_object('closed',array(select unnest(new.closed_dates) except select unnest(old.closed_dates)),
    'opened',array(select unnest(old.closed_dates) except select unnest(new.closed_dates)));
 end if;
 if new.daily_quota is distinct from old.daily_quota then info:=info||jsonb_build_object('regular',jsonb_build_array(old.daily_quota,new.daily_quota));end if;
 if (new.price_mode,new.value,new.currency) is distinct from (old.price_mode,old.value,old.currency) then
  info:=info||jsonb_build_object('price',jsonb_build_array(jsonb_build_array(old.price_mode,old.value,old.currency),jsonb_build_array(new.price_mode,new.value,new.currency)));
 end if;
 if info<>'{}'::jsonb then
  insert into public.hl_plan_changes(property_id,plan_id,plan_name,changes) values(new.property_id,new.id,new.name,info);
 end if;
 return null;
end $$;
revoke all on function private.hl_track_plan_dates() from public,anon,authenticated;
create trigger hl_track_plan_dates after update on public.hotel_direct_rate_plans for each row execute function private.hl_track_plan_dates();

create function public.hl_change_plan_batch(pid uuid,targets jsonb,nights date[],operation text,amount numeric)
returns integer language plpgsql security invoker set search_path='' as $$
declare item jsonb; p public.hotel_direct_rate_plans; updated int:=0; patch jsonb; operational date;
begin
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(pid,array['owner','manager','revenue']),false)
 then raise exception 'No podés editar estos planes.' using errcode='42501';end if;
 if jsonb_typeof(targets) is distinct from 'array' or jsonb_array_length(targets) not between 1 and 50
  or (select count(distinct x->>'id') from jsonb_array_elements(targets) x)<>jsonb_array_length(targets)
  or not coalesce(operation in ('limit','inherit','close','open','percent'),false)
  or (operation='limit' and (amount is null or amount<>trunc(amount) or amount not between 0 and 10000))
  or (operation='percent' and (amount is null or amount<=-100 or amount>500 or amount<>round(amount,2) or cardinality(nights)<>0))
 then raise exception 'Revisá los planes y el cambio elegido.';end if;
 operational:=public.hl_operational_date(pid);
 if operation<>'percent' and (coalesce(cardinality(nights),0) not between 1 and 366
   or (select count(distinct d) from unnest(nights) d)<>cardinality(nights)
   or exists(select from unnest(nights) d where d<operational or not isfinite(d)))
 then raise exception 'Elegí entre 1 y 366 noches futuras o de hoy.';end if;
 if operation='limit' then select jsonb_object_agg(d::text,amount::int) into patch from unnest(nights) d;end if;
 for item in select value from jsonb_array_elements(targets) order by value->>'id' loop
  select * into p from public.hotel_direct_rate_plans where id=(item->>'id')::uuid and property_id=pid for update;
  if not found or p.desk_version is distinct from (item->>'version')::bigint then
   raise exception 'Cambió un plan. Actualizá los datos y repetí la vista previa.';end if;
  if operation='percent' and (p.price_mode<>'percent' or p.valid_to<operational)
   or exists(select from unnest(nights) d where d not between p.valid_from and p.valid_to)
  then raise exception 'Revisá la vigencia o el tipo de los planes seleccionados.';end if;
  update public.hotel_direct_rate_plans set
   quota_calendar=case operation when 'limit' then p.quota_calendar||patch when 'inherit' then p.quota_calendar-array(select d::text from unnest(nights) d) else p.quota_calendar end,
   closed_dates=case operation when 'close' then array(select distinct d from unnest(p.closed_dates||nights) d order by d)
    when 'open' then array(select d from unnest(p.closed_dates) d where not (d=any(nights)) order by d) else p.closed_dates end,
   value=case when operation='percent' then amount else p.value end
   where id=p.id and property_id=pid and desk_version=p.desk_version;
  if not found then raise exception 'No se modificó el plan. Revisá tus permisos.';end if;
  updated:=updated+1;
 end loop;
 return updated;
end $$;
revoke all on function public.hl_change_plan_batch(uuid,jsonb,date[],text,numeric) from public,anon,authenticated;
grant execute on function public.hl_change_plan_batch(uuid,jsonb,date[],text,numeric) to authenticated;
CREATE OR REPLACE FUNCTION private.hl_plan_quota_remaining(p hotel_direct_rate_plans, p_in date, p_out date)
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
select coalesce(min(case when lim.cap is null then 10000 else greatest(0,lim.cap-used.n)::int end),0)
from generate_series(p_in::timestamp,(p_out-1)::timestamp,interval '1 day') d(day)
cross join lateral (select coalesce((p.quota_calendar->>(d.day::date::text))::int,p.daily_quota) cap) lim
cross join lateral (select count(*) n from public.reservas r cross join lateral jsonb_array_elements(r.habitaciones_detalle) line
 where lim.cap>0 and r.property_id=p.property_id and coalesce(r.estado,'') not in ('cancelada','fusionada') and not coalesce(r.no_show,false)
 and r.fecha_entrada<=d.day::date and r.fecha_salida>d.day::date
 and line->'direct_rate_plan_snapshot'->>'id'=p.id::text and r.habitaciones_detalle @> jsonb_build_array(jsonb_build_object('direct_rate_plan_snapshot',jsonb_build_object('id',p.id)))
 and public.hl_reservation_room_start_date(r.habitaciones_detalle,coalesce((line->>'habitacion_id')::bigint,r.habitacion_id),r.fecha_entrada)<=d.day::date
 and public.hl_reservation_room_effective_end_date(r.habitaciones_detalle,r.room_checkout_dates,coalesce((line->>'habitacion_id')::bigint,r.habitacion_id),r.fecha_salida)>d.day::date) used
$function$;
CREATE OR REPLACE FUNCTION private.hl_contract_quote(v reservas, rid bigint, a date, b date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare d jsonb; plan public.hotel_direct_rate_plans; pax int; kids int; q jsonb; cat text; n int:=b-a; extension boolean; net numeric; amount numeric; night_rows jsonb; planid uuid;
begin
 if jsonb_array_length(v.habitaciones_detalle)<>1 or v.voucher_id is not null or coalesce(v.tipo_estadia,'overnight')<>'overnight' then return null;end if;
 d:=v.habitaciones_detalle->0;
 planid:=(d#>>'{direct_rate_plan_snapshot,id}')::uuid;
 if planid is null and coalesce(d->>'tarifa_fuente','')='manual' then return null;end if;
 pax:=coalesce((d->>'huespedes')::int,v.cantidad_huespedes)-coalesce((d->>'shared_children')::int,0);
 kids:=coalesce((d->>'menores')::int,0)-coalesce((d->>'shared_children')::int,0);
 if n not between 1 and 365 or pax<1 then return null;end if;
 select trim(tipo) into cat from public.habitaciones where id=rid and property_id=v.property_id and activa and capacidad>=pax;
 if not found then raise exception 'La habitación no admite la cantidad de plazas solicitada.';end if;
 extension:=rid=v.habitacion_id and a=v.fecha_entrada and b>v.fecha_salida;
 if planid is not null then
  select * into strict plan from public.hotel_direct_rate_plans where id=planid and property_id=v.property_id;
  if plan.cancellation_policy_id is not null and plan.cancellation_policy_id is distinct from v.cancellation_policy_id or plan.board_basis<>coalesce(d#>>'{direct_rate_plan_snapshot,board_basis}','unspecified') or plan.package_items<>coalesce(d#>'{direct_rate_plan_snapshot,package_items}','[]') then raise exception 'Cambiaron las condiciones del paquete. Revisá el plan contratado.';end if;
  if (plan.daily_quota is not null or plan.quota_calendar<>'{}'::jsonb) and exists(select from generate_series(0,n-1) i where (a+i<v.fecha_entrada or a+i>=v.fecha_salida) and private.hl_plan_quota_remaining(plan,a+i,a+i+1)<1) then raise exception 'No hay cupo del plan para las nuevas noches.';end if;
  plan.daily_quota:=null;plan.quota_calendar:='{}';
  if a=v.fecha_entrada then plan.min_advance:=least(0,a-current_date);plan.max_advance:=greatest(365,a-current_date);end if;
  q:=private.hl_plan_room_quote(plan,rid,a,b,pax,v.moneda,plan.promo_code);
  if q is null then raise exception 'El plan contratado no admite estas fechas, categoría o restricciones.';end if;
 end if;
 q:=private.hl_occupancy_quote(v.property_id,rid,a,b,pax,kids,v.moneda,q);
 if q is null and not(d ? 'occupancy_fee') then return null;end if;
 if q is null then
  select jsonb_build_object('net_total',sum(price),'base_total',sum(price),'base_average',avg(price),'average',avg(price),'nightly',jsonb_agg(jsonb_build_object('fecha',stay_date,'tarifa_neta',price,'fuente',rate_source) order by stay_date)) into q from private.hl_calendar_room_nightly_pricing(v.property_id,rid,a,b) having count(price)=n;
  if q is null then raise exception 'Faltan precios de calendario para el cambio.';end if;
 end if;
 if extension then
  select sum((x->>'tarifa_neta')::numeric) into amount from jsonb_array_elements(q->'nightly') x where (x->>'fecha')::date>=v.fecha_salida;
  net:=round((d->>'tarifa_noche')::numeric*(v.fecha_salida-a)+amount,2);
  select jsonb_agg(x order by x->>'fecha') into night_rows from (
    select x from jsonb_array_elements(d->'tarifas_por_noche') x where (x->>'fecha')::date<v.fecha_salida
    union all select x from jsonb_array_elements(q->'nightly') x where (x->>'fecha')::date>=v.fecha_salida
  ) all_days;
  if jsonb_array_length(night_rows)<>n then night_rows:=null;end if;
  q:=q||jsonb_build_object('net_total',net,'average',round(net/n,6),'extra',round(amount,2),'nightly',night_rows);
 end if;
 return q;
end $function$;
-- Independent definitions per hotel. Archive definitions without erasing values.
create table public.hl_desk_fields (
 id uuid primary key default gen_random_uuid(),
 property_id uuid not null references public.properties on delete cascade,
 scope text not null check(scope in ('reservation','guest')),
 kind text not null check(kind in ('text','date','number','choice','yesno')),
 label text not null check(length(btrim(label)) between 1 and 65),
 options text[] not null default '{}', printable boolean not null default false,
 active boolean not null default true, revision bigint not null default 1,
 unique(property_id,id,scope)
);
create unique index hl_desk_field_label on public.hl_desk_fields(property_id,scope,lower(btrim(label))) where active;
create table public.hl_desk_answers (
 id uuid primary key default gen_random_uuid(),
 property_id uuid not null references public.properties on delete cascade,
 field_id uuid not null,scope text not null,
 reservation_id bigint references public.reservas(id) on delete cascade,
 guest_id uuid references public.hotel_guest_profiles(id) on delete cascade,
 value text not null check(length(value)<=240), revision bigint not null default 1,
 updated_at timestamptz not null default now(), updated_by uuid default auth.uid(),
 foreign key(property_id,field_id,scope) references public.hl_desk_fields(property_id,id,scope) on delete cascade,
 check((scope='reservation' and reservation_id is not null and guest_id is null)
    or (scope='guest' and guest_id is not null and reservation_id is null)),
 unique(property_id,reservation_id,field_id), unique(property_id,guest_id,field_id)
);
create index hl_desk_res on public.hl_desk_answers(reservation_id);
create index hl_desk_guest on public.hl_desk_answers(guest_id);
create index hl_desk_field_answers on public.hl_desk_answers(property_id,field_id,scope);
create table public.hl_arrival_forms (
 id uuid primary key default gen_random_uuid(),
 property_id uuid not null references public.properties on delete cascade,
 name text not null check(length(btrim(name)) between 1 and 65),
 heading text not null check(length(btrim(heading)) between 1 and 110),
 terms text not null default '' check(length(terms)<=3000),
 signature text not null check(length(btrim(signature)) between 1 and 70),
 companions boolean not null default true,documents boolean not null default false,
 contact boolean not null default false,custom_fields boolean not null default false,
 active boolean not null default true,revision bigint not null default 1
);
create unique index hl_form_name on public.hl_arrival_forms(property_id,lower(btrim(name))) where active;
create index hl_form_property on public.hl_arrival_forms(property_id);

create function private.hl_reception_write_guard() returns trigger language plpgsql set search_path='' as $$
declare f public.hl_desk_fields;
begin
 if tg_op='UPDATE' then
  if old.id<>new.id or old.property_id<>new.property_id then raise exception 'No se puede cambiar el alojamiento.';end if;
  new.revision:=old.revision+1;
 else new.revision:=1;end if;
 if tg_table_name='hl_desk_fields' then
  new.label:=btrim(new.label);
  if tg_op='UPDATE' and (new.scope,new.kind,new.options) is distinct from (old.scope,old.kind,old.options)
   then raise exception 'Archivá el campo y creá uno nuevo para cambiar el tipo.';end if;
  if new.kind='choice' then
   if cardinality(new.options) not between 2 and 20 or array_ndims(new.options)<>1
    or exists(select from unnest(new.options) o where o is null or length(trim(o)) not between 1 and 60 or o<>trim(o))
    or (select count(distinct lower(o)) from unnest(new.options) o)<>cardinality(new.options)
    then raise exception 'Usá de 2 a 20 opciones distintas.';end if;
  elsif cardinality(new.options)>0 then raise exception 'El tipo de campo no admite opciones.';end if;
 elsif tg_table_name='hl_desk_answers' then
  if tg_op='UPDATE' and (new.field_id,new.scope,new.reservation_id,new.guest_id) is distinct from (old.field_id,old.scope,old.reservation_id,old.guest_id)
   then raise exception 'No se puede reasignar una respuesta.';end if;
  select * into f from public.hl_desk_fields where property_id=new.property_id and id=new.field_id and scope=new.scope and active;
  if not found or (new.scope='reservation' and not exists(select from public.reservas where property_id=new.property_id and id=new.reservation_id and merged_into_id is null))
    or (new.scope='guest' and not exists(select from public.hotel_guest_profiles where property_id=new.property_id and id=new.guest_id and merged_into_id is null))
   then raise exception 'La ficha o el campo dejó de estar disponible.';end if;
  new.value:=btrim(new.value);new.updated_by:=auth.uid();new.updated_at:=now();
  if new.value<>'' then
   if (f.kind='date' and new.value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
    or (f.kind='number' and new.value !~ '^-?[0-9]{1,12}([.][0-9]{1,4})?$')
    or (f.kind='yesno' and new.value not in ('Sí','No'))
    or (f.kind='choice' and not(new.value=any(f.options))) then raise exception 'Valor inválido para el campo %.',f.label;end if;
   if f.kind='date' then perform new.value::date;end if;
  end if;
 end if;
 return new;
end $$;
revoke all on function private.hl_reception_write_guard() from public,anon,authenticated;
create trigger hl_desk_definition_guard before insert or update on public.hl_desk_fields for each row execute function private.hl_reception_write_guard();
create trigger hl_desk_value_guard before insert or update on public.hl_desk_answers for each row execute function private.hl_reception_write_guard();
create trigger hl_arrival_version before insert or update on public.hl_arrival_forms for each row execute function private.hl_reception_write_guard();

create function public.hl_save_desk_answers(pid uuid,entity text,ref text,entries jsonb)
returns integer language plpgsql security invoker set search_path='' as $$
declare entry jsonb; n int:=0; rid bigint; gid uuid;
begin
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(pid,array['owner','manager','reception','night_audit','admin']),false)
 then raise exception 'Sin permiso para editar la ficha.' using errcode='42501';end if;
 if jsonb_typeof(entries) is distinct from 'array' or jsonb_array_length(entries) not between 1 and 100
  or (select count(distinct x->>'field_id') from jsonb_array_elements(entries) x)<>jsonb_array_length(entries)
 then raise exception 'Revisá los campos que querés guardar.';end if;
 if entity='reservation' then rid:=ref::bigint;
 elsif entity='guest' then gid:=ref::uuid;
 else raise exception 'Revisá la ficha.';end if;
 for entry in select value from jsonb_array_elements(entries) order by value->>'field_id' loop
  if (entry->>'revision')::bigint=0 then
   insert into public.hl_desk_answers(property_id,field_id,scope,reservation_id,guest_id,value)
    values(pid,(entry->>'field_id')::uuid,entity,rid,gid,entry->>'value');
  else
   update public.hl_desk_answers set value=entry->>'value'
   where property_id=pid and field_id=(entry->>'field_id')::uuid and scope=entity and revision=(entry->>'revision')::bigint
    and reservation_id is not distinct from rid and guest_id is not distinct from gid;
   if not found then raise exception 'La ficha cambió. Actualizá antes de guardar.';end if;
  end if;
  n:=n+1;
 end loop;
 return n;
exception when unique_violation then raise exception 'Otra persona completó el campo. Actualizá la ficha.';
end $$;
revoke all on function public.hl_save_desk_answers(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.hl_save_desk_answers(uuid,text,text,jsonb) to authenticated;
-- Local schedules only. No SMTP, HTTP requests, service keys or background jobs.
create table public.hl_report_schedules (
 id uuid primary key default gen_random_uuid(),
 property_id uuid not null references public.properties on delete cascade,
 report text not null check(report in ('arrivals','departures','in_house','activity')),
 cadence text not null check(cadence in ('daily','weekly','monthly')),
 weekday smallint not null default 1 check(weekday between 1 and 7),
 hour_local time not null check(hour_local<'24:00' and extract(second from hour_local)=0),
 zone text not null check(length(zone)<=100),
 audience text not null check(audience in ('owner','manager','admin','reception','night_audit')),
 destination text not null check(destination in ('inbox','email')),
 address text not null default '' check(length(address)<=254),
 active boolean not null default true, revision bigint not null default 1,
 configured_at timestamptz not null default now(),
 check((destination='inbox' and address='') or (destination='email' and address~'^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$')),
 unique(property_id,id)
);
create unique index hl_report_schedules_match on public.hl_report_schedules
 (property_id,report,cadence,weekday,hour_local,zone,audience,destination,lower(address)) where active;
create table private.hl_report_runs(
 property_id uuid not null,schedule_id uuid not null,scheduled_at timestamptz not null,
 prepared_at timestamptz not null default now(),business_day date not null,report text not null,
 destination text not null,audience text not null,summary jsonb not null,
 primary key(property_id,schedule_id,scheduled_at),
 foreign key(property_id,schedule_id) references public.hl_report_schedules(property_id,id) on delete cascade
);
create index hl_report_runs_recent on private.hl_report_runs(property_id,scheduled_at desc);
alter table private.hl_report_runs enable row level security;
revoke all on private.hl_report_runs from public,anon,authenticated;

create function private.hl_schedule_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if (old.id,old.property_id) is distinct from (new.id,new.property_id) then raise exception 'No se puede cambiar de propiedad.';end if;
  new.revision:=old.revision+1;
 else new.revision:=1;end if;
 if new.cadence<>'weekly' then new.weekday:=1;end if;
 if not exists(select from pg_catalog.pg_timezone_names where name=new.zone) then raise exception 'Revisá la zona horaria del alojamiento.';end if;
 new.configured_at:=now();
 return new;
end $$;
revoke all on function private.hl_schedule_guard() from public,anon,authenticated;
create trigger hl_schedule_guard before insert or update on public.hl_report_schedules for each row execute function private.hl_schedule_guard();

-- On access, materialize at most the latest due summary per rule, never a backlog.
create function private.hl_report_inbox(pid uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.hl_report_schedules; local_day date; due timestamptz; upcoming timestamptz; board jsonb:='[]'; history jsonb;
 mgr boolean; payload jsonb; service_day date;
begin
 mgr:=coalesce(private.hl_operational_property_role(pid,array['owner','manager','admin']),false);
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(pid,array['owner','manager','admin','night_audit','reception']),false)
 then raise exception 'Sin acceso a los informes.' using errcode='42501';end if;
 for s in select * from public.hl_report_schedules a where a.property_id=pid and (mgr or a.active)
   and (mgr or (a.destination='inbox' and private.user_has_property_role(pid,array[a.audience]))) order by id for share loop
  upcoming:=null;
  if s.active then
   local_day:=(now() at time zone s.zone)::date;
   select max(t) filter(where t<=now()),min(t) filter(where t>now()) into due,upcoming
    from (select ((local_day+i)+s.hour_local) at time zone s.zone t from generate_series(-32,32) i where
      s.cadence='daily' or (s.cadence='weekly' and extract(isodow from local_day+i)=s.weekday) or
      (s.cadence='monthly' and extract(day from local_day+i)=1)) slots;
   if due>=s.configured_at and not exists(select from private.hl_report_runs r where r.property_id=pid and r.schedule_id=s.id and r.scheduled_at=due) then
    service_day:=(due at time zone s.zone)::date;
    select jsonb_build_object('reservations',count(*),'guests',coalesce(sum(cantidad_huespedes),0),
     'pending',count(*) filter(where jsonb_array_length(planning_pending_rooms)>0))
     into payload from public.reservas r where r.property_id=pid and r.merged_into_id is null and not coalesce(r.no_show,false)
      and r.estado not in ('cancelada','cancelled','fusionada','anulada','anulado') and case s.report
       when 'arrivals' then r.fecha_entrada=service_day when 'departures' then r.fecha_salida=service_day
       when 'in_house' then r.fecha_entrada<=service_day and r.fecha_salida>service_day
       when 'activity' then (r.created_at at time zone s.zone)::date=service_day-1 end;
    insert into private.hl_report_runs(property_id,schedule_id,scheduled_at,business_day,report,destination,audience,summary)
     values(pid,s.id,due,case when s.report='activity' then service_day-1 else service_day end,s.report,s.destination,s.audience,payload)
     on conflict do nothing;
   end if;
  end if;
  board:=board||jsonb_build_array(jsonb_build_object('id',s.id,'next',upcoming,'report',s.report,'zone',s.zone,'audience',s.audience,
   'last',(select r.prepared_at from private.hl_report_runs r where r.property_id=pid and r.schedule_id=s.id
     and r.report=s.report and r.audience=s.audience and r.destination=s.destination order by r.scheduled_at desc limit 1)));
 end loop;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.scheduled_at desc),'[]'::jsonb) into history from
  (select schedule_id,scheduled_at,prepared_at,business_day,report,destination,audience,summary from private.hl_report_runs r
   where r.property_id=pid and (mgr or (r.destination='inbox' and private.user_has_property_role(pid,array[r.audience])))
   order by r.scheduled_at desc limit 100) q;
 return jsonb_build_object('plans',board,'runs',history);
end $$;
create function public.hl_report_inbox(pid uuid) returns jsonb language sql security invoker set search_path='' as $$select private.hl_report_inbox(pid)$$;
revoke all on function private.hl_report_inbox(uuid),public.hl_report_inbox(uuid) from public,anon,authenticated;
grant execute on function private.hl_report_inbox(uuid),public.hl_report_inbox(uuid) to authenticated;
alter table public.hl_desk_fields enable row level security;
revoke all on public.hl_desk_fields from public,anon,authenticated;
grant select,insert,update on public.hl_desk_fields to authenticated;
create policy desk_read on public.hl_desk_fields for select to authenticated using (private.hl_operational_property_role(property_id,array['owner','manager','reception','night_audit','admin']));
create policy desk_add on public.hl_desk_fields for insert to authenticated with check (private.hl_operational_property_role(property_id,array['owner','manager']));
create policy desk_edit on public.hl_desk_fields for update to authenticated using (private.hl_operational_property_role(property_id,array['owner','manager'])) with check (private.hl_operational_property_role(property_id,array['owner','manager']));
alter table public.hl_desk_answers enable row level security;
revoke all on public.hl_desk_answers from public,anon,authenticated;
grant select,insert,update on public.hl_desk_answers to authenticated;
create policy answers_read on public.hl_desk_answers for select to authenticated using (private.hl_operational_property_role(property_id,array['owner','manager','reception','night_audit','admin']));
create policy answers_add on public.hl_desk_answers for insert to authenticated with check ((private.hl_operational_property_role(property_id,array['owner','manager','reception','night_audit','admin']) and (scope='reservation' or private.user_has_property_role(property_id,array['owner','manager','reception','night_audit']))));
create policy answers_edit on public.hl_desk_answers for update to authenticated using ((private.hl_operational_property_role(property_id,array['owner','manager','reception','night_audit','admin']) and (scope='reservation' or private.user_has_property_role(property_id,array['owner','manager','reception','night_audit'])))) with check ((private.hl_operational_property_role(property_id,array['owner','manager','reception','night_audit','admin']) and (scope='reservation' or private.user_has_property_role(property_id,array['owner','manager','reception','night_audit']))));
alter table public.hl_arrival_forms enable row level security;
revoke all on public.hl_arrival_forms from public,anon,authenticated;
grant select,insert,update on public.hl_arrival_forms to authenticated;
create policy forms_read on public.hl_arrival_forms for select to authenticated using (private.hl_operational_property_role(property_id,array['owner','manager','reception','night_audit','admin']));
create policy forms_add on public.hl_arrival_forms for insert to authenticated with check (private.hl_operational_property_role(property_id,array['owner','manager']));
create policy forms_edit on public.hl_arrival_forms for update to authenticated using (private.hl_operational_property_role(property_id,array['owner','manager'])) with check (private.hl_operational_property_role(property_id,array['owner','manager']));
alter table public.hl_report_schedules enable row level security;
revoke all on public.hl_report_schedules from public,anon,authenticated;
grant select,insert,update on public.hl_report_schedules to authenticated;
create policy schedules_read on public.hl_report_schedules for select to authenticated using (private.hl_operational_property_role(property_id,array['owner','manager','admin']));
create policy schedules_add on public.hl_report_schedules for insert to authenticated with check (private.hl_operational_property_role(property_id,array['owner','manager','admin']));
create policy schedules_edit on public.hl_report_schedules for update to authenticated using (private.hl_operational_property_role(property_id,array['owner','manager','admin'])) with check (private.hl_operational_property_role(property_id,array['owner','manager','admin']));
