-- Direct rate plans and optional maximum stay. No automatic repricing of existing reservations.
alter table public.hotel_rate_calendar add column max_stay integer check(max_stay between 1 and 365);
alter table public.hotel_rate_calendar add constraint hl_rate_stay_range check(max_stay is null or max_stay>=min_stay);
create table public.hotel_direct_rate_plans (
 id uuid primary key default extensions.gen_random_uuid(),
 property_id uuid not null references public.properties(id),
 name text not null check(length(trim(name)) between 1 and 120),
 public_name text not null check(length(trim(public_name)) between 1 and 120),
 active boolean not null default false,
 room_type text,
 price_mode text not null check(price_mode in ('percent','fixed')),
 value numeric(16,6) not null,
 currency text check(currency in ('ARS','USD')),
 valid_from date not null,
 valid_to date not null,
 min_nights integer not null default 1 check(min_nights between 1 and 365),
 max_nights integer not null default 365 check(max_nights between 1 and 365),
 min_advance integer not null default 0 check(min_advance between 0 and 365),
 max_advance integer not null default 365 check(max_advance between 0 and 365),
 promo_code text check(promo_code is null or promo_code~'^[A-Z0-9_-]{1,40}$'),
 created_at timestamptz not null default now(),
 check(valid_to>=valid_from and max_nights>=min_nights and max_advance>=min_advance),
 check((price_mode='percent' and value>-100 and value<=500 and currency is null) or (price_mode='fixed' and value>0 and value<=999999999 and currency is not null))
);
create unique index hl_direct_rate_plan_name on public.hotel_direct_rate_plans(property_id,lower(trim(name)));
create index hl_direct_rate_plan_active on public.hotel_direct_rate_plans(property_id,active);
alter table public.hotel_direct_rate_plans enable row level security;
revoke all on public.hotel_direct_rate_plans from public,anon,authenticated;
grant select on public.hotel_direct_rate_plans to authenticated;
grant insert(property_id,name,public_name,active,room_type,price_mode,value,currency,valid_from,valid_to,min_nights,max_nights,min_advance,max_advance,promo_code) on public.hotel_direct_rate_plans to authenticated;
grant update(name,public_name,active,room_type,price_mode,value,currency,valid_from,valid_to,min_nights,max_nights,min_advance,max_advance,promo_code) on public.hotel_direct_rate_plans to authenticated;
create policy hl_direct_rate_plans_read on public.hotel_direct_rate_plans for select to authenticated using(private.hl_operational_property_access(property_id) and private.user_has_property_role(property_id,array['owner','manager','revenue']));
create policy hl_direct_rate_plans_create on public.hotel_direct_rate_plans for insert to authenticated with check(private.hl_operational_property_access(property_id) and private.user_has_property_role(property_id,array['owner','manager','revenue']));
create policy hl_direct_rate_plans_update on public.hotel_direct_rate_plans for update to authenticated using(private.hl_operational_property_access(property_id) and private.user_has_property_role(property_id,array['owner','manager','revenue'])) with check(private.hl_operational_property_access(property_id) and private.user_has_property_role(property_id,array['owner','manager','revenue']));
create function private.hl_direct_rate_plan_matches(p public.hotel_direct_rate_plans,p_type text,p_in date,p_out date,p_currency text,p_code text)
returns boolean language sql stable set search_path to '' as $$
select p.active and (p.room_type is null or lower(trim(p.room_type))=lower(trim(p_type))) and p_in>=p.valid_from and p_out-1<=p.valid_to and p_out-p_in between p.min_nights and p.max_nights and p_in-current_date between p.min_advance and p.max_advance and (p.price_mode='percent' or p.currency=p_currency) and (p.promo_code is null or p.promo_code=upper(trim(coalesce(p_code,''))))
$$;
revoke all on function private.hl_direct_rate_plan_matches(public.hotel_direct_rate_plans,text,date,date,text,text) from public,anon,authenticated;
create function private.hl_direct_rate_plan_net(p public.hotel_direct_rate_plans,p_base numeric,p_nights integer) returns numeric language sql immutable set search_path to '' as $$
select round(case when p.price_mode='fixed' then p.value*p_nights else p_base*(1+p.value/100) end,2)
$$;
revoke all on function private.hl_direct_rate_plan_net(public.hotel_direct_rate_plans,numeric,integer) from public,anon,authenticated;
-- Use the existing availability contract for every plan, not a parallel inventory.
create function public.hl_public_booking_plan_availability(p_slug text,p_check_in date,p_check_out date,p_guests integer,p_promo_code text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare b jsonb; e public.hotel_booking_engines%rowtype; v_rows jsonb; v_nights integer; v_currency text; v_factor numeric;
begin
 b:=public.hl_public_booking_availability(p_slug,p_check_in,p_check_out,p_guests);
 select * into strict e from public.hotel_booking_engines where slug=lower(trim(p_slug)) and enabled;
 v_nights:=p_check_out-p_check_in;v_currency:=b->>'currency';v_factor:=coalesce((b->'pricing'->>'final_multiplier')::numeric,1);
 select coalesce(jsonb_agg(o.offer order by (o.offer->>'total')::numeric,o.offer->>'key'),'[]') into v_rows
 from (
 select r offer from jsonb_array_elements(b->'rooms') r
 union all
 select r||jsonb_build_object('key',r->>'key'||':plan:'||p.id::text,'rate_plan_id',p.id,'rate_plan_name',p.public_name,'net_total',n.net,'tax_amount',round(n.net*(v_factor-1),2),'total',n.net+round(n.net*(v_factor-1),2),'net_price',round(n.net/v_nights,2),'price',round(n.net/v_nights*v_factor,2),'final_price',round(n.net/v_nights*v_factor,2))
 from jsonb_array_elements(b->'rooms') r
 join public.hotel_direct_rate_plans p on p.property_id=e.property_id and private.hl_direct_rate_plan_matches(p,r->>'type',p_check_in,p_check_out,v_currency,p_promo_code)
 cross join lateral (select private.hl_direct_rate_plan_net(p,(r->>'net_total')::numeric,v_nights) net) n
 ) o;
 return b||jsonb_build_object('rooms',v_rows);
end $$;
revoke all on function public.hl_public_booking_plan_availability(text,date,date,integer,text) from public,anon,authenticated;
grant execute on function public.hl_public_booking_plan_availability(text,date,date,integer,text) to anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION private.hl_rate_restriction_reason(p_property_id uuid, p_room_id bigint, p_start date, p_end date, p_sell_start date DEFAULT NULL::date, p_check_arrival boolean DEFAULT true)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
select case when p_end<=p_start then 'invalid'
 when coalesce(bool_or(stop_sell) filter(where stay_date>=coalesce(p_sell_start,p_start) and stay_date<p_end),false) then 'stop_sell'
 when p_check_arrival and coalesce(bool_or(closed_to_arrival) filter(where stay_date=p_start),false) then 'cta'
 when coalesce(max(min_stay) filter(where stay_date>=coalesce(p_sell_start,p_start) and stay_date<p_end),1)>p_end-p_start then 'min_stay'
 when coalesce(min(max_stay) filter(where stay_date>=coalesce(p_sell_start,p_start) and stay_date<p_end),365)<p_end-p_start and count(max_stay) filter(where stay_date>=coalesce(p_sell_start,p_start) and stay_date<p_end)>0 then 'max_stay'
 when coalesce(bool_or(closed_to_departure) filter(where stay_date=p_end),false) then 'ctd'
 else null end
from public.hotel_rate_calendar where property_id=p_property_id and habitacion_id=p_room_id and stay_date>=p_start and stay_date<=p_end
$function$
;
CREATE OR REPLACE FUNCTION private.hl_assert_rate_restrictions(p_property_id uuid, p_room_id bigint, p_start date, p_end date, p_sell_start date DEFAULT NULL::date, p_check_arrival boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'private'
AS $function$
declare v text;
begin
 v:=private.hl_rate_restriction_reason(p_property_id,p_room_id,p_start,p_end,p_sell_start,p_check_arrival);
 if v is not null then raise exception using errcode='P0001',message=case v when 'stop_sell' then 'Hay una restricción Stop Sell activa dentro de la estadía.' when 'cta' then 'La fecha de llegada está cerrada a arribos (CTA).' when 'ctd' then 'La fecha de salida está cerrada a partidas (CTD).' when 'min_stay' then 'No se cumple la estadía mínima del calendario.' when 'max_stay' then 'La estadía supera el máximo del calendario.' else 'Rango de estadía inválido.' end; end if;
end $function$
;
CREATE OR REPLACE FUNCTION private.hl_capture_rate_calendar_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b jsonb; a jsonb; p uuid; h bigint; d date;
begin
 if tg_op<>'INSERT' then b:=jsonb_build_object('price',old.price,'min_stay',old.min_stay,'max_stay',old.max_stay,'stop_sell',old.stop_sell,'closed_to_arrival',old.closed_to_arrival,'closed_to_departure',old.closed_to_departure);end if;
 if tg_op<>'DELETE' then a:=jsonb_build_object('price',new.price,'min_stay',new.min_stay,'max_stay',new.max_stay,'stop_sell',new.stop_sell,'closed_to_arrival',new.closed_to_arrival,'closed_to_departure',new.closed_to_departure);end if;
 if tg_op='UPDATE' and b is not distinct from a and (new.property_id,new.habitacion_id,new.stay_date) is not distinct from (old.property_id,old.habitacion_id,old.stay_date) then return new;end if;
 if tg_op='DELETE' then p:=old.property_id;h:=old.habitacion_id;d:=old.stay_date;else p:=new.property_id;h:=new.habitacion_id;d:=new.stay_date;end if;
 insert into public.hotel_rate_calendar_history(property_id,habitacion_id,stay_date,actor_id,operation,before_values,after_values) values(p,h,d,auth.uid(),tg_op,b,a);
 if tg_op='DELETE' then return old;end if;return new;
end $function$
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
    v_subtotal:=case when v_plan_id is null then round(v_regular_total,2) else private.hl_direct_rate_plan_net(v_plan,round(v_regular_total,2),v_nights) end;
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
    )||case when v_plan_id is null then '{}'::jsonb else jsonb_build_object('rate_plan_id',v_plan.id,'rate_plan_name',v_plan.public_name,'direct_rate_plan_snapshot',jsonb_build_object('id',v_plan.id,'name',v_plan.public_name,'mode',v_plan.price_mode,'value',v_plan.value,'currency',v_currency),'tarifa_base_noche',v_base_avg,'rate_plan_adjustment_booked_per_night',v_nightly-v_base_avg,'tarifas_por_noche',v_plan_details) end),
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
