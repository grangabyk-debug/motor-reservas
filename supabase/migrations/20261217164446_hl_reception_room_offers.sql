-- Rates are shared by reception and the direct booking engine.
alter table public.hotel_direct_rate_plans
 add column application_mode text not null default 'suggested' check(application_mode in ('automatic','manual','suggested','code')),
 drop constraint hotel_direct_rate_plans_check1,drop constraint hotel_direct_rate_plans_price_mode_check,
 add constraint hl_plan_mode_v2 check(
 (price_mode='percent' and value > -100 and value<=500 and currency is null)
 or (price_mode='fixed' and value>0 and value<=999999999 and currency is not null)
 or (price_mode='delta' and value<>0 and abs(value)<=999999999 and currency is not null)),
 add constraint hl_plan_code_required check(application_mode<>'code' or promo_code is not null);
CREATE OR REPLACE FUNCTION private.hl_plan_quota_remaining(p hotel_direct_rate_plans, p_in date, p_out date)
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
select case when p.daily_quota is null then 10000 else greatest(0,p.daily_quota-coalesce(max(used.n),0))::integer end
from generate_series(p_in::timestamp,(p_out-1)::timestamp,interval '1 day') d(day)
cross join lateral (select count(*) n from public.reservas r cross join lateral jsonb_array_elements(r.habitaciones_detalle) line
 where r.property_id=p.property_id and coalesce(r.estado,'') not in ('cancelada','fusionada') and not coalesce(r.no_show,false)
 and r.fecha_entrada<=d.day::date and r.fecha_salida>d.day::date
 and line->'direct_rate_plan_snapshot'->>'id'=p.id::text and r.habitaciones_detalle @> jsonb_build_array(jsonb_build_object('direct_rate_plan_snapshot',jsonb_build_object('id',p.id)))
 and public.hl_reservation_room_effective_end_date(r.habitaciones_detalle,r.room_checkout_dates,coalesce((line->>'habitacion_id')::bigint,r.habitacion_id),r.fecha_salida)>d.day::date) used
$function$
;
CREATE OR REPLACE FUNCTION private.hl_plan_net_total(p hotel_direct_rate_plans, p_base numeric, p_nights integer, p_guests integer)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
select round(case when p.price_mode='fixed' then p.value*p_nights when p.price_mode='delta' then p_base+p.value*p_nights else p_base*(1+p.value/100) end + greatest(0,p_guests-p.included_guests)*p.extra_guest_net*p_nights,2)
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
 if v_net<=0 or (p.price_mode='delta' and exists(select 1 from private.hl_calendar_room_nightly_pricing(p.property_id,p_room,p_in,p_out) n where n.price+p.value<=0)) then return null;end if;
 with rates as (select stay_date,round(case when p.price_mode='fixed' then p.value when p.price_mode='delta' then price+p.value else price*(1+p.value/100) end+greatest(0,p_guests-p.included_guests)*p.extra_guest_net,6) rate from private.hl_calendar_room_nightly_pricing(p.property_id,p_room,p_in,p_out)),
 adjusted as (select stay_date,case when stay_date=p_out-1 then v_net-coalesce(sum(rate) over(order by stay_date rows between unbounded preceding and 1 preceding),0) else rate end rate from rates)
 select jsonb_agg(jsonb_build_object('fecha',stay_date,'tarifa_neta',rate,'fuente','direct_rate_plan') order by stay_date) into v_days from adjusted;
 return jsonb_build_object('id',p.id,'name',p.public_name,'net_total',v_net,'average',round(v_net/v_nights,6),'base_average',v_base/v_nights,'base_total',v_base,'remaining',private.hl_plan_quota_remaining(p,p_in,p_out),'application',case when p.promo_code is not null then 'code' else p.application_mode end,'source',v_source,'nightly',v_days,'policy_id',p.cancellation_policy_id,'currency',p_currency,'snapshot',jsonb_build_object('id',p.id,'name',p.public_name,'mode',p.price_mode,'value',p.value,'currency',p_currency,'included_guests',p.included_guests,'extra_guest_net',p.extra_guest_net,'guests',p_guests,'application',p.application_mode,'daily_quota',p.daily_quota,'policy_id',p.cancellation_policy_id));
end $function$
;
do $replace$
declare src text;
begin
 src:=pg_get_functiondef('public.hl_public_booking_create(text,jsonb)'::regprocedure);
 if position('v_plan.price_mode=''fixed'' then v_plan.value else' in src)=0 then raise exception 'Unexpected public checkout';end if;
 execute replace(src,'v_plan.price_mode=''fixed'' then v_plan.value else','v_plan.price_mode=''fixed'' then v_plan.value when v_plan.price_mode=''delta'' then n.price+v_plan.value else');
