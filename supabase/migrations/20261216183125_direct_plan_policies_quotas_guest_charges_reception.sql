-- Explicit per-plan cancellation policy, daily sales cap and extra guest charge.
alter table public.hotel_direct_rate_plans
 add column cancellation_policy_id uuid references public.hotel_cancellation_policies(id),
 add column daily_quota integer check(daily_quota between 1 and 10000),
 add column included_guests integer not null default 1 check(included_guests between 1 and 20),
 add column extra_guest_net numeric(16,6) not null default 0 check(extra_guest_net>=0 and extra_guest_net<=999999999),
 add column extra_guest_currency text check(extra_guest_currency in ('ARS','USD')),
 add constraint hl_plan_extra_currency check(extra_guest_net=0 or extra_guest_currency is not null);
grant insert(cancellation_policy_id,daily_quota,included_guests,extra_guest_net,extra_guest_currency),update(cancellation_policy_id,daily_quota,included_guests,extra_guest_net,extra_guest_currency) on public.hotel_direct_rate_plans to authenticated;
create function private.hl_direct_plan_policy_guard() returns trigger language plpgsql security definer set search_path to '' as $$
begin
 if new.cancellation_policy_id is not null and not exists(select 1 from public.hotel_cancellation_policies where id=new.cancellation_policy_id and property_id=new.property_id and active and archived_at is null) then raise exception 'Seleccioná una política activa del mismo hotel.';end if;
 return new;
end $$;
revoke all on function private.hl_direct_plan_policy_guard() from public,anon,authenticated;
create trigger hl_direct_plan_policy_guard before insert or update on public.hotel_direct_rate_plans for each row execute function private.hl_direct_plan_policy_guard();
create function private.hl_plan_policy_terms(cp public.hotel_cancellation_policies) returns jsonb language sql stable set search_path to '' as $$
select case when cp.id is null then null else jsonb_build_object('id',cp.id,'code',cp.code,'name',cp.name,'description',cp.description,'policy_type',cp.policy_type,'language',cp.language,'currency',cp.currency,'cancellation_rules',cp.cancellation_rules,'no_show_rule',cp.no_show_rule,'early_checkout_rule',cp.early_checkout_rule,'prepayment_required',cp.prepayment_required,'prepayment_percent',cp.prepayment_percent) end
$$;
revoke all on function private.hl_plan_policy_terms(public.hotel_cancellation_policies) from public,anon,authenticated;
create function private.hl_plan_quota_remaining(p public.hotel_direct_rate_plans,p_in date,p_out date) returns integer language sql stable set search_path to '' as $$
select case when p.daily_quota is null then 10000 else greatest(0,p.daily_quota-coalesce(max(used.n),0))::integer end
from generate_series(p_in::timestamp,(p_out-1)::timestamp,interval '1 day') d(day)
cross join lateral (select count(*) n from public.reservas r
 where r.property_id=p.property_id and coalesce(r.estado,'') not in ('cancelada','fusionada') and not coalesce(r.no_show,false)
 and r.fecha_entrada<=d.day::date and r.fecha_salida>d.day::date
 and r.habitaciones_detalle @> jsonb_build_array(jsonb_build_object('direct_rate_plan_snapshot',jsonb_build_object('id',p.id)))
 and public.hl_reservation_room_effective_end_date(r.habitaciones_detalle,r.room_checkout_dates,r.habitacion_id,r.fecha_salida)>d.day::date) used
