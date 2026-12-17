alter table public.hotel_direct_rate_plans add column board_basis text not null default 'unspecified' check(board_basis in ('unspecified','room','breakfast','half','full','inclusive'));
grant insert(board_basis), update(board_basis), select(board_basis) on public.hotel_direct_rate_plans to authenticated;
create table public.hl_room_occupancy_rates(
 property_id uuid not null references public.properties(id) on delete cascade,
 category text not null check(category=btrim(category) and length(category)>0),
 currency text not null check(currency in ('ARS','USD')),
 adults_included smallint not null check(adults_included between 0 and 100),
 children_included smallint not null check(children_included between 0 and 100),
 adult_net numeric(16,6) not null check(adult_net>=0),
 child_net numeric(16,6) not null check(child_net>=0),
 valid_from date, valid_to date, enabled boolean not null default false,
 check(valid_from is null or valid_to is null or valid_to>=valid_from),
 primary key(property_id,category)
);
alter table public.hl_room_occupancy_rates enable row level security;
revoke all on public.hl_room_occupancy_rates from public,anon,authenticated;
grant select,insert,update on public.hl_room_occupancy_rates to authenticated;
create policy occupancy_rates_editor on public.hl_room_occupancy_rates for all to authenticated using(private.hl_operational_property_access(property_id) and private.user_has_property_role(property_id,array['owner','manager','revenue'])) with check(private.hl_operational_property_access(property_id) and private.user_has_property_role(property_id,array['owner','manager','revenue']));