end $replace$;
CREATE OR REPLACE FUNCTION private.hl_validate_direct_plan_booking()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 d jsonb; p public.hotel_direct_rate_plans%rowtype; q jsonb; plan_id uuid;
 lines jsonb:='[]'; rid bigint; pax integer; n int:=0; nights int; lodging numeric:=0; avg_sum numeric:=0; sold int; original jsonb; revised jsonb;
begin
 if tg_op='UPDATE' then
  select jsonb_agg(jsonb_build_array(x->'habitacion_id',x->'huespedes',x->'direct_rate_plan_snapshot') order by x->>'habitacion_id') into original
  from jsonb_array_elements(old.habitaciones_detalle) x where x->'direct_rate_plan_snapshot'->>'id' is not null;
  select jsonb_agg(jsonb_build_array(x->'habitacion_id',x->'huespedes',x->'direct_rate_plan_snapshot') order by x->>'habitacion_id') into revised
  from jsonb_array_elements(new.habitaciones_detalle) x where x->'direct_rate_plan_snapshot'->>'id' is not null;
  if original is distinct from revised then raise exception 'Revisá el plan contratado antes de modificar las habitaciones.';end if;
  if original is not null then
   if (new.property_id,new.habitacion_id,new.habitaciones_ids,new.fecha_entrada,new.fecha_salida,new.cantidad_huespedes,new.moneda) is distinct from (old.property_id,old.habitacion_id,old.habitaciones_ids,old.fecha_entrada,old.fecha_salida,old.cantidad_huespedes,old.moneda) then raise exception 'El cambio requiere volver a cotizar el plan contratado.';end if;
   if (old.estado='cancelada' or coalesce(old.no_show,false)) and new.estado<>'cancelada' and not coalesce(new.no_show,false) then raise exception 'Para reactivar una reserva con plan, revisá su cupo y creá una nueva reserva.';end if;
  end if;
  return new;
 end if;
 if not exists(select from jsonb_array_elements(new.habitaciones_detalle) x where x->'direct_rate_plan_snapshot'->>'id' is not null) then return new;end if;
 nights:=new.fecha_salida-new.fecha_entrada;
 if jsonb_array_length(new.habitaciones_detalle) not between 1 and 5 or cardinality(new.habitaciones_ids) is distinct from jsonb_array_length(new.habitaciones_detalle) or new.voucher_id is not null or coalesce(new.descuento_importe,0)<>0 or coalesce(new.tipo_estadia,'overnight')<>'overnight' or nights<=0 then raise exception 'Revisá las habitaciones y los descuentos de la reserva.';end if;
 -- Serialize in a stable order for bookings with several plans.
 for plan_id in select distinct (x->'direct_rate_plan_snapshot'->>'id')::uuid from jsonb_array_elements(new.habitaciones_detalle) x where x->'direct_rate_plan_snapshot'->>'id' is not null order by 1 loop
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_direct_plan:'||plan_id::text,0));
 end loop;
 for d in select value from jsonb_array_elements(new.habitaciones_detalle) loop
  rid:=(d->>'habitacion_id')::bigint; pax:=(d->>'huespedes')::int;
  if rid is null or not (rid=any(new.habitaciones_ids)) or exists(select from jsonb_array_elements(lines) l where l->>'habitacion_id'=rid::text) or pax is null or pax<0 or coalesce((d->>'fecha_entrada')::date,new.fecha_entrada)<>new.fecha_entrada or coalesce((d->>'fecha_salida')::date,new.fecha_salida)<>new.fecha_salida then raise exception 'Revisá la distribución por habitación.';end if;
  n:=n+pax;plan_id:=(d->'direct_rate_plan_snapshot'->>'id')::uuid;
  if plan_id is null then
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
end $function$;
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
 select r||jsonb_build_object('key',r->>'key'||':plan:'||p.id::text,'lowest_price',round((case when p.price_mode='fixed' then p.value*v_factor when p.price_mode='delta' then (r->>'lowest_price')::numeric+p.value*v_factor else (r->>'lowest_price')::numeric*(1+p.value/100) end + greatest(0,p_guests-p.included_guests)*p.extra_guest_net*v_factor),2),'rate_plan_id',p.id,'rate_plan_name',p.public_name,'cancellation_policy',private.hl_plan_policy_terms(cp),'available_count',least((r->>'available_count')::integer,quota.remaining),'extra_guest_net',greatest(0,p_guests-p.included_guests)*p.extra_guest_net*v_nights,'net_total',n.net,'tax_amount',round(n.net*(v_factor-1),2),'total',n.net+round(n.net*(v_factor-1),2),'net_price',round(n.net/v_nights,2),'price',round(n.net/v_nights*v_factor,2),'final_price',round(n.net/v_nights*v_factor,2))
 from jsonb_array_elements(b->'rooms') r
 join public.hotel_direct_rate_plans p on p.property_id=e.property_id and private.hl_direct_rate_plan_matches(p,r->>'type',p_check_in,p_check_out,v_currency,p_promo_code)
 left join public.hotel_cancellation_policies cp on cp.id=p.cancellation_policy_id and cp.property_id=e.property_id and cp.active and cp.visible_in_booking_engine and cp.archived_at is null
 cross join lateral (select private.hl_plan_quota_remaining(p,p_check_in,p_check_out) remaining) quota
 cross join lateral (select private.hl_plan_net_total(p,(r->>'net_total')::numeric,v_nights,p_guests) net) n
 where (p.price_mode<>'delta' or (r->>'lowest_price')::numeric+p.value*v_factor>0) and quota.remaining>0 and n.net>0 and (p.cancellation_policy_id is null or cp.id is not null and not coalesce(cp.prepayment_required,false))
 ) o;
 return b||jsonb_build_object('rooms',v_rows);