$$;
revoke all on function private.hl_plan_quota_remaining(public.hotel_direct_rate_plans,date,date) from public,anon,authenticated;
create function private.hl_plan_net_total(p public.hotel_direct_rate_plans,p_base numeric,p_nights integer,p_guests integer) returns numeric language sql immutable set search_path to '' as $$
select round(case when p.price_mode='fixed' then p.value*p_nights else p_base*(1+p.value/100) end + greatest(0,p_guests-p.included_guests)*p.extra_guest_net*p_nights,2)
$$;
revoke all on function private.hl_plan_net_total(public.hotel_direct_rate_plans,numeric,integer,integer) from public,anon,authenticated;
create function private.hl_plan_room_quote(p public.hotel_direct_rate_plans,p_room bigint,p_in date,p_out date,p_guests integer,p_currency text,p_code text) returns jsonb language plpgsql stable set search_path to '' as $$
declare h public.habitaciones%rowtype; v_base numeric; v_net numeric; v_count integer; v_source text; v_days jsonb; v_nights integer:=p_out-p_in;
begin
 if v_nights is null or v_nights not between 1 and 365 or p_guests is null or p_guests not between 1 and 20 then return null;end if;
 select * into h from public.habitaciones where id=p_room and property_id=p.property_id and activa is distinct from false;
 if not found or h.estado='fuera_servicio' or p_guests>coalesce(h.capacidad,1) or not coalesce(private.hl_direct_rate_plan_matches(p,h.tipo,p_in,p_out,p_currency,p_code),false) or private.hl_rate_restriction_reason(p.property_id,p_room,p_in,p_out) is not null or private.hl_plan_quota_remaining(p,p_in,p_out)<1 then return null;end if;
 select sum(price),count(price),case when count(distinct rate_source)=1 then min(rate_source) else 'mixed' end into v_base,v_count,v_source from private.hl_calendar_room_nightly_pricing(p.property_id,p_room,p_in,p_out);
 if v_count<>v_nights or v_base is null then return null;end if;
 v_net:=private.hl_plan_net_total(p,round(v_base,2),v_nights,p_guests);
 if v_net<=0 then return null;end if;
 with rates as (select stay_date,round(case when p.price_mode='fixed' then p.value else price*(1+p.value/100) end+greatest(0,p_guests-p.included_guests)*p.extra_guest_net,6) rate from private.hl_calendar_room_nightly_pricing(p.property_id,p_room,p_in,p_out)),
 adjusted as (select stay_date,case when stay_date=p_out-1 then v_net-coalesce(sum(rate) over(order by stay_date rows between unbounded preceding and 1 preceding),0) else rate end rate from rates)
 select jsonb_agg(jsonb_build_object('fecha',stay_date,'tarifa_neta',rate,'fuente','direct_rate_plan') order by stay_date) into v_days from adjusted;
 return jsonb_build_object('id',p.id,'name',p.public_name,'net_total',v_net,'average',round(v_net/v_nights,6),'base_average',v_base/v_nights,'source',v_source,'nightly',v_days,'policy_id',p.cancellation_policy_id,'currency',p_currency,'snapshot',jsonb_build_object('id',p.id,'name',p.public_name,'mode',p.price_mode,'value',p.value,'currency',p_currency,'included_guests',p.included_guests,'extra_guest_net',p.extra_guest_net,'guests',p_guests,'daily_quota',p.daily_quota,'policy_id',p.cancellation_policy_id));
