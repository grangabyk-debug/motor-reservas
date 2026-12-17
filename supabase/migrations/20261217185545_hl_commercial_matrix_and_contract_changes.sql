alter table public.hotel_rate_calendar add column season_name text check(length(season_name)<=80);
grant select(season_name),update(season_name),insert(season_name) on public.hotel_rate_calendar to authenticated;
alter table public.hotel_direct_rate_plans add column package_items jsonb not null default '[]' check(jsonb_typeof(package_items)='array' and jsonb_array_length(package_items)<=30),add column protect_meals boolean not null default false,add column closed_dates date[] not null default '{}';
grant select(package_items,protect_meals,closed_dates),insert(package_items,protect_meals,closed_dates),update(package_items,protect_meals,closed_dates) on public.hotel_direct_rate_plans to authenticated;
create table public.hl_rate_periods(
 id uuid primary key default gen_random_uuid(),property_id uuid not null references public.properties on delete cascade,
 category text not null check(length(trim(category))>0),label text not null check(length(trim(label)) between 1 and 80),valid_from date not null,valid_to date not null check(valid_to>=valid_from),currency text not null check(currency in ('USD','ARS')),
 adults_included integer not null check(adults_included between 0 and 100),children_included integer not null check(children_included between 0 and 100),adult_net numeric(16,6) not null check(adult_net>=0),child_net numeric(16,6) not null check(child_net>=0),
 exclude using gist ((property_id::text || ':' || category) with =,daterange(valid_from,valid_to,'[]') with &&)
);
alter table public.hl_rate_periods enable row level security;
revoke all on public.hl_rate_periods from public,anon,authenticated;
grant select,insert,update,delete on public.hl_rate_periods to authenticated;
create policy periods_manage on public.hl_rate_periods for all to authenticated using(private.hl_operational_property_access(property_id) and private.user_has_property_role(property_id,array['owner','manager','revenue'])) with check(private.hl_operational_property_access(property_id) and private.user_has_property_role(property_id,array['owner','manager','revenue']));
create function private.hl_pax_cost(pid uuid,cat text,a date,b date,pax int,kids int,cur text)
returns jsonb language plpgsql stable set search_path='' as $$
declare m jsonb; bad bool;
begin
 with rules as (
 select 1 priority,valid_from,valid_to,currency,adults_included,children_included,adult_net,child_net from public.hl_rate_periods where property_id=pid and category=cat and valid_from<b and valid_to>=a
 union all select 2,coalesce(valid_from,a),coalesce(valid_to,b),currency,adults_included,children_included,adult_net,child_net from public.hl_room_occupancy_rates where property_id=pid and category=cat and enabled
 ), days as (select distinct on (i) a+i dt,currency, greatest(0,pax-kids-adults_included)*adult_net+greatest(0,kids-children_included)*child_net cost from rules cross join generate_series(0,b-a-1) i where a+i between valid_from and valid_to order by i,priority)
 select jsonb_object_agg(dt::text,cost) filter(where cost>0),bool_or(currency<>cur) into m,bad from days;
 if bad then raise exception 'Revisá la moneda de los adicionales de ocupación.';end if;
 return coalesce(m,'{}');