end $function$
;
CREATE OR REPLACE FUNCTION public.hl_create_reservation_with_products_v2(p_reservation jsonb, p_batch_id uuid, p_lines jsonb, p_expected_extra_total numeric)
 RETURNS reservas
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare r public.reservas; f uuid; v_before numeric; v_property uuid;
begin
 if auth.uid() is null or p_reservation is null or jsonb_typeof(p_reservation) is distinct from 'object' then raise exception 'Solicitud inválida'; end if;
 v_property:=(p_reservation->>'property_id')::uuid;
 if v_property is null or (p_reservation->>'user_id')::uuid is distinct from auth.uid() then raise exception 'No autorizado'; end if;
 if jsonb_typeof(p_reservation->'habitaciones_ids') is distinct from 'array' or jsonb_array_length(p_reservation->'habitaciones_ids') not between 1 and 5 or coalesce(p_reservation->>'estado','') not in ('confirmada','pendiente') then raise exception 'Los extras iniciales requieren una reserva confirmada o pendiente'; end if;
 if coalesce(p_reservation->'servicios','[]'::jsonb)<>'[]'::jsonb or p_batch_id is null or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 30 or p_expected_extra_total is null or p_expected_extra_total<=0 then raise exception 'Selección de extras inválida';end if;
 -- Existing atomic creation and product routine share this transaction and RLS context.
 r:=public.hl_create_reservation_atomic(p_reservation,'[]'::jsonb);
 v_before:=r.precio_total;
 select id into f from public.hotel_folios where property_id=v_property and reservation_id=r.id and folio_type='room' and room_id=r.habitacion_id and status='open' order by sort_order,id limit 1;
 if f is null then raise exception 'No se encontró el folio de la habitación'; end if;
 perform public.hl_add_folio_products_v2(f,p_batch_id,p_lines,p_expected_extra_total,'Agregado al crear la reserva');
 select * into strict r from public.reservas where id=r.id and property_id=v_property;
 if abs(r.precio_total-v_before-p_expected_extra_total)>.009 then raise exception 'El total de la reserva y los extras no concilia';end if;
 return r;
end $function$
;

create function public.hl_reception_room_offers(pid uuid,rooms jsonb,arrival date,departure date,code text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb:='{}'; item jsonb;
begin
 if jsonb_typeof(rooms) is distinct from 'array' or jsonb_array_length(rooms) not between 1 and 5 or departure-arrival not between 1 and 365 then raise exception 'Revisá las fechas y las habitaciones.';end if;
 for item in select value from jsonb_array_elements(rooms) loop
  result:=result||jsonb_build_object(item->>'id',public.hl_reception_rate_plan_quotes(pid,(item->>'id')::bigint,arrival,departure,(item->>'guests')::int,code));
 end loop;
 return result;
end $$;
revoke all on function public.hl_reception_room_offers(uuid,jsonb,date,date,text) from public,anon;
grant execute on function public.hl_reception_room_offers(uuid,jsonb,date,date,text) to authenticated;
notify pgrst,'reload schema';