end $$;
revoke all on function private.hl_plan_room_quote(public.hotel_direct_rate_plans,bigint,date,date,integer,text,text) from public,anon,authenticated;
create function private.hl_reception_rate_plan_quotes(p_property_id uuid,p_room_id bigint,p_start date,p_end date,p_guests integer,p_promo_code text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_currency text; result jsonb;
begin
 if auth.uid() is null or not coalesce(private.hl_operational_property_access(p_property_id),false) or not coalesce(private.user_has_property_role(p_property_id,array['owner','manager','reception','night_audit']),false) then raise exception using errcode='42501',message='No tenés permiso para consultar planes de este hotel.';end if;
 v_currency:=coalesce(private.hl_property_pricing_contract(p_property_id)->>'rate_currency','ARS');
 select coalesce(jsonb_agg(q.quote order by (q.quote->>'net_total')::numeric),'[]') into result
 from public.hotel_direct_rate_plans p cross join lateral (select private.hl_plan_room_quote(p,p_room_id,p_start,p_end,p_guests,v_currency,p_promo_code) quote) q
 where p.property_id=p_property_id and q.quote is not null and (p.cancellation_policy_id is null or exists(select 1 from public.hotel_cancellation_policies cp where cp.id=p.cancellation_policy_id and cp.property_id=p_property_id and cp.active and cp.archived_at is null));
 return result;
end $$;
revoke all on function private.hl_reception_rate_plan_quotes(uuid,bigint,date,date,integer,text) from public,anon,authenticated;
grant execute on function private.hl_reception_rate_plan_quotes(uuid,bigint,date,date,integer,text) to authenticated;
create function public.hl_reception_rate_plan_quotes(p_property_id uuid,p_room_id bigint,p_start date,p_end date,p_guests integer,p_promo_code text) returns jsonb language sql security invoker set search_path to '' as $$select private.hl_reception_rate_plan_quotes(p_property_id,p_room_id,p_start,p_end,p_guests,p_promo_code)$$;
revoke all on function public.hl_reception_rate_plan_quotes(uuid,bigint,date,date,integer,text) from public,anon,authenticated;
grant execute on function public.hl_reception_rate_plan_quotes(uuid,bigint,date,date,integer,text) to authenticated;
-- Final validation, independently of client price. The plan lock serializes sales against its daily cap.
create function private.hl_validate_direct_plan_booking() returns trigger language plpgsql security definer set search_path to '' as $$
declare d jsonb; p public.hotel_direct_rate_plans%rowtype; q jsonb; cp public.hotel_cancellation_policies%rowtype; old_d jsonb;
begin
 d:=new.habitaciones_detalle->0;
 if tg_op='UPDATE' then
  old_d:=old.habitaciones_detalle->0;
  if old_d->'direct_rate_plan_snapshot'->>'id' is not null then
   if (new.property_id,new.habitacion_id,new.habitaciones_ids,new.fecha_entrada,new.fecha_salida,new.cantidad_huespedes,new.moneda) is distinct from (old.property_id,old.habitacion_id,old.habitaciones_ids,old.fecha_entrada,old.fecha_salida,old.cantidad_huespedes,old.moneda) or d->'direct_rate_plan_snapshot' is distinct from old_d->'direct_rate_plan_snapshot' then raise exception 'La estadía tiene un plan contratado. Los cambios de fechas, habitaciones o huéspedes requieren revisión comercial del plan.';end if;
   if (old.estado='cancelada' or coalesce(old.no_show,false)) and new.estado<>'cancelada' and not coalesce(new.no_show,false) then raise exception 'Para reactivar una reserva con plan, revisá su cupo y creá una nueva reserva.';end if;
  elsif exists(select 1 from jsonb_array_elements(coalesce(new.habitaciones_detalle,'[]')) x where x->'direct_rate_plan_snapshot'->>'id' is not null) then raise exception 'El plan se selecciona al crear la reserva.';end if;
  return new;
 end if;
 if not exists(select 1 from jsonb_array_elements(coalesce(new.habitaciones_detalle,'[]')) x where x->'direct_rate_plan_snapshot'->>'id' is not null) then return new;end if;
 if jsonb_array_length(new.habitaciones_detalle)<>1 or cardinality(new.habitaciones_ids)<>1 or d->'direct_rate_plan_snapshot'->>'id' is null or new.voucher_id is not null or coalesce(new.descuento_importe,0)<>0 or coalesce(new.tipo_estadia,'overnight')<>'overnight' then raise exception 'El plan requiere una sola habitación sin voucher ni descuento adicional.';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_direct_plan:'||(d->'direct_rate_plan_snapshot'->>'id'),0));
 select * into p from public.hotel_direct_rate_plans where property_id=new.property_id and id=(d->'direct_rate_plan_snapshot'->>'id')::uuid for share;
 if not found then raise exception 'Plan tarifario no disponible.';end if;
 q:=private.hl_plan_room_quote(p,new.habitacion_id,new.fecha_entrada,new.fecha_salida,new.cantidad_huespedes,new.moneda,d->>'direct_plan_code');
 if q is null or abs(coalesce(new.subtotal,0)-(q->>'net_total')::numeric)>.005 or abs(coalesce(new.tarifa_noche,0)-(q->>'average')::numeric)>.005 then raise exception 'HL_BOOKING_PRICE_CHANGED: El plan, precio o cupo cambió. Revisá la tarifa.';end if;
 if p.cancellation_policy_id is not null then
  select * into cp from public.hotel_cancellation_policies where property_id=new.property_id and id=p.cancellation_policy_id and active and archived_at is null for share;
  if not found or new.cancellation_policy_id is distinct from cp.id then raise exception 'Revisá la política de cancelación del plan.';end if;
 end if;
 d:=(d-'direct_plan_code')||jsonb_build_object('rate_plan_id',p.id,'rate_plan_name',p.public_name,'direct_rate_plan_snapshot',q->'snapshot','tarifa_fuente',q->>'source','tarifa_manual',false,'tarifa_base_noche',(q->>'base_average')::numeric,'rate_plan_adjustment_booked_per_night',(q->>'average')::numeric-(q->>'base_average')::numeric,'tarifas_por_noche',q->'nightly');
 new.habitaciones_detalle:=jsonb_build_array(d);
 return new;
end $$;
revoke all on function private.hl_validate_direct_plan_booking() from public,anon,authenticated;
create trigger hl_validate_direct_plan_booking before insert or update on public.reservas for each row execute function private.hl_validate_direct_plan_booking();
CREATE OR REPLACE FUNCTION private.hl_direct_rate_plan_matches(p hotel_direct_rate_plans, p_type text, p_in date, p_out date, p_currency text, p_code text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
select p.active and (p.room_type is null or lower(trim(p.room_type))=lower(trim(p_type))) and p_in>=p.valid_from and p_out-1<=p.valid_to and p_out-p_in between p.min_nights and p.max_nights and p_in-current_date between p.min_advance and p.max_advance and (p.price_mode='percent' or p.currency=p_currency) and (p.extra_guest_net=0 or p.extra_guest_currency=p_currency) and (p.promo_code is null or p.promo_code=upper(trim(coalesce(p_code,''))))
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
 b:=public.hl_public_booking_availability(p_slug,p_check_in,p_check_out,p_guests);
 select * into strict e from public.hotel_booking_engines where slug=lower(trim(p_slug)) and enabled;
 v_nights:=p_check_out-p_check_in;v_currency:=b->>'currency';v_factor:=coalesce((b->'pricing'->>'final_multiplier')::numeric,1);
 select coalesce(jsonb_agg(o.offer order by (o.offer->>'total')::numeric,o.offer->>'key'),'[]') into v_rows
 from (
 select r offer from jsonb_array_elements(b->'rooms') r
 union all
 select r||jsonb_build_object('key',r->>'key'||':plan:'||p.id::text,'rate_plan_id',p.id,'rate_plan_name',p.public_name,'cancellation_policy',private.hl_plan_policy_terms(cp),'available_count',least((r->>'available_count')::integer,quota.remaining),'extra_guest_net',greatest(0,p_guests-p.included_guests)*p.extra_guest_net*v_nights,'net_total',n.net,'tax_amount',round(n.net*(v_factor-1),2),'total',n.net+round(n.net*(v_factor-1),2),'net_price',round(n.net/v_nights,2),'price',round(n.net/v_nights*v_factor,2),'final_price',round(n.net/v_nights*v_factor,2))
 from jsonb_array_elements(b->'rooms') r
 join public.hotel_direct_rate_plans p on p.property_id=e.property_id and private.hl_direct_rate_plan_matches(p,r->>'type',p_check_in,p_check_out,v_currency,p_promo_code)
 left join public.hotel_cancellation_policies cp on cp.id=p.cancellation_policy_id and cp.property_id=e.property_id and cp.active and cp.visible_in_booking_engine and cp.archived_at is null
 cross join lateral (select private.hl_plan_quota_remaining(p,p_check_in,p_check_out) remaining) quota
 cross join lateral (select private.hl_plan_net_total(p,(r->>'net_total')::numeric,v_nights,p_guests) net) n
 where quota.remaining>0 and n.net>0 and (p.cancellation_policy_id is null or cp.id is not null and not coalesce(cp.prepayment_required,false))
 ) o;
 return b||jsonb_build_object('rooms',v_rows);
end $function$
;
CREATE OR REPLACE FUNCTION public.hl_public_booking_create_validated(p_slug text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  e public.hotel_booking_engines%rowtype;
  cp public.hotel_cancellation_policies%rowtype;
  result jsonb;
  nm text:=btrim(coalesce(p_payload->>'name',''));
  em text:=btrim(coalesce(p_payload->>'email',''));
  ph text:=btrim(coalesce(p_payload->>'phone',''));
begin
  if char_length(nm)<3 or char_length(nm)>160 or nm !~ '[[:alpha:]][^[:space:]]*[[:space:]]+[^[:space:]]*[[:alpha:]]' then
    raise exception 'Completá los datos obligatorios del titular.';
  end if;
  if char_length(em)>180 or em !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Completá los datos obligatorios del titular.';
  end if;
  if char_length(ph)>80 or ph !~ '^[+]?[0-9().[:space:]-]+$' then
    raise exception 'Completá los datos obligatorios del titular.';
  end if;
  if char_length(regexp_replace(ph,'[^0-9]','','g'))<7 or char_length(regexp_replace(ph,'[^0-9]','','g'))>15 then
    raise exception 'Completá los datos obligatorios del titular.';
  end if;
  if coalesce(p_payload->'accepted_terms','false'::jsonb)<>'true'::jsonb then
    raise exception 'Debés aceptar las condiciones de la reserva.';
  end if;
  if coalesce(p_payload->>'guests','') !~ '^([1-9]|1[0-9]|20)$' then
    raise exception 'La cantidad de huéspedes no es válida.';
  end if;
  select * into e from public.hotel_booking_engines where slug=lower(trim(p_slug)) and enabled=true for share;
  if not found then raise exception 'Motor no disponible'; end if;
  select * into cp from public.hotel_cancellation_policies where property_id=e.property_id and active=true and visible_in_booking_engine=true and archived_at is null order by is_default desc,created_at asc,id asc limit 1 for share;
  if nullif(p_payload->>'rate_plan_id','') is not null and exists(select 1 from public.hotel_direct_rate_plans where property_id=e.property_id and id=(p_payload->>'rate_plan_id')::uuid and cancellation_policy_id is not null) then
    select cp0.* into cp from public.hotel_direct_rate_plans p join public.hotel_cancellation_policies cp0 on cp0.id=p.cancellation_policy_id and cp0.property_id=p.property_id where p.property_id=e.property_id and p.id=(p_payload->>'rate_plan_id')::uuid and p.active and cp0.active and cp0.visible_in_booking_engine and cp0.archived_at is null for share of cp0;
    if not found then raise exception 'HL_BOOKING_PRICE_CHANGED';end if;
  end if;
  if coalesce(e.payment_mode,'')<>'at_property' or coalesce(cp.prepayment_required,false) then
    raise exception 'El pago anticipado todavía no está disponible.';
  end if;
  result:=public.hl_public_booking_create(p_slug,p_payload);
  return result;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hl_public_booking_create(p_slug text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  e public.hotel_booking_engines%rowtype;
  h public.habitaciones%rowtype;
  r public.reservas%rowtype;
  cp public.hotel_cancellation_policies%rowtype;
  v public.hotel_vouchers%rowtype;
  v_in date; v_out date; v_guests integer; v_nights integer;
  v_total numeric; v_subtotal numeric; v_tax numeric:=0; v_regular_total numeric; v_nightly numeric;
  v_name text; v_email text; v_phone text; v_type text; v_request text; v_existing bigint; v_channel_code text; v_manage uuid;
  v_rooming jsonb; v_matrimonial integer; v_individual integer; v_policy_snapshot jsonb;
  v_voucher_slug text; v_voucher_snapshot jsonb; v_voucher_used integer:=0; v_currency text;
  v_plan public.hotel_direct_rate_plans%rowtype; v_plan_id uuid; v_plan_source text; v_plan_details jsonb; v_base_avg numeric;
  v_contract jsonb; v_tax_enabled boolean:=false; v_tax_rate numeric:=0; v_applied_tax_rate numeric:=0;
begin
  select * into e from public.hotel_booking_engines where slug=lower(trim(p_slug)) and enabled=true;
  if not found then raise exception 'Motor no disponible'; end if;

  v_contract:=private.hl_property_pricing_contract(e.property_id);
  v_tax_enabled:=coalesce((v_contract->>'taxes_enabled')::boolean,false);
  v_tax_rate:=coalesce((v_contract->>'vat_rate')::numeric,0);

  select * into cp from public.hotel_cancellation_policies
  where property_id=e.property_id and active=true and visible_in_booking_engine=true and archived_at is null
  order by is_default desc,created_at asc,id asc limit 1;

  v_policy_snapshot:=jsonb_build_object(
    'id',cp.id,'code',cp.code,'name',cp.name,'description',case when cp.id is null then e.cancellation_policy else cp.description end,'policy_type',cp.policy_type,'language',cp.language,'currency',cp.currency,
    'cancellation_rules',cp.cancellation_rules,'no_show_rule',cp.no_show_rule,'early_checkout_rule',cp.early_checkout_rule,
    'prepayment_required',cp.prepayment_required,'prepayment_percent',cp.prepayment_percent,'captured_at',now(),'accepted_terms',coalesce(p_payload->'accepted_terms'='true'::jsonb,false),'accepted_at',case when p_payload->'accepted_terms'='true'::jsonb then now() else null end
  );

  v_request:=coalesce(nullif(trim(coalesce(p_payload->>'request_id','')),''),gen_random_uuid()::text);
  perform pg_advisory_xact_lock(hashtextextended(e.id::text||':'||v_request,0));

  select reservation_id,manage_token into v_existing,v_manage
  from public.hotel_public_booking_requests
  where engine_id=e.id and request_key=v_request;
  if found then
    select * into r from public.reservas where id=v_existing;
    return jsonb_build_object(
      'id',r.id,'numero_reserva',r.numero_reserva,'status',r.estado,'property_id',r.property_id,
      'room_type',coalesce((r.habitaciones_detalle->0->>'categoria_vendida'),'Habitación'),
      'rooming',coalesce(r.habitaciones_detalle->0->'rooming',jsonb_build_object('matrimonial',0,'individual',0)),
      'check_in',r.fecha_entrada,'check_out',r.fecha_salida,'nights',r.noches,'subtotal',r.subtotal,'total',r.precio_total,'currency',r.moneda,
      'manage_token',v_manage,'cancellation_policy',r.cancellation_policy_snapshot,'voucher',r.voucher_snapshot,'idempotent_replay',true
    );
  end if;

  v_in:=nullif(p_payload->>'check_in','')::date;
  v_out:=nullif(p_payload->>'check_out','')::date;
  v_guests:=greatest(1,coalesce(nullif(p_payload->>'guests','')::integer,1));
  v_name:=trim(coalesce(p_payload->>'name',''));
  v_email:=nullif(trim(coalesce(p_payload->>'email','')),'');
  v_phone:=nullif(trim(coalesce(p_payload->>'phone','')),'');
  v_type:=nullif(trim(coalesce(p_payload->>'room_type','')),'');
  v_voucher_slug:=nullif(lower(trim(coalesce(p_payload->>'voucher_slug',''))),'');
  v_plan_id:=nullif(p_payload->>'rate_plan_id','')::uuid;
  v_matrimonial:=greatest(0,least(8,coalesce(nullif(p_payload->'rooming'->>'matrimonial','')::integer,0)));
  v_individual:=greatest(0,least(8,coalesce(nullif(p_payload->'rooming'->>'individual','')::integer,0)));
  v_rooming:=jsonb_build_object('matrimonial',v_matrimonial,'individual',v_individual);

  if v_name='' then raise exception 'Falta el nombre del huésped'; end if;
  if v_email is null then raise exception 'Falta el email del huésped'; end if;
  if v_type is null then raise exception 'Falta el tipo de habitación'; end if;
  if v_in is null or v_out is null then raise exception 'Faltan fechas'; end if;

  v_nights:=v_out-v_in;
  if v_nights<e.min_nights then raise exception 'Estadía mínima de % noche(s)',e.min_nights; end if;
  if v_in<current_date+e.min_advance_days or v_in>current_date+e.max_advance_days then raise exception 'Fecha de entrada no disponible'; end if;
  if coalesce((e.room_type_rules->v_type->>'enabled')::boolean,true)=false then raise exception 'Ese tipo de habitación no se vende online'; end if;

  if v_plan_id is not null then
    if v_voucher_slug is not null then raise exception 'No se pueden combinar planes y vouchers.';end if;
    if jsonb_typeof(p_payload->'expected_total') is distinct from 'number' then raise exception 'HL_BOOKING_QUOTE_REQUIRED';end if;
    select * into v_plan from public.hotel_direct_rate_plans where property_id=e.property_id and id=v_plan_id for share;
    if not found or not coalesce(private.hl_direct_rate_plan_matches(v_plan,v_type,v_in,v_out,coalesce(v_contract->>'rate_currency','ARS'),p_payload->>'promo_code'),false) then raise exception 'HL_BOOKING_PRICE_CHANGED';end if;
  end if;
  if v_plan_id is not null and v_plan.cancellation_policy_id is not null then
    select * into cp from public.hotel_cancellation_policies where property_id=e.property_id and id=v_plan.cancellation_policy_id and active and visible_in_booking_engine and archived_at is null for share;
    if not found or coalesce(cp.prepayment_required,false) or private.hl_plan_policy_terms(cp) is distinct from p_payload->'expected_plan_policy' then raise exception 'HL_BOOKING_PRICE_CHANGED';end if;
    v_policy_snapshot:=private.hl_plan_policy_terms(cp)||jsonb_build_object('captured_at',now(),'accepted_terms',true,'accepted_at',now());
  elsif v_plan_id is not null and p_payload->'expected_plan_policy' is not null and p_payload->'expected_plan_policy'<>'null'::jsonb then raise exception 'HL_BOOKING_PRICE_CHANGED';end if;
  if v_voucher_slug is not null then
    select * into v from public.hotel_vouchers
    where property_id=e.property_id and slug=v_voucher_slug and active=true
      and coalesce((visibility->>'booking_engine')::boolean,true)=true;
    if not found then raise exception 'Voucher no disponible'; end if;
    if v.stay_type<>'overnight' then raise exception 'Este voucher no genera una reserva con noches'; end if;
    if v.nights>0 and v_nights<>v.nights then raise exception 'Este voucher requiere % noche(s)',v.nights; end if;
    if v.validity_mode='limited' and (v_in<v.valid_from or (v_out-1)>v.valid_to) then raise exception 'Las fechas están fuera de la vigencia del voucher'; end if;
    if v.room_type is not null and trim(v.room_type)<>'' and lower(v_type)<>lower(trim(v.room_type)) then raise exception 'El voucher no aplica al tipo de habitación elegido'; end if;

    perform pg_advisory_xact_lock(hashtextextended('voucher:'||v.id::text,0));
    if v.inventory_mode='total' then
      select count(*)::integer into v_voucher_used from public.reservas x
      where x.voucher_id=v.id and coalesce(x.estado,'') not in ('cancelada','finalizada');
      if v_voucher_used>=coalesce(v.inventory_quantity,0) then raise exception 'El voucher está agotado'; end if;
    elsif v.inventory_mode='daily' then
      select count(*)::integer into v_voucher_used from public.reservas x
      where x.voucher_id=v.id and x.fecha_entrada=v_in and coalesce(x.estado,'') not in ('cancelada','finalizada');
      if v_voucher_used>=coalesce(v.inventory_quantity,0) then raise exception 'No queda inventario de voucher para esa fecha'; end if;
    end if;

    v_voucher_snapshot:=jsonb_build_object(
      'id',v.id,'name',v.name,'slug',v.slug,'description',v.description,'commercial_conditions',v.commercial_conditions,
      'price_mode',v.price_mode,'price',v.price,'currency',v.currency,'tax_included',v.tax_included,'tax_percent',v.tax_percent,
      'date_mode',v.date_mode,'stay_type',v.stay_type,'nights',v.nights,'room_type',v.room_type,
      'inventory_mode',v.inventory_mode,'inventory_quantity',v.inventory_quantity,'validity_mode',v.validity_mode,
      'valid_from',v.valid_from,'valid_to',v.valid_to,'captured_at',now()
    );
  end if;

  select h0.* into h
  from public.habitaciones h0
  where h0.property_id=e.property_id
    and coalesce(h0.activa,true)=true
    and coalesce(h0.online_bookable,true)=true
    and h0.estado<>'mantenimiento'
    and coalesce(h0.descripcion,'') not like '[QA-PLANNING-LOAD-%'
    and coalesce(h0.capacidad,1)>=v_guests
    and lower(coalesce(nullif(trim(h0.tipo),''),'Habitación'))=lower(v_type)
    and (case when coalesce((p_payload->>'bed_layout_unspecified')::boolean,false) then jsonb_array_length(private.hl_booking_room_beds(h0))=0 when v_matrimonial+v_individual>0 then private.hl_booking_room_beds(h0) @> jsonb_build_array(v_rooming) else true end)
    and not exists(
      select 1 from public.reservas x
      where x.property_id=e.property_id
        and coalesce(x.no_show,false)=false
        and coalesce(x.estado,'') not in ('cancelada','finalizada')
        and (x.habitacion_id=h0.id or h0.id=any(coalesce(x.habitaciones_ids,'{}'::bigint[])))
        and public.hl_reservation_room_start_date(x.habitaciones_detalle,h0.id,x.fecha_entrada)<v_out
        and public.hl_reservation_room_effective_end_date(x.habitaciones_detalle,x.room_checkout_dates,h0.id,x.fecha_salida)>v_in
    )
    and not exists(
      select 1 from public.bloqueos b
      where b.property_id=e.property_id and b.habitacion_id=h0.id
        and b.fecha_desde<v_out and b.fecha_hasta>v_in
    )
    and private.hl_rate_restriction_reason(e.property_id,h0.id,v_in,v_out) is null
    and not exists(select 1 from private.hl_calendar_room_nightly_pricing(e.property_id,h0.id,v_in,v_out) n where n.price is null)
  order by (select q.net_total from private.hl_calendar_room_pricing(e.property_id,h0.id,v_in,v_out) q),h0.id
  limit 1
  for update of h0;
  if not found then raise exception 'Ese tipo de habitación o configuración de camas acaba de dejar de estar disponible'; end if;
  if v_matrimonial+v_individual=0 and jsonb_array_length(private.hl_booking_room_beds(h))>0 then v_rooming:=private.hl_booking_room_beds(h)->0;end if;

  select q.net_total into v_regular_total
  from private.hl_calendar_room_pricing(e.property_id,h.id,v_in,v_out) q;

  if v_voucher_slug is null then
    v_subtotal:=case when v_plan_id is null then round(v_regular_total,2) else private.hl_plan_net_total(v_plan,round(v_regular_total,2),v_nights,v_guests) end;
    v_applied_tax_rate:=case when v_tax_enabled then v_tax_rate else 0 end;
    v_tax:=case when v_tax_enabled then round(v_subtotal*v_applied_tax_rate/100,2) else 0 end;
    v_total:=round(v_subtotal+v_tax,2);
    v_currency:=coalesce(v_contract->>'rate_currency','ARS');
  elsif v.price_mode='free' then
    v_subtotal:=0;v_total:=0;v_tax:=0;v_applied_tax_rate:=0;v_currency:=v.currency;
  elsif v.tax_included and v.tax_percent>0 then
    v_total:=round(v.price,2);
    v_subtotal:=round(v_total/(1+(v.tax_percent/100)),2);
    v_tax:=round(v_total-v_subtotal,2);
    v_applied_tax_rate:=v.tax_percent;
    v_currency:=v.currency;
  elsif not v.tax_included and v.tax_percent>0 then
    v_subtotal:=round(v.price,2);
    v_tax:=round(v_subtotal*(v.tax_percent/100),2);
    v_total:=round(v_subtotal+v_tax,2);
    v_applied_tax_rate:=v.tax_percent;
    v_currency:=v.currency;
  else
    v_subtotal:=round(v.price,2);v_total:=round(v.price,2);v_tax:=0;v_applied_tax_rate:=0;v_currency:=v.currency;
  end if;

  v_nightly:=case when v_nights>0 then round(v_subtotal/v_nights,6) else 0 end;
  if v_plan_id is not null then
    select avg(n.price),case when count(distinct n.rate_source)=1 then min(n.rate_source) else 'mixed' end into v_base_avg,v_plan_source from private.hl_calendar_room_nightly_pricing(e.property_id,h.id,v_in,v_out)n;
    select jsonb_agg(jsonb_build_object('fecha',n.stay_date,'tarifa_neta',case when v_plan.price_mode='fixed' then v_plan.value else round(n.price*(1+v_plan.value/100),6) end,'fuente','direct_rate_plan') order by n.stay_date) into v_plan_details from private.hl_calendar_room_nightly_pricing(e.property_id,h.id,v_in,v_out)n;
  end if;
  v_channel_code:='motor:'||e.slug||':'||left(v_request,36);

  insert into public.reservas(
    property_id,habitacion_id,habitaciones_ids,habitaciones_detalle,nombre_huesped,email_huesped,telefono_huesped,
    fecha_entrada,fecha_salida,cantidad_huespedes,estado,tarifa_noche,noches,subtotal,
    precio_sin_impuestos_nacionales,iva_porcentaje,iva_importe,impuestos_desglosados,
    precio_total,moneda,canal_reserva,codigo_canal,tipo_estadia,notas,
    cancellation_policy_id,cancellation_policy_snapshot,voucher_id,voucher_snapshot
  ) values(
    e.property_id,h.id,array[h.id],
    jsonb_build_array(jsonb_build_object(
      'habitacion_id',h.id,
      'nombre',h.nombre,
      'categoria_asignada',coalesce(nullif(trim(h.tipo),''),'Habitación'),
      'categoria_vendida',v_type,
      'huespedes',v_guests,
      'tarifa_noche',v_nightly,
      'tarifa_fuente',case when v_plan_id is null then 'calendar_room' else v_plan_source end,
      'tarifa_manual',false,
      'rooming',v_rooming
    )||case when v_plan_id is null then '{}'::jsonb else jsonb_build_object('rate_plan_id',v_plan.id,'rate_plan_name',v_plan.public_name,'direct_plan_code',p_payload->>'promo_code','direct_rate_plan_snapshot',jsonb_build_object('id',v_plan.id,'name',v_plan.public_name,'mode',v_plan.price_mode,'value',v_plan.value,'currency',v_currency),'tarifa_base_noche',v_base_avg,'rate_plan_adjustment_booked_per_night',v_nightly-v_base_avg,'tarifas_por_noche',v_plan_details) end),
    v_name,v_email,v_phone,v_in,v_out,v_guests,'confirmada',v_nightly,v_nights,v_subtotal,
    v_subtotal,v_applied_tax_rate,v_tax,v_applied_tax_rate>0,
    v_total,v_currency,'Motor web',v_channel_code,'overnight',
    case when v_plan_id is not null then 'Reserva creada desde motor web · Plan '||v_plan.public_name when v_voucher_slug is null then 'Reserva creada desde motor web' else 'Reserva creada desde motor web · Voucher '||v.name end,
    cp.id,v_policy_snapshot,case when v_voucher_slug is null then null else v.id end,v_voucher_snapshot
  ) returning * into r;

  insert into public.hotel_public_booking_requests(engine_id,request_key,reservation_id)
  values(e.id,v_request,r.id)
  returning manage_token into v_manage;

  return jsonb_build_object(
    'id',r.id,'numero_reserva',r.numero_reserva,'status',r.estado,'property_id',r.property_id,
    'room_type',v_type,'rooming',v_rooming,'check_in',r.fecha_entrada,'check_out',r.fecha_salida,'nights',r.noches,
    'regular_total',round(v_regular_total,2),'subtotal',r.subtotal,'tax_amount',r.iva_importe,
    'total',r.precio_total,'currency',r.moneda,'payment_mode',e.payment_mode,
    'deposit_percent',e.deposit_percent,'manage_token',v_manage,'cancellation_policy',v_policy_snapshot,
    'voucher',v_voucher_snapshot,'rate_plan_name',case when v_plan_id is not null then v_plan.public_name end,'idempotent_replay',false
  );
end;
$function$
;