create function private.hl_occupancy_quote(pid uuid,rid bigint,arrival date,departure date,pax int,kids int,cur text,q jsonb)
returns jsonb language plpgsql stable set search_path='' as $$
declare r public.hl_room_occupancy_rates; price_each numeric; base numeric; src text; days jsonb; day_count int; fee numeric; amount numeric; nights int:=departure-arrival; is_base boolean:=q is null; eligible integer;
begin
 if kids is null or pax is null or kids<0 or kids>pax or pax<1 or nights not between 1 and 365 then raise exception 'Revisá las plazas y los menores.';end if;
 select x.* into r from public.hl_room_occupancy_rates x join public.habitaciones h on h.property_id=x.property_id and btrim(h.tipo)=x.category where x.property_id=pid and h.id=rid and x.enabled and h.activa and coalesce(h.capacidad,1)>=pax and coalesce(x.valid_from,arrival)<departure and coalesce(x.valid_to,departure)>=arrival;
 if not found then return q;end if;
 if r.currency<>cur then raise exception 'Revisá la moneda de los cargos de ocupación.';end if;
 price_each:=greatest(0,pax-kids-r.adults_included)*r.adult_net+greatest(0,kids-r.children_included)*r.child_net;
 eligible:=least(departure,coalesce(r.valid_to+1,departure))-greatest(arrival,coalesce(r.valid_from,arrival));
 fee:=round(price_each*eligible,2);
 if fee=0 then return q;end if;
 if not is_base and (q#>>'{snapshot,extra_guest_net}')::numeric>0 then return q||jsonb_build_object('compare_total',(q->>'base_total')::numeric+fee);end if;
 if is_base then
  if private.hl_rate_restriction_reason(pid,rid,arrival,departure) is not null then return null;end if;
  select sum(price),count(price),case when count(distinct rate_source)=1 then min(rate_source) else 'mixed' end,jsonb_agg(jsonb_build_object('fecha',stay_date,'tarifa_neta',price,'fuente',rate_source) order by stay_date) into base,day_count,src,days from private.hl_calendar_room_nightly_pricing(pid,rid,arrival,departure);
  if day_count<>nights then return null;end if;
  q:=jsonb_build_object('id','occupancy','application','base','name','Tarifa base con adicionales','source',src,'currency',cur,'base_total',base,'base_average',base/nights,'net_total',base,'nightly',days);
 end if;
 amount:=round((q->>'net_total')::numeric+fee,2);
 with prices as (select d,(d->>'fecha')::date dt,(d->>'tarifa_neta')::numeric+case when (d->>'fecha')::date between coalesce(r.valid_from,arrival) and coalesce(r.valid_to,departure) then price_each else 0 end n from jsonb_array_elements(q->'nightly') d),
 fixed as(select d,dt,case when dt=departure-1 then amount-coalesce(sum(n) over(order by dt rows between unbounded preceding and 1 preceding),0) else n end price from prices)
 select jsonb_agg(d||jsonb_build_object('tarifa_neta',price) order by dt) into days from fixed;
 return q||jsonb_build_object('compare_total',(q->>'base_total')::numeric+fee,'net_total',amount,'average',round(amount/nights,6),'nightly',days,'occupancy_fee',fee,'fee_nights',eligible);
end $$;
revoke all on function private.hl_occupancy_quote(uuid,bigint,date,date,int,int,text,jsonb) from public,anon,authenticated;

create function public.hl_reception_stay_offers(pid uuid,rooms jsonb,arrival date,departure date,code text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; item jsonb; rid bigint; offers jsonb; base jsonb; cur text; pax int; kids int;
begin
 result:=public.hl_reception_room_offers(pid,rooms,arrival,departure,code);
 cur:=coalesce(private.hl_property_pricing_contract(pid)->>'rate_currency','ARS');
 for item in select value from jsonb_array_elements(rooms) loop
  rid:=(item->>'id')::bigint;pax:=(item->>'guests')::int;kids:=coalesce((item->>'minors')::int,0);
  base:=private.hl_occupancy_quote(pid,rid,arrival,departure,pax,kids,cur,null);
  select coalesce(jsonb_agg(private.hl_occupancy_quote(pid,rid,arrival,departure,pax,kids,cur,x)),'[]'::jsonb) into offers from jsonb_array_elements(result->(rid::text)) x;
  result:=result||jsonb_build_object(rid::text,case when base is null then offers else jsonb_build_array(base)||offers end);
 end loop;
 return result;
end $$;
revoke all on function public.hl_reception_stay_offers(uuid,jsonb,date,date,text) from public,anon;
grant execute on function public.hl_reception_stay_offers(uuid,jsonb,date,date,text) to authenticated;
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
 if v_net<=0 or (p.price_mode='delta' and exists(select 1 from private.hl_calendar_room_nightly_pricing(p.property_id,p_room,p_in,p_out) n where n.price+p.value<=0)) then return null;end if;
 with rates as (select stay_date,round(case when p.price_mode='fixed' then p.value when p.price_mode='delta' then price+p.value else price*(1+p.value/100) end+greatest(0,p_guests-p.included_guests)*p.extra_guest_net,6) rate from private.hl_calendar_room_nightly_pricing(p.property_id,p_room,p_in,p_out)),
 adjusted as (select stay_date,case when stay_date=p_out-1 then v_net-coalesce(sum(rate) over(order by stay_date rows between unbounded preceding and 1 preceding),0) else rate end rate from rates)
 select jsonb_agg(jsonb_build_object('fecha',stay_date,'tarifa_neta',rate,'fuente','direct_rate_plan') order by stay_date) into v_days from adjusted;
 return jsonb_build_object('id',p.id,'name',p.public_name,'board_basis',p.board_basis,'net_total',v_net,'average',round(v_net/v_nights,6),'base_average',v_base/v_nights,'base_total',v_base,'remaining',private.hl_plan_quota_remaining(p,p_in,p_out),'application',case when p.promo_code is not null then 'code' else p.application_mode end,'source',v_source,'nightly',v_days,'policy_id',p.cancellation_policy_id,'currency',p_currency,'snapshot',jsonb_build_object('id',p.id,'name',p.public_name,'board_basis',p.board_basis,'mode',p.price_mode,'value',p.value,'currency',p_currency,'included_guests',p.included_guests,'extra_guest_net',p.extra_guest_net,'guests',p_guests,'application',p.application_mode,'daily_quota',p.daily_quota,'policy_id',p.cancellation_policy_id));
end $function$
;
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
notify pgrst,'reload schema';