end $$;
revoke all on function private.hl_pax_cost(uuid,text,date,date,integer,integer,text) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION private.hl_occupancy_quote(pid uuid, rid bigint, arrival date, departure date, pax integer, kids integer, cur text, q jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare cat text; costs jsonb; price_each numeric; base numeric; src text; days jsonb; day_count int; fee numeric; amount numeric; nights int:=departure-arrival; is_base boolean:=q is null; eligible integer;
begin
 if kids is null or pax is null or kids<0 or kids>pax or pax<1 or nights not between 1 and 365 then raise exception 'Revisá las plazas y los menores.';end if;
 select trim(tipo) into cat from public.habitaciones where id=rid and property_id=pid and activa and capacidad>=pax;
 if not found then return q;end if;
 costs:=private.hl_pax_cost(pid,cat,arrival,departure,pax,kids,cur);
 select round(coalesce(sum(value::numeric),0),2),count(*) into fee,eligible from jsonb_each_text(costs);
 if fee=0 then return q;end if;
 if not is_base and (q#>>'{snapshot,extra_guest_net}')::numeric>0 then return q||jsonb_build_object('compare_total',(q->>'base_total')::numeric+fee);end if;
 if is_base then
  if private.hl_rate_restriction_reason(pid,rid,arrival,departure) is not null then return null;end if;
  select sum(price),count(price),case when count(distinct rate_source)=1 then min(rate_source) else 'mixed' end,jsonb_agg(jsonb_build_object('fecha',stay_date,'tarifa_neta',price,'fuente',rate_source) order by stay_date) into base,day_count,src,days from private.hl_calendar_room_nightly_pricing(pid,rid,arrival,departure);
  if day_count<>nights then return null;end if;
  q:=jsonb_build_object('id','occupancy','application','base','name','Tarifa base con adicionales','source',src,'currency',cur,'base_total',base,'base_average',base/nights,'net_total',base,'nightly',days);
 end if;
 amount:=round((q->>'net_total')::numeric+fee,2);
 with prices as (select d,(d->>'fecha')::date dt,(d->>'tarifa_neta')::numeric+coalesce((costs->>(d->>'fecha'))::numeric,0) n from jsonb_array_elements(q->'nightly') d),
 fixed as(select d,dt,case when dt=departure-1 then amount-coalesce(sum(n) over(order by dt rows between unbounded preceding and 1 preceding),0) else n end price from prices)
 select jsonb_agg(d||jsonb_build_object('tarifa_neta',price) order by dt) into days from fixed;
 return q||jsonb_build_object('compare_total',(q->>'base_total')::numeric+fee,'net_total',amount,'average',round(amount/nights,6),'nightly',days,'occupancy_fee',fee,'fee_nights',eligible);
end $function$
;
CREATE OR REPLACE FUNCTION private.hl_direct_rate_plan_matches(p hotel_direct_rate_plans, p_type text, p_in date, p_out date, p_currency text, p_code text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
select p.active and not exists(select from unnest(p.closed_dates) dt where dt>=p_in and dt<p_out) and (p.room_type is null or lower(trim(p.room_type))=lower(trim(p_type))) and p_in>=p.valid_from and p_out-1<=p.valid_to and p_out-p_in between p.min_nights and p.max_nights and p_in-current_date between p.min_advance and p.max_advance and (p.price_mode='percent' or p.currency=p_currency) and (p.extra_guest_net=0 or p.extra_guest_currency=p_currency) and (p.promo_code is null or p.promo_code=upper(trim(coalesce(p_code,''))))
$function$
;

create function private.hl_resolve_package() returns trigger language plpgsql security definer set search_path='' as $$
declare items jsonb;
begin
 if new.package_items='[]' then return new;end if;
 select jsonb_agg(jsonb_build_object('id',id,'name',name,'amount',amount,'charge_mode',charge_mode) order by id) into items from public.hotel_charge_catalog c
 where property_id=new.property_id and active and amount>0 and charge_mode in ('per_person_night','per_night') and exists(select from jsonb_array_elements(new.package_items) i where i->>'id'=c.id::text);
 if coalesce(jsonb_array_length(items),0)<>jsonb_array_length(new.package_items) then raise exception 'Elegí servicios activos de esta propiedad por noche o por persona y noche.';end if;
 new.package_items:=items;return new;
end $$;
revoke all on function private.hl_resolve_package() from public,anon,authenticated;
create trigger resolve_meals before insert or update of package_items,property_id on public.hotel_direct_rate_plans for each row execute function private.hl_resolve_package();
create function private.hl_meal_value(items jsonb,pax int) returns numeric language sql immutable set search_path='' as $$
 select coalesce(sum((x->>'amount')::numeric*case when x->>'charge_mode'='per_person_night' then pax else 1 end),0) from jsonb_array_elements(items) x
$$;
revoke all on function private.hl_meal_value(jsonb,int) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION private.hl_plan_net_total(p hotel_direct_rate_plans, p_base numeric, p_nights integer, p_guests integer)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
select round(case when p.price_mode='fixed' then p.value*p_nights when p.price_mode='delta' then p_base+p.value*p_nights else p_base*(1+p.value/100)-case when p.protect_meals and p.value<0 then private.hl_meal_value(p.package_items,p_guests)*p_nights*p.value/100 else 0 end end + greatest(0,p_guests-p.included_guests)*p.extra_guest_net*p_nights,2)
$function$
;
CREATE OR REPLACE FUNCTION private.hl_plan_room_quote(p hotel_direct_rate_plans, p_room bigint, p_in date, p_out date, p_guests integer, p_currency text, p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare h public.habitaciones%rowtype; v_base numeric; v_net numeric; v_count integer; v_source text; v_days jsonb; v_nights integer:=p_out-p_in;
begin
 if v_nights is null or v_nights not between 1 and 365 or p_guests is null or p_guests not between 1 and 20 then return null;end if;
 select * into h from public.habitaciones where id=p_room and property_id=p.property_id and activa is distinct from false;
 if not found or h.estado='fuera_servicio' or p_guests>coalesce(h.capacidad,1) or not coalesce(private.hl_direct_rate_plan_matches(p,h.tipo,p_in,p_out,p_currency,p_code),false) or private.hl_rate_restriction_reason(p.property_id,p_room,p_in,p_out) is not null or private.hl_plan_quota_remaining(p,p_in,p_out)<1 then return null;end if;
 select sum(price),count(price),case when count(distinct rate_source)=1 then min(rate_source) else 'mixed' end into v_base,v_count,v_source from private.hl_calendar_room_nightly_pricing(p.property_id,p_room,p_in,p_out);
 if v_count<>v_nights or v_base is null then return null;end if;
 v_net:=private.hl_plan_net_total(p,round(v_base,2),v_nights,p_guests);
 if v_net<private.hl_meal_value(p.package_items,p_guests)*v_nights*(case when p.price_mode='percent' and not p.protect_meals and p.value<0 then 1+p.value/100 else 1 end) or v_net<=0 or (p.price_mode='delta' and exists(select 1 from private.hl_calendar_room_nightly_pricing(p.property_id,p_room,p_in,p_out) n where n.price+p.value<=0)) then return null;end if;
 with rates as (select stay_date,round(case when p.price_mode='fixed' then p.value when p.price_mode='delta' then price+p.value else price*(1+p.value/100)-case when p.protect_meals and p.value<0 then private.hl_meal_value(p.package_items,p_guests)*p.value/100 else 0 end end+greatest(0,p_guests-p.included_guests)*p.extra_guest_net,6) rate from private.hl_calendar_room_nightly_pricing(p.property_id,p_room,p_in,p_out)),
 adjusted as (select stay_date,case when stay_date=p_out-1 then v_net-coalesce(sum(rate) over(order by stay_date rows between unbounded preceding and 1 preceding),0) else rate end rate from rates)
 select jsonb_agg(jsonb_build_object('fecha',stay_date,'tarifa_neta',rate,'fuente','direct_rate_plan') order by stay_date) into v_days from adjusted;
 return jsonb_build_object('id',p.id,'name',p.public_name,'board_basis',p.board_basis,'net_total',v_net,'average',round(v_net/v_nights,6),'base_average',v_base/v_nights,'base_total',v_base,'remaining',private.hl_plan_quota_remaining(p,p_in,p_out),'application',case when p.promo_code is not null then 'code' else p.application_mode end,'source',v_source,'nightly',v_days,'policy_id',p.cancellation_policy_id,'currency',p_currency,'snapshot',jsonb_build_object('id',p.id,'name',p.public_name,'board_basis',p.board_basis,'package_items',p.package_items,'protect_meals',p.protect_meals,'mode',p.price_mode,'value',p.value,'currency',p_currency,'included_guests',p.included_guests,'extra_guest_net',p.extra_guest_net,'guests',p_guests,'application',p.application_mode,'daily_quota',p.daily_quota,'policy_id',p.cancellation_policy_id));
end $function$
;

create table private.hl_repricing_scope(tx bigint,res_id bigint,primary key(tx,res_id));
revoke all on private.hl_repricing_scope from public,anon,authenticated;
create function private.hl_contract_quote(v public.reservas,rid bigint,a date,b date) returns jsonb language plpgsql stable set search_path='' as $$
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
  if plan.daily_quota is not null and exists(select from generate_series(0,n-1) i where (a+i<v.fecha_entrada or a+i>=v.fecha_salida) and private.hl_plan_quota_remaining(plan,a+i,a+i+1)<1) then raise exception 'No hay cupo del plan para las nuevas noches.';end if;
  plan.daily_quota:=null;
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
end $$;
revoke all on function private.hl_contract_quote(public.reservas,bigint,date,date) from public,anon,authenticated;
create function public.hl_preview_rate_move(res_id bigint,rid bigint,a date,b date) returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.reservas; q jsonb; base numeric; extension bool;
begin
 select * into strict v from public.reservas where id=res_id;
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(v.property_id,array['owner','admin','manager','reception']),false) then raise exception 'Sin permiso';end if;
 if v.moneda is distinct from coalesce(private.hl_property_pricing_contract(v.property_id)->>'rate_currency','ARS') then raise exception 'La moneda de la reserva difiere del calendario. Revisá el precio antes de moverla.';end if;
 if b-a not between 1 and 365 or not exists(select from public.habitaciones where property_id=v.property_id and id=rid and activa) then raise exception 'Revisá el destino y las fechas.';end if;
 extension:=rid=v.habitacion_id and a=v.fecha_entrada and b>v.fecha_salida;
 if exists(select from public.reservas r where r.id<>v.id and r.property_id=v.property_id and r.estado not in('cancelada','fusionada') and not coalesce(r.no_show,false) and rid=any(coalesce(r.habitaciones_ids,'{}')||array[r.habitacion_id]) and public.hl_reservation_room_start_date(r.habitaciones_detalle,rid,r.fecha_entrada)<b and public.hl_reservation_room_effective_end_date(r.habitaciones_detalle,r.room_checkout_dates,rid,r.fecha_salida)>a) then raise exception 'Otra reserva ocupa la habitación durante las fechas solicitadas.';end if;
 q:=private.hl_contract_quote(v,rid,a,b);
 if q is null then
 select net_total into base from private.hl_calendar_room_pricing(v.property_id,rid,case when extension then v.fecha_salida else a end,b);
 if extension then base:=base+v.tarifa_noche*(v.fecha_salida-a);end if;
 else base:=(q->>'net_total')::numeric;end if;
 return jsonb_build_object('net',round(base,2),'name',q->>'name','average',base/(b-a),'before',round(v.tarifa_noche*(v.fecha_salida-v.fecha_entrada),2));
end $$;
revoke all on function public.hl_preview_rate_move(bigint,bigint,date,date) from public,anon;
grant execute on function public.hl_preview_rate_move(bigint,bigint,date,date) to authenticated;

CREATE OR REPLACE FUNCTION private.hl_validate_direct_plan_booking()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 age_limit int; bed_count int; free_count int; child_count int;
 d jsonb; p public.hotel_direct_rate_plans%rowtype; q jsonb; plan_id uuid;
 lines jsonb:='[]'; rid bigint; pax integer; n int:=0; nights int; lodging numeric:=0; avg_sum numeric:=0; sold int; original jsonb; revised jsonb;
begin
 if tg_op='UPDATE' then
 if exists(select from private.hl_repricing_scope where tx=txid_current() and res_id=old.id) and new.property_id=old.property_id then return new;end if;
  select jsonb_agg(jsonb_build_array(x->'habitacion_id',x->'huespedes',x->'shared_children',x->'child_ages_months',x->'direct_rate_plan_snapshot') order by x->>'habitacion_id') into original
  from jsonb_array_elements(old.habitaciones_detalle) x where x->'direct_rate_plan_snapshot'->>'id' is not null;
  select jsonb_agg(jsonb_build_array(x->'habitacion_id',x->'huespedes',x->'shared_children',x->'child_ages_months',x->'direct_rate_plan_snapshot') order by x->>'habitacion_id') into revised
  from jsonb_array_elements(new.habitaciones_detalle) x where x->'direct_rate_plan_snapshot'->>'id' is not null;
  if original is distinct from revised then raise exception 'Revisá el plan contratado antes de modificar las habitaciones.';end if;
  if original is not null then
   if (new.property_id,new.habitacion_id,new.habitaciones_ids,new.fecha_entrada,new.fecha_salida,new.cantidad_huespedes,new.moneda) is distinct from (old.property_id,old.habitacion_id,old.habitaciones_ids,old.fecha_entrada,old.fecha_salida,old.cantidad_huespedes,old.moneda) then raise exception 'El cambio requiere volver a cotizar el plan contratado.';end if;
   if (old.estado='cancelada' or coalesce(old.no_show,false)) and new.estado<>'cancelada' and not coalesce(new.no_show,false) then raise exception 'Para reactivar una reserva con plan, revisá su cupo y creá una nueva reserva.';end if;
  end if;
  return new;
 end if;
 if exists(select from jsonb_array_elements(new.habitaciones_detalle) x where x ? 'child_ages_months' or x ? 'shared_children') then
  age_limit:=coalesce((select free_through_months from public.hl_reception_child_policy where property_id=new.property_id),36);
  for d in select value from jsonb_array_elements(new.habitaciones_detalle) loop
   if jsonb_typeof(d->'child_ages_months') is distinct from 'array' or exists(select from jsonb_array_elements_text(d->'child_ages_months') a where a is null or a !~ '^[0-9]{1,3}$' or a::int>215) then raise exception 'Revisá las edades de los menores.';end if;
   child_count:=jsonb_array_length(d->'child_ages_months');
   select count(*) into free_count from jsonb_array_elements_text(d->'child_ages_months') age where age::int<=age_limit;
   bed_count:=(d->>'huespedes')::int-free_count;
   if (d->>'shared_children')::int is distinct from free_count or (d->>'menores')::int is distinct from child_count or (d->>'adultos')::int is distinct from (d->>'huespedes')::int-child_count or (d->>'adultos')::int<free_count or bed_count is null or bed_count<0 or not exists(select from public.habitaciones h where h.id=(d->>'habitacion_id')::bigint and h.property_id=new.property_id and bed_count<=h.capacidad) then raise exception 'Cambió la política de menores o la capacidad. Revisá los huéspedes y las edades.';end if;
   n:=n+(d->>'huespedes')::int;
  end loop;
  if n is distinct from new.cantidad_huespedes then raise exception 'El total de pasajeros no coincide.';end if;
  n:=0;
 end if;
 if not exists(select from jsonb_array_elements(new.habitaciones_detalle) x where x->'direct_rate_plan_snapshot'->>'id' is not null or x ? 'occupancy_fee') then return new;end if;
 nights:=new.fecha_salida-new.fecha_entrada;
 if jsonb_array_length(new.habitaciones_detalle) not between 1 and 5 or cardinality(new.habitaciones_ids) is distinct from jsonb_array_length(new.habitaciones_detalle) or new.voucher_id is not null or coalesce(new.descuento_importe,0)<>0 or coalesce(new.tipo_estadia,'overnight')<>'overnight' or nights<=0 then raise exception 'Revisá las habitaciones y los descuentos de la reserva.';end if;
 -- Serialize in a stable order for bookings with several plans.
 for plan_id in select distinct (x->'direct_rate_plan_snapshot'->>'id')::uuid from jsonb_array_elements(new.habitaciones_detalle) x where x->'direct_rate_plan_snapshot'->>'id' is not null order by 1 loop
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_direct_plan:'||plan_id::text,0));
 end loop;
 for d in select value from jsonb_array_elements(new.habitaciones_detalle) loop
  rid:=(d->>'habitacion_id')::bigint; pax:=(d->>'huespedes')::int;
  if rid is null or not (rid=any(new.habitaciones_ids)) or exists(select from jsonb_array_elements(lines) l where l->>'habitacion_id'=rid::text) or pax is null or pax<0 or coalesce((d->>'fecha_entrada')::date,new.fecha_entrada)<>new.fecha_entrada or coalesce((d->>'fecha_salida')::date,new.fecha_salida)<>new.fecha_salida then raise exception 'Revisá la distribución por habitación.';end if;
  n:=n+pax;pax:=pax-coalesce((d->>'shared_children')::int,0);plan_id:=(d->'direct_rate_plan_snapshot'->>'id')::uuid;
  if plan_id is null and d ? 'occupancy_fee' then
   q:=private.hl_occupancy_quote(new.property_id,rid,new.fecha_entrada,new.fecha_salida,pax,coalesce((d->>'menores')::int,0)-coalesce((d->>'shared_children')::int,0),new.moneda,null);
   if q is null or (d->>'occupancy_fee')::numeric is distinct from (q->>'occupancy_fee')::numeric or abs(coalesce((d->>'tarifa_noche')::numeric,-1)-(q->>'average')::numeric)>.00001 then raise exception 'La tarifa por ocupación cambió. Revisá las habitaciones.';end if;
   lodging:=lodging+(q->>'net_total')::numeric;
   d:=d||jsonb_build_object('tarifa_fuente',q->>'source','tarifa_manual',false,'tarifa_base_noche',(q->>'base_average')::numeric,'rate_plan_adjustment_booked_per_night',(q->>'average')::numeric-(q->>'base_average')::numeric,'tarifas_por_noche',q->'nightly');
  elsif plan_id is null then
   if coalesce((d->>'tarifa_noche')::numeric,-1)<0 then raise exception 'Precio inválido';end if;
   if d->>'tarifa_fuente' is distinct from 'manual' then
    d:=d||jsonb_build_object('tarifa_fuente',(select case when count(distinct rate_source)=1 then min(rate_source) else 'mixed' end from private.hl_calendar_room_nightly_pricing(new.property_id,rid,new.fecha_entrada,new.fecha_salida)),'tarifa_manual',false,'tarifa_base_noche',(d->>'tarifa_noche')::numeric,'rate_plan_adjustment_booked_per_night',0);
   end if;
   lodging:=lodging+(d->>'tarifa_noche')::numeric*nights;
  else
   select * into p from public.hotel_direct_rate_plans where property_id=new.property_id and id=plan_id for share;
   if not found then raise exception 'Plan tarifario no disponible.';end if;
   select count(*) into sold from jsonb_array_elements(new.habitaciones_detalle) l where l->'direct_rate_plan_snapshot'->>'id'=plan_id::text;
   q:=private.hl_plan_room_quote(p,rid,new.fecha_entrada,new.fecha_salida,pax,new.moneda,d->>'direct_plan_code');
   if q is not null and d ? 'occupancy_checked' then
    q:=private.hl_occupancy_quote(new.property_id,rid,new.fecha_entrada,new.fecha_salida,pax,coalesce((d->>'menores')::int,0)-coalesce((d->>'shared_children')::int,0),new.moneda,q);
    if (q->>'occupancy_fee')::numeric is distinct from (d->>'occupancy_fee')::numeric or d->'direct_rate_plan_snapshot'->>'board_basis' is distinct from p.board_basis then raise exception 'Revisá los adicionales y el régimen de comidas.';end if;
   end if;
   if q is null or sold>(q->>'remaining')::int or abs(coalesce((d->>'tarifa_noche')::numeric,-1)-(q->>'average')::numeric)>.005 then raise exception 'HL_BOOKING_PRICE_CHANGED: El precio o el cupo cambió. Volvé a consultar las tarifas.';end if;
   if p.cancellation_policy_id is not null and (new.cancellation_policy_id is distinct from p.cancellation_policy_id or not exists(select from public.hotel_cancellation_policies where property_id=new.property_id and id=p.cancellation_policy_id and active and archived_at is null)) then raise exception 'Revisá la política de cancelación del plan.';end if;
   lodging:=lodging+(q->>'net_total')::numeric;
   d:=(d-'direct_plan_code')||jsonb_build_object('rate_plan_id',p.id,'rate_plan_name',p.public_name,'direct_rate_plan_snapshot',q->'snapshot','tarifa_fuente',q->>'source','tarifa_manual',false,'tarifa_base_noche',(q->>'base_average')::numeric,'rate_plan_adjustment_booked_per_night',(q->>'average')::numeric-(q->>'base_average')::numeric,'tarifas_por_noche',q->'nightly');

  end if;
  avg_sum:=avg_sum+(d->>'tarifa_noche')::numeric;
  lines:=lines||jsonb_build_array(d-'direct_plan_code');
 end loop;
 if n is distinct from new.cantidad_huespedes or abs(coalesce(new.subtotal,0)-lodging)>.005 or abs(coalesce(new.tarifa_noche,0)-avg_sum)>.005 then raise exception 'El total o la ocupación no coinciden con las habitaciones.';end if;
 new.habitaciones_detalle:=lines;return new;
end $function$
;
CREATE OR REPLACE FUNCTION public.hl_extend_reservation_room_atomic(p_reserva_id bigint, p_room_id bigint, p_new_end date)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare contract jsonb;
  v public.reservas%rowtype;
  v_room public.habitaciones%rowtype;
  v_detail jsonb;
  v_old_start date;
  v_old_end date;
  v_old_rate numeric;
  v_old_nights integer;
  v_new_nights integer;
  v_extra_nights integer;
  v_extra_net numeric;
  v_extra_avg numeric;
  v_new_room_total numeric;
  v_new_avg numeric;
  v_details jsonb;
  v_new_global_end date;
  v_new_net numeric;
  v_vat numeric;
  v_total numeric;
  v_total_rate numeric;
  v_guest_rows integer:=0;
begin
  if auth.uid() is null then raise exception using errcode='42501',message='Tenés que iniciar sesión.'; end if;
  select * into v from public.reservas where id=p_reserva_id for update;
  if not found then raise exception using errcode='P0002',message='Reserva inexistente.'; end if;
  if not private.hl_operational_property_role(v.property_id,array['owner','admin','manager','reception']::text[]) then raise exception using errcode='42501',message='No tenés permisos para extender esta habitación.'; end if;
  if v.estado in('cancelada','finalizada','fusionada') or coalesce(v.no_show,false) then raise exception using errcode='P0001',message='La reserva ya no admite extensiones.'; end if;
  if not(p_room_id=any(coalesce(v.habitaciones_ids,array[]::bigint[])||array[v.habitacion_id])) then raise exception using errcode='22023',message='La habitación no pertenece a la reserva.'; end if;
  if exists(select 1 from public.hotel_finance_documents d where d.property_id=v.property_id and d.reservation_id=v.id and coalesce(d.total,0)>0 and lower(coalesce(d.status,'')) not in('draft','borrador','cancelled','canceled','cancelada','anulado','anulada','void') and d.issued_at is not null) then raise exception using errcode='P0001',message='La reserva tiene comprobantes emitidos. Rectificá la facturación antes de extenderla.'; end if;

  select * into v_room from public.habitaciones where id=p_room_id and property_id=v.property_id and activa is distinct from false;
  if not found then raise exception using errcode='P0002',message='Habitación inexistente.'; end if;
  v_old_start:=public.hl_reservation_room_start_date(v.habitaciones_detalle,p_room_id,v.fecha_entrada);
  v_old_end:=public.hl_reservation_room_planned_end_date(v.habitaciones_detalle,p_room_id,v.fecha_salida);
  if p_new_end is null or p_new_end<=v_old_end then raise exception using errcode='22023',message='La nueva salida debe ser posterior a la salida actual de la habitación.'; end if;

  if exists(select 1 from public.reservas r where r.property_id=v.property_id and r.id<>v.id and r.estado not in('cancelada','fusionada') and coalesce(r.no_show,false)=false and p_room_id=any(coalesce(r.habitaciones_ids,array[]::bigint[])||array[r.habitacion_id]) and public.hl_reservation_room_start_date(r.habitaciones_detalle,p_room_id,r.fecha_entrada)<p_new_end and public.hl_reservation_room_effective_end_date(r.habitaciones_detalle,r.room_checkout_dates,p_room_id,r.fecha_salida)>v_old_end) then raise exception using errcode='23P01',message=format('La habitación %s tiene otra reserva en el período solicitado.',coalesce(v_room.nombre,p_room_id::text)); end if;
  if exists(select 1 from public.bloqueos b where b.property_id=v.property_id and b.habitacion_id=p_room_id and b.fecha_desde<p_new_end and b.fecha_hasta>v_old_end) then raise exception using errcode='23P01',message=format('La habitación %s tiene un bloqueo durante la extensión.',coalesce(v_room.nombre,p_room_id::text)); end if;

  perform private.hl_assert_rate_restrictions(v.property_id,p_room_id,v_old_start,p_new_end,v_old_end,false);
  perform private.hl_prepare_checkout_maintenance_ack(p_reserva_id,p_room_id,p_new_end);

  select q.nights,q.net_total,q.avg_rate into v_extra_nights,v_extra_net,v_extra_avg from private.hl_calendar_room_pricing(v.property_id,p_room_id,v_old_end,p_new_end) q;
  select e into v_detail from jsonb_array_elements(coalesce(v.habitaciones_detalle,'[]'::jsonb)) e where coalesce(e->>'habitacion_id','')~'^\d+$' and (e->>'habitacion_id')::bigint=p_room_id order by coalesce(nullif(e->>'fecha_salida','')::date,v.fecha_salida) desc limit 1;
  if v.habitaciones_detalle#>>'{0,direct_rate_plan_snapshot,id}' is not null then perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_direct_plan:'||(v.habitaciones_detalle#>>'{0,direct_rate_plan_snapshot,id}'),0));end if;
 if jsonb_array_length(v.habitaciones_detalle)>1 and (v_detail ? 'occupancy_fee' or v_detail ? 'direct_rate_plan_snapshot') then raise exception 'La extensión grupal requiere revisar el plan y los adicionales por habitación.';end if;
 contract:=private.hl_contract_quote(v,p_room_id,v_old_start,p_new_end);
 if contract is not null then v_extra_net:=(contract->>'extra')::numeric;v_extra_avg:=round(v_extra_net/v_extra_nights,6);end if;
  v_old_rate:=greatest(0,coalesce(nullif(v_detail->>'tarifa_noche','')::numeric,v.tarifa_noche,v_room.precio,0));
  v_old_nights:=greatest(1,v_old_end-v_old_start);
  v_new_nights:=greatest(1,p_new_end-v_old_start);
  v_new_room_total:=round(v_old_rate*v_old_nights+v_extra_net,2);
  v_new_avg:=round(v_new_room_total/v_new_nights,6);

  select coalesce(jsonb_agg(case when ord=target_ord then e||case when contract is null then '{}'::jsonb else jsonb_build_object('occupancy_fee',coalesce((contract->>'occupancy_fee')::numeric,0),'tarifas_por_noche',contract->'nightly','tarifa_base_noche',contract->'base_average','rate_plan_adjustment_booked_per_night',(contract->>'average')::numeric-(contract->>'base_average')::numeric) end||jsonb_build_object('fecha_salida',p_new_end,'noches',v_new_nights,'tarifa_noche',v_new_avg,'extension_from',v_old_end,'extension_nights',v_extra_nights,'extension_rate_net',v_extra_avg,'extension_net_total',v_extra_net,'rate_segments',coalesce(e->'rate_segments','[]'::jsonb)||jsonb_build_array(jsonb_build_object('kind','extension','from',v_old_end,'to',p_new_end,'nights',v_extra_nights,'avg_rate_net',v_extra_avg,'net_total',v_extra_net))) else e end order by ord),'[]'::jsonb) into v_details
  from (
    select e,ord,max(ord) filter(where coalesce(e->>'habitacion_id','')~'^\d+$' and (e->>'habitacion_id')::bigint=p_room_id) over() target_ord
    from jsonb_array_elements(coalesce((select habitaciones_detalle from public.reservas where id=v.id),'[]'::jsonb)) with ordinality t(e,ord)
  ) q;

  select coalesce(sum(case when coalesce(e->>'segment_role','') in('previous_room','cancelled_room') then 0 else greatest(0,coalesce(nullif(e->>'tarifa_noche','')::numeric,0)) end),0) into v_total_rate from jsonb_array_elements(v_details) e;
  v_new_global_end:=greatest(v.fecha_salida,p_new_end);
  v_new_net:=round(coalesce(v.precio_sin_impuestos_nacionales,v.subtotal,v.precio_total,0)+v_extra_net,2);
  v_vat:=case when coalesce(v.impuestos_desglosados,false) then round(v_new_net*greatest(0,coalesce(v.iva_porcentaje,0))/100,2) else 0 end;
  v_total:=round(v_new_net+v_vat,2);
  if contract is not null then insert into private.hl_repricing_scope values(txid_current(),p_reserva_id); end if;
 update public.reservas set noches=case when jsonb_array_length(v_details)=1 then v_new_nights else noches end,habitaciones_detalle=v_details,fecha_salida=v_new_global_end,tarifa_noche=v_total_rate,subtotal=v_new_net,precio_sin_impuestos_nacionales=v_new_net,iva_importe=v_vat,precio_total=v_total,precio_total_usd=case when coalesce(tipo_cambio,0)>0 then round(v_total/tipo_cambio,2) else precio_total_usd end where id=v.id returning * into v;
  delete from private.hl_repricing_scope where tx=txid_current() and res_id=p_reserva_id;
 update public.hotel_reservation_guests
  set stay_to=p_new_end,updated_at=now()
  where property_id=v.property_id and reservation_id=v.id and room_id=p_room_id and checked_out_at is null
    and (stay_to is null or stay_to>=v_old_end);
  get diagnostics v_guest_rows=row_count;
  perform private.hl_sync_reservation_folios_internal(v.id);
  insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id) values(v.property_id,v.id,'room_extension','Extensión de habitación',format('Hab. %s · %s → %s · %s noche(s) nuevas con tarifa vigente',coalesce(v_room.nombre,p_room_id::text),v_old_end,p_new_end,v_extra_nights),jsonb_build_object('room_id',p_room_id,'old_end',v_old_end,'new_end',p_new_end,'extra_nights',v_extra_nights,'extra_net',v_extra_net,'extra_avg_rate',v_extra_avg,'guest_rows_extended',v_guest_rows),auth.uid());
  return v;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hl_planning_move_reservation_priced_atomic(p_reserva_id bigint, p_habitacion_id bigint, p_fecha_entrada date, p_fecha_salida date DEFAULT NULL::date, p_reprice boolean DEFAULT false)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare contract jsonb;
  v_before public.reservas%rowtype;
  v_after public.reservas%rowtype;
  v_room public.habitaciones%rowtype;
  v_group uuid:=gen_random_uuid();
  v_action text;
  v_room_changed boolean;
  v_date_changed boolean;
  v_should_reprice boolean;
  v_old_units integer;
  v_old_lodging numeric;
  v_non_room numeric;
  v_cal_nights integer;
  v_cal_net numeric;
  v_cal_avg numeric;
  v_subtotal numeric;
  v_discount numeric;
  v_net numeric;
  v_vat_rate numeric;
  v_vat numeric;
  v_total numeric;
  v_active_room_count integer:=0;
  v_stored_room_count integer:=0;
begin
  if auth.uid() is null then raise exception using errcode='42501',message='Tenés que iniciar sesión.'; end if;
  select * into v_before from public.reservas where id=p_reserva_id for update;
  if not found then raise exception using errcode='P0002',message='Reserva inexistente.'; end if;
  if not private.hl_operational_property_role(v_before.property_id,array['owner','admin','manager','reception']::text[]) then
    raise exception using errcode='42501',message='No tenés permisos para operar el Planning.';
  end if;
  if v_before.estado in('cancelada','finalizada','fusionada') or coalesce(v_before.no_show,false) then
    raise exception using errcode='P0001',message='La reserva ya no admite este cambio.';
  end if;
  v_stored_room_count:=coalesce(cardinality(v_before.habitaciones_ids),case when v_before.habitacion_id is null then 0 else 1 end);
  select count(*) into v_active_room_count
  from unnest(coalesce(v_before.habitaciones_ids,case when v_before.habitacion_id is null then array[]::bigint[] else array[v_before.habitacion_id]::bigint[] end)) rid
  where not (coalesce(v_before.room_checkout_dates,'{}'::jsonb) ? rid::text);
  if v_active_room_count>1 then
    raise exception using errcode='22023',message='La reserva tiene varias habitaciones activas. Modificá cada habitación desde la ficha grupal.';
  end if;
  if v_stored_room_count>v_active_room_count then
    if p_fecha_entrada is distinct from v_before.fecha_entrada or p_fecha_salida is distinct from v_before.fecha_salida then
      raise exception using errcode='22023',message='La reserva tiene historial de cambios de habitación. Modificá las fechas desde los tramos para no perder ese historial.';
    end if;
    if p_habitacion_id is distinct from v_before.habitacion_id then
      return public.hl_change_group_reservation_room_atomic(v_before.id,v_before.habitacion_id,p_habitacion_id,coalesce(p_reprice,false));
    end if;
  end if;
  if p_fecha_entrada is null or p_fecha_salida is null or p_fecha_salida<=p_fecha_entrada then
    raise exception using errcode='22007',message='La nueva estadía necesita entrada y salida válidas.';
  end if;

  if exists(
    select 1 from public.hotel_finance_documents d
    where d.property_id=v_before.property_id and d.reservation_id=v_before.id and coalesce(d.total,0)>0
      and lower(coalesce(d.document_type,'')) not like '%proforma%'
      and lower(coalesce(d.document_type,'')) not like '%presupuesto%'
      and lower(coalesce(d.status,'')) not in('draft','borrador','cancelled','canceled','cancelada','anulado','anulada','void')
      and (d.issued_at is not null or lower(coalesce(d.status,'')) in('issued','emitida','emitido','sent','enviada','enviado','paid','pagada','pagado','final','fiscal'))
  ) then raise exception using errcode='P0001',message='La estadía ya tiene un comprobante emitido. Rectificá la facturación antes de cambiar habitación, fechas o tarifa.'; end if;

  select * into v_room from public.habitaciones where id=p_habitacion_id and property_id=v_before.property_id and activa is distinct from false;
  if not found then raise exception using errcode='P0002',message='Habitación inexistente o inactiva.'; end if;

  v_room_changed:=p_habitacion_id is distinct from v_before.habitacion_id;
  v_date_changed:=p_fecha_entrada is distinct from v_before.fecha_entrada or p_fecha_salida is distinct from v_before.fecha_salida;
  v_should_reprice:=coalesce(p_reprice,false) or v_date_changed;
  v_action:=case when not v_room_changed and v_date_changed then 'resize' else 'move' end;

  v_old_units:=case when coalesce(v_before.tipo_estadia,'overnight')='day_use' then 1 else greatest(1,coalesce(v_before.noches,v_before.fecha_salida-v_before.fecha_entrada,1)) end;
  v_old_lodging:=greatest(0,coalesce(v_before.tarifa_noche,0)*v_old_units);
  -- Recover pre-discount subtotal from the fiscal snapshot rather than subtracting
  -- the discount again on legacy rows where subtotal was stored net.
  v_non_room:=greatest(0,case
    when coalesce(v_before.impuestos_desglosados,false) and v_before.precio_sin_impuestos_nacionales is not null
      then v_before.precio_sin_impuestos_nacionales+greatest(0,coalesce(v_before.descuento_importe,0))
    else coalesce(v_before.subtotal,0) end-v_old_lodging);

  if v_before.habitaciones_detalle#>>'{0,direct_rate_plan_snapshot,id}' is not null then perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_direct_plan:'||(v_before.habitaciones_detalle#>>'{0,direct_rate_plan_snapshot,id}'),0));end if;
  contract:=private.hl_contract_quote(v_before,p_habitacion_id,p_fecha_entrada,p_fecha_salida);
  if contract is not null then insert into private.hl_repricing_scope values(txid_current(),p_reserva_id); end if;
  v_after:=public.hl_move_reservation_atomic(p_reserva_id,p_habitacion_id,p_fecha_entrada,p_fecha_salida);

  if v_should_reprice then
    select q.nights,q.net_total,q.avg_rate into v_cal_nights,v_cal_net,v_cal_avg
    from private.hl_calendar_room_pricing(v_before.property_id,p_habitacion_id,p_fecha_entrada,p_fecha_salida) q;
    if contract is not null then v_cal_net:=(contract->>'net_total')::numeric;v_cal_avg:=round(v_cal_net/v_cal_nights,6);end if;
    v_subtotal:=round(greatest(0,v_cal_net+v_non_room),2);
    if lower(coalesce(v_before.descuento_tipo,'')) in('percent','porcentaje','percentage') then
      v_discount:=round(v_subtotal*least(100,greatest(0,coalesce(v_before.descuento_valor,0)))/100,2);
    elsif lower(coalesce(v_before.descuento_tipo,'')) in('amount','importe','fixed','fijo') then
      v_discount:=least(v_subtotal,greatest(0,coalesce(v_before.descuento_importe,v_before.descuento_valor,0)));
    else
      v_discount:=least(v_subtotal,greatest(0,coalesce(v_before.descuento_importe,0)));
    end if;
    v_net:=round(greatest(0,v_subtotal-v_discount),2);
    v_vat_rate:=case when coalesce(v_before.impuestos_desglosados,false) then greatest(0,coalesce(v_before.iva_porcentaje,0)) else 0 end;
    v_vat:=case when coalesce(v_before.impuestos_desglosados,false) then round(v_net*v_vat_rate/100,2) else 0 end;
    v_total:=round(v_net+v_vat,2);

    update public.reservas
    set tarifa_noche=v_cal_avg,
        subtotal=v_subtotal,
        descuento_importe=v_discount,
        precio_sin_impuestos_nacionales=v_net,
        iva_importe=v_vat,
        precio_total=v_total,
        precio_total_usd=case when coalesce(tipo_cambio,0)>0 then round(v_total/tipo_cambio,2) else precio_total_usd end,
        habitaciones_detalle=case when jsonb_typeof(habitaciones_detalle)='array' then (
          select coalesce(jsonb_agg(
            case when coalesce(elem->>'habitacion_id','')~'^\d+$' and (elem->>'habitacion_id')::bigint=p_habitacion_id
              then elem||case when contract is null then '{}'::jsonb else jsonb_build_object('occupancy_fee',coalesce((contract->>'occupancy_fee')::numeric,0),'tarifas_por_noche',contract->'nightly','tarifa_base_noche',contract->'base_average','rate_plan_adjustment_booked_per_night',(contract->>'average')::numeric-(contract->>'base_average')::numeric) end||jsonb_build_object(
                'nombre',v_room.nombre,
                'categoria_asignada',coalesce(nullif(trim(v_room.tipo),''),'Habitación'),
                'fecha_entrada',p_fecha_entrada,
                'fecha_salida',p_fecha_salida,
                'noches',v_cal_nights,
                'tarifa_noche',v_cal_avg
              )
              else elem end order by ord
          ),'[]'::jsonb)
          from jsonb_array_elements(habitaciones_detalle) with ordinality t(elem,ord)
        ) else habitaciones_detalle end
    where id=v_after.id returning * into v_after;
  elsif v_room_changed then
    update public.reservas
    set habitaciones_detalle=case when jsonb_typeof(habitaciones_detalle)='array' then (
      select coalesce(jsonb_agg(
        case when coalesce(elem->>'habitacion_id','')~'^\d+$' and (elem->>'habitacion_id')::bigint=p_habitacion_id
          then elem||jsonb_build_object('nombre',v_room.nombre,'categoria_asignada',coalesce(nullif(trim(v_room.tipo),''),'Habitación'))
          else elem end order by ord
      ),'[]'::jsonb)
      from jsonb_array_elements(habitaciones_detalle) with ordinality t(elem,ord)
    ) else habitaciones_detalle end
    where id=v_after.id returning * into v_after;
  end if;

  delete from private.hl_repricing_scope where tx=txid_current() and res_id=p_reserva_id;
 perform private.hl_sync_reservation_folios_internal(v_after.id);
  insert into public.hotel_planning_operation_log(operation_group,property_id,action,reservation_id,before_state,after_state,meta,created_by)
  values(v_group,v_before.property_id,v_action,v_before.id,private.hl_planning_reservation_state(v_before),private.hl_planning_reservation_state(v_after),
    jsonb_build_object('guest',v_before.nombre_huesped,'code',v_before.numero_reserva,'reprice',v_should_reprice,'old_room_id',v_before.habitacion_id,'new_room_id',p_habitacion_id,'old_rate',v_before.tarifa_noche,'new_rate',v_after.tarifa_noche,'old_start',v_before.fecha_entrada,'old_end',v_before.fecha_salida,'new_start',p_fecha_entrada,'new_end',p_fecha_salida),auth.uid());
  return v_after;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.hl_public_booking_plan_availability(p_slug text, p_check_in date, p_check_out date, p_guests integer, p_promo_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b jsonb; e public.hotel_booking_engines%rowtype; v_rows jsonb; v_nights integer; v_currency text; v_factor numeric;
begin
   if not private.hl_motor_available(p_slug) then raise exception 'Motor no disponible'; end if;
  
 b:=public.hl_public_booking_availability(p_slug,p_check_in,p_check_out,p_guests);
 select * into strict e from public.hotel_booking_engines where slug=lower(trim(p_slug)) and enabled;
 v_nights:=p_check_out-p_check_in;v_currency:=b->>'currency';v_factor:=coalesce((b->'pricing'->>'final_multiplier')::numeric,1);
 select coalesce(jsonb_agg(o.offer order by (o.offer->>'total')::numeric,o.offer->>'key'),'[]') into v_rows
 from (
 select r offer from jsonb_array_elements(b->'rooms') r
 union all
 select r||jsonb_build_object('key',r->>'key'||':plan:'||p.id::text,'lowest_price',round((case when p.price_mode='fixed' then p.value*v_factor when p.price_mode='delta' then (r->>'lowest_price')::numeric+p.value*v_factor else (r->>'lowest_price')::numeric*(1+p.value/100)-case when p.protect_meals and p.value<0 then private.hl_meal_value(p.package_items,p_guests)*v_factor*p.value/100 else 0 end end + greatest(0,p_guests-p.included_guests)*p.extra_guest_net*v_factor),2),'board_basis',p.board_basis,'services',(select jsonb_agg(x->>'name') from jsonb_array_elements(p.package_items)x),'rate_plan_id',p.id,'rate_plan_name',p.public_name,'cancellation_policy',private.hl_plan_policy_terms(cp),'available_count',least((r->>'available_count')::integer,quota.remaining),'extra_guest_net',greatest(0,p_guests-p.included_guests)*p.extra_guest_net*v_nights,'net_total',n.net,'tax_amount',round(n.net*(v_factor-1),2),'total',n.net+round(n.net*(v_factor-1),2),'net_price',round(n.net/v_nights,2),'price',round(n.net/v_nights*v_factor,2),'final_price',round(n.net/v_nights*v_factor,2))
 from jsonb_array_elements(b->'rooms') r
 join public.hotel_direct_rate_plans p on p.property_id=e.property_id and private.hl_direct_rate_plan_matches(p,r->>'type',p_check_in,p_check_out,v_currency,p_promo_code)
 left join public.hotel_cancellation_policies cp on cp.id=p.cancellation_policy_id and cp.property_id=e.property_id and cp.active and cp.visible_in_booking_engine and cp.archived_at is null
 cross join lateral (select private.hl_plan_quota_remaining(p,p_check_in,p_check_out) remaining) quota
 cross join lateral (select private.hl_plan_net_total(p,(r->>'net_total')::numeric,v_nights,p_guests) net) n
 where (p.price_mode<>'delta' or (r->>'lowest_price')::numeric+p.value*v_factor>0) and quota.remaining>0 and n.net>0 and n.net>=private.hl_meal_value(p.package_items,p_guests)*v_nights*(case when p.price_mode='percent' and not p.protect_meals and p.value<0 then 1+p.value/100 else 1 end) and (p.cancellation_policy_id is null or cp.id is not null and not coalesce(cp.prepayment_required,false))
 ) o;
 return b||jsonb_build_object('rooms',v_rows);
end $function$
;

notify pgrst,'reload schema';
