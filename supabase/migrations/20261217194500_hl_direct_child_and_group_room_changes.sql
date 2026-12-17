-- Public composition uses the same per-property age policy as reception.
create function private.hl_direct_party(pid uuid, guests int, ages jsonb)
returns jsonb language plpgsql stable set search_path='' as $$
declare lim int; children int; shared int;
begin
 if guests is null or guests not between 1 and 20 or jsonb_typeof(ages) is distinct from 'array' then raise exception 'HL_CHILD_INVALID';end if;
 children:=jsonb_array_length(ages);
 if children>=guests or exists(select from jsonb_array_elements(ages) a where jsonb_typeof(a)<>'number' or a::text !~ '^[0-9]{1,3}$' or (a::text)::int>215) then raise exception 'HL_CHILD_INVALID';end if;
 lim:=coalesce((select free_through_months from public.hl_reception_child_policy where property_id=pid),36);
 select count(*) into shared from jsonb_array_elements_text(ages) a where a::int<=lim;
 if shared>guests-children then raise exception 'HL_CHILD_INVALID';end if;
 return jsonb_build_object('adultos',guests-children,'menores',children,'shared_children',shared,'child_ages_months',ages,'places',guests-shared);
end $$;
revoke all on function private.hl_direct_party(uuid,int,jsonb) from public,anon,authenticated;
create function public.hl_public_booking_party_availability(p_slug text,p_check_in date,p_check_out date,p_guests int,p_child_ages jsonb,p_promo_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.hotel_booking_engines; party jsonb; b jsonb; offer jsonb; rows jsonb:='[]'; places int; kids int; fee numeric; n numeric; tax numeric; factor numeric; nights int; meta public.hotel_room_types; plan public.hotel_direct_rate_plans;
begin
 if not private.hl_motor_available(p_slug) then raise exception 'Motor no disponible';end if;
 select * into strict e from public.hotel_booking_engines where slug=lower(trim(p_slug)) and enabled;
 if p_child_ages is null and e.room_type_rules->'__hl_search_v1'->>'mode' is distinct from 'split' then return public.hl_public_booking_plan_availability(p_slug,p_check_in,p_check_out,p_guests,p_promo_code);end if;
 p_child_ages:=coalesce(p_child_ages,'[]'::jsonb);
 if e.room_type_rules->'__hl_search_v1'->>'mode' is distinct from 'split' then raise exception 'HL_CHILD_INVALID';end if;
 party:=private.hl_direct_party(e.property_id,p_guests,p_child_ages);
 places:=(party->>'places')::int;kids:=(party->>'menores')::int-(party->>'shared_children')::int;
 b:=public.hl_public_booking_plan_availability(p_slug,p_check_in,p_check_out,places,p_promo_code);
 factor:=coalesce((b#>>'{pricing,final_multiplier}')::numeric,1);nights:=p_check_out-p_check_in;
 for offer in select value from jsonb_array_elements(b->'rooms') loop
  select * into meta from public.hotel_room_types where property_id=e.property_id and trim(name)=offer->>'type' and active and online_bookable order by id limit 1;
  if found and ((party->>'adultos')::int>meta.adults or kids>meta.children) then continue;end if;
  select coalesce(sum(value::numeric),0) into fee from jsonb_each_text(private.hl_pax_cost(e.property_id,offer->>'type',p_check_in,p_check_out,places,kids,b->>'currency'));
  if nullif(offer->>'rate_plan_id','') is not null then
   select * into plan from public.hotel_direct_rate_plans where property_id=e.property_id and id=(offer->>'rate_plan_id')::uuid;
   if plan.extra_guest_net>0 then fee:=0;end if;
  end if;
  if fee>0 then
   n:=round((offer->>'net_total')::numeric+fee,2);tax:=round(n*(factor-1),2);
   offer:=offer||jsonb_build_object('net_total',n,'tax_amount',tax,'total',n+tax,'price',round((n+tax)/nights,2),'final_price',round((n+tax)/nights,2),'net_price',round(n/nights,2),'lowest_price',null,'occupancy_fee',round(fee,2));
  end if;
  rows:=rows||jsonb_build_array(offer);
 end loop;
 return b||jsonb_build_object('rooms',rows,'party',party);
end $$;
revoke all on function public.hl_public_booking_party_availability(text,date,date,int,jsonb,text) from public;
grant execute on function public.hl_public_booking_party_availability(text,date,date,int,jsonb,text) to anon,authenticated;

CREATE OR REPLACE FUNCTION public.hl_public_booking_config(p_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  e public.hotel_booking_engines%rowtype;
  p public.properties%rowtype;
  w public.hotel_websites%rowtype;
  v_default jsonb;
  v_policies jsonb;
  v_vouchers jsonb;
  v_room_types jsonb;
begin
  select * into e from public.hotel_booking_engines where slug=lower(trim(p_slug)) and (private.hl_motor_available(p_slug) or (private.hl_catalog_access(property_id,'website_booking') and exists(select from public.hotel_websites ws where ws.property_id=hotel_booking_engines.property_id and ws.mode='managed' and ws.enabled)));
  if not found then raise exception 'Motor no disponible'; end if;
  select * into p from public.properties where id=e.property_id;
  select * into w from public.hotel_websites where property_id=e.property_id;
  select to_jsonb(cp) into v_default from public.hotel_cancellation_policies cp where cp.property_id=e.property_id and cp.active=true and cp.visible_in_booking_engine=true and cp.archived_at is null order by cp.is_default desc,cp.created_at asc,cp.id asc limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('id',cp.id,'code',cp.code,'name',cp.name,'description',cp.description,'policy_type',cp.policy_type,'cancellation_rules',cp.cancellation_rules,'no_show_rule',cp.no_show_rule,'early_checkout_rule',cp.early_checkout_rule,'prepayment_required',cp.prepayment_required,'prepayment_percent',cp.prepayment_percent,'is_default',cp.is_default) order by cp.is_default desc,cp.name),'[]'::jsonb) into v_policies from public.hotel_cancellation_policies cp where cp.property_id=e.property_id and cp.active=true and cp.visible_in_booking_engine=true and cp.archived_at is null;
  select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,'slug',v.slug,'language',v.language,'description',v.description,'image_url',v.image_url,'commercial_conditions',v.commercial_conditions,'price_mode',v.price_mode,'price',v.price,'currency',v.currency,'tax_included',v.tax_included,'tax_percent',v.tax_percent,'date_mode',v.date_mode,'stay_type',v.stay_type,'nights',v.nights,'room_type',v.room_type,'inventory_mode',v.inventory_mode,'inventory_quantity',v.inventory_quantity,'validity_mode',v.validity_mode,'valid_from',v.valid_from,'valid_to',v.valid_to,'visibility',v.visibility) order by v.sort_order,v.name),'[]'::jsonb) into v_vouchers from public.hotel_vouchers v where v.property_id=e.property_id and v.active=true and coalesce((v.visibility->>'booking_engine')::boolean,true)=true and (v.validity_mode='unlimited' or v.valid_to>=current_date);
  select coalesce(jsonb_agg(jsonb_build_object('name',q.name,'units',q.units,'from_price',q.from_price,'capacity',q.capacity,'amenities',coalesce(rt.amenities,'[]'::jsonb),'adults',rt.adults,'children',rt.children,'description',rt.description) order by q.name),'[]'::jsonb) into v_room_types from (select coalesce(nullif(trim(h.tipo),''),'Habitación') name,count(*)::int units,min(coalesce(h.precio,0)) from_price,max(coalesce(h.capacidad,2))::int capacity from public.habitaciones h where h.property_id=e.property_id and coalesce(h.activa,true)=true and coalesce(h.online_bookable,true)=true group by coalesce(nullif(trim(h.tipo),''),'Habitación')) q
  left join lateral (
    select t.amenities,t.adults,t.children,t.description from public.hotel_room_types t
    where t.property_id=e.property_id and t.active and t.online_bookable and trim(t.name)=q.name
    order by t.id limit 1
  ) rt on true
  where coalesce(e.room_type_rules->q.name->>'enabled','true') <> 'false';

  return
  jsonb_build_object(
    'slug',e.slug,'property_id',e.property_id,'name',coalesce(nullif(e.display_name,''),p.name),'city',p.city,'description',p.description,
    'currency',e.currency,'primary_color',e.primary_color,'accent_color',e.accent_color,'logo_url',e.logo_url,'hero_url',e.hero_url,
    'booking_message',e.booking_message,'confirmation_message',e.confirmation_message,'contact_phone',e.contact_phone,'contact_email',e.contact_email,
    'allowed_origins',e.allowed_origins,'min_advance_days',e.min_advance_days,'max_advance_days',e.max_advance_days,'min_nights',e.min_nights,'template',e.template
  ) ||
  jsonb_build_object(
    'cancellation_policy',coalesce(v_default->>'description',e.cancellation_policy),'default_cancellation_policy',v_default,'cancellation_policies',v_policies,
    'terms_url',e.terms_url,'privacy_url',e.privacy_url,'payment_mode',e.payment_mode,'deposit_percent',e.deposit_percent,'checkout_payment_message',e.checkout_payment_message,'room_type_rules',e.room_type_rules,
    'gallery',e.gallery,'seo_title',e.seo_title,'seo_description',e.seo_description,'allow_self_cancel',e.allow_self_cancel,'self_cancel_cutoff_hours',e.self_cancel_cutoff_hours,
    'withdrawal_button_enabled',true,'website_mode',coalesce(w.mode,'managed'),'booking_enabled',private.hl_motor_available(p_slug),'website_enabled',coalesce(w.enabled and w.mode='managed',false) and private.hl_catalog_access(e.property_id,'website_booking'),'website_custom_domain',w.custom_domain,
    'website_domain_status',coalesce(w.domain_status,'not_connected'),'website_seo_indexable',coalesce(w.seo_indexable,true),'website_seo_canonical_url',w.seo_canonical_url
  ) ||
  jsonb_build_object(
    'website_sections',coalesce(w.published_sections,w.sections,'[]'::jsonb),'website_studio_config',coalesce(w.published_studio_config,w.studio_config,'{}'::jsonb),
    'website_languages',coalesce(w.languages,array['es']::text[]),'website_default_language',coalesce(w.default_language,'es'),
    'floating_booking_enabled',coalesce(w.floating_booking_enabled,true),'floating_booking_label',coalesce(nullif(w.floating_booking_label,''),'Reservar'),
    'floating_booking_position',coalesce(w.floating_booking_position,'bottom_right'),'analytics_enabled',coalesce(w.analytics_enabled,true),
    'analytics_ga4_id',w.analytics_ga4_id,'analytics_gtm_id',w.analytics_gtm_id,'analytics_meta_pixel_id',w.analytics_meta_pixel_id,
    'website_room_types',v_room_types,'vouchers',v_vouchers,'child_free_through_months',coalesce((select free_through_months from public.hl_reception_child_policy where property_id=e.property_id),36)
  );
end;
$function$;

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
  v_party jsonb; v_total_guests int; v_paid_kids int; v_q jsonb;
  v_in date; v_out date; v_guests integer; v_nights integer;
  v_total numeric; v_subtotal numeric; v_tax numeric:=0; v_regular_total numeric; v_nightly numeric;
  v_name text; v_email text; v_phone text; v_type text; v_request text; v_existing bigint; v_channel_code text; v_manage uuid;
  v_rooming jsonb; v_matrimonial integer; v_individual integer; v_policy_snapshot jsonb;
  v_voucher_slug text; v_voucher_snapshot jsonb; v_voucher_used integer:=0; v_currency text;
  v_plan public.hotel_direct_rate_plans%rowtype; v_plan_id uuid; v_plan_source text; v_plan_details jsonb; v_base_avg numeric;
  v_contract jsonb; v_tax_enabled boolean:=false; v_tax_rate numeric:=0; v_applied_tax_rate numeric:=0;
begin
   if not private.hl_motor_available(p_slug) then raise exception 'Motor no disponible'; end if;
  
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
  v_total_guests:=v_guests;
  if p_payload ? 'child_ages_months' or (e.room_type_rules->'__hl_search_v1'->>'mode'='split' and nullif(p_payload->>'voucher_slug','') is null) then
    if e.room_type_rules->'__hl_search_v1'->>'mode' is distinct from 'split' or nullif(p_payload->>'voucher_slug','') is not null then raise exception 'HL_CHILD_INVALID';end if;
    v_party:=private.hl_direct_party(e.property_id,v_total_guests,coalesce(p_payload->'child_ages_months','[]'::jsonb));
    if (v_party->>'menores')::int is distinct from coalesce((p_payload->>'children')::int,0) then raise exception 'HL_CHILD_INVALID';end if;
    v_guests:=(v_party->>'places')::int;
    v_paid_kids:=(v_party->>'menores')::int-(v_party->>'shared_children')::int;
  elsif coalesce((p_payload->>'children')::int,0)>0 then raise exception 'HL_CHILD_INVALID';
  end if;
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
    v_policy_snapshot:=private.hl_plan_policy_terms(cp)||jsonb_build_object('captured_at',now(),'accepted_terms',coalesce(p_payload->'accepted_terms'='true'::jsonb,false),'accepted_at',case when p_payload->'accepted_terms'='true'::jsonb then now() end);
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
    and (case when e.room_type_rules->v_type->>'choose_unit'='true'
       then h0.id::text=p_payload->>'unit_id' else nullif(p_payload->>'unit_id','') is null end)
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
    if v_party is not null then
      if v_plan_id is not null then
        v_q:=private.hl_plan_room_quote(v_plan,h.id,v_in,v_out,v_guests,coalesce(v_contract->>'rate_currency','ARS'),p_payload->>'promo_code');
        if v_q is null then raise exception 'HL_BOOKING_PRICE_CHANGED';end if;
      end if;
      v_q:=private.hl_occupancy_quote(e.property_id,h.id,v_in,v_out,v_guests,v_paid_kids,coalesce(v_contract->>'rate_currency','ARS'),v_q);
      if v_q is not null then v_subtotal:=(v_q->>'net_total')::numeric;end if;
    end if;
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
    select jsonb_agg(jsonb_build_object('fecha',n.stay_date,'tarifa_neta',case when v_plan.price_mode='fixed' then v_plan.value when v_plan.price_mode='delta' then n.price+v_plan.value else round(n.price*(1+v_plan.value/100),6) end,'fuente','direct_rate_plan') order by n.stay_date) into v_plan_details from private.hl_calendar_room_nightly_pricing(e.property_id,h.id,v_in,v_out)n;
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
      'huespedes',v_total_guests,
      'tarifa_noche',v_nightly,
      'tarifa_fuente',case when v_plan_id is null then 'calendar_room' else v_plan_source end,
      'tarifa_manual',false,
      'rooming',v_rooming
    )||coalesce(v_party-'places','{}'::jsonb)||case when v_plan_id is null then '{}'::jsonb else jsonb_build_object('rate_plan_id',v_plan.id,'rate_plan_name',v_plan.public_name,'direct_plan_code',p_payload->>'promo_code','direct_rate_plan_snapshot',jsonb_build_object('id',v_plan.id,'name',v_plan.public_name,'mode',v_plan.price_mode,'value',v_plan.value,'currency',v_currency),'tarifa_base_noche',v_base_avg,'rate_plan_adjustment_booked_per_night',v_nightly-v_base_avg,'tarifas_por_noche',v_plan_details) end
      ||case when v_party is not null and v_plan_id is not null then jsonb_build_object('direct_rate_plan_snapshot',v_q->'snapshot','occupancy_checked',true) else '{}'::jsonb end
      ||case when v_q ? 'occupancy_fee' then jsonb_build_object('occupancy_fee',v_q->'occupancy_fee') else '{}'::jsonb end),

    v_name,v_email,v_phone,v_in,v_out,v_total_guests,'confirmada',v_nightly,v_nights,v_subtotal,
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
$function$;

CREATE OR REPLACE FUNCTION public.hl_booking_checkout(p_slug text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 e public.hotel_booking_engines%rowtype;
 items jsonb:=p_payload->'items'; line jsonb; booking jsonb; bookings jsonb:='[]';
 settings jsonb; rec private.hl_booking_batches%rowtype;
 k text:=p_payload->>'request_id'; fingerprint text:=encode(sha256(convert_to(p_payload::text,'UTF8')),'hex');
 replay boolean; n int; i int:=0; qty int; adults int; kids int; cap int; typ text; note text;
 total numeric:=0; curr text; meta public.hotel_room_types%rowtype;
begin
   if not private.hl_motor_available(p_slug) then raise exception 'Motor no disponible'; end if;
  
 if coalesce(k,'') !~ '^[a-zA-Z0-9_-]{16,120}$' or jsonb_typeof(items) is distinct from 'array' then raise exception 'HL_CART_INVALID';end if;
 n:=jsonb_array_length(items);
 if n not between 1 and 10 then raise exception 'HL_CART_LIMIT';end if;
 select * into strict e from public.hotel_booking_engines where slug=lower(trim(p_slug)) and enabled for share;
 settings:=e.room_type_rules->'__hl_search_v1';
 perform pg_advisory_xact_lock(hashtextextended('checkout:'||e.id::text,0));
 select * into rec from private.hl_booking_batches where engine_id=e.id and request_key=k;
 replay:=found;
 if replay then
   if rec.signature<>fingerprint then raise exception 'HL_CART_REUSED';end if;
 else
   insert into private.hl_booking_batches(engine_id,request_key,signature) values(e.id,k,fingerprint) returning * into rec;
 end if;
 for line in select value from jsonb_array_elements(items) loop
   i:=i+1;
   typ:=trim(line->>'room_type');
   qty:=(line->>'guests')::int;
   kids:=coalesce((line->>'children')::int,0);
   adults:=qty-kids;
   if qty is null or qty not between 1 and 20 or coalesce(typ,'')='' then raise exception 'HL_CART_INVALID';end if;
   if kids<0 or adults<1 then raise exception 'HL_CART_OCCUPANCY';end if;
   if not replay then
     if nullif(p_payload->>'arrival','') is not null and (settings->>'arrival' is distinct from 'true' or (p_payload->>'arrival')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(settings->'blockedHours','[]'::jsonb) ? left(p_payload->>'arrival',2)) then raise exception 'HL_ARRIVAL_BLOCKED';end if;
     if (e.room_type_rules->typ->>'choose_unit'='true') is true and nullif(line->>'unit_id','') is null then raise exception 'HL_UNIT_REQUIRED';end if;
     if not exists(select from public.habitaciones h where h.property_id=e.property_id and coalesce(nullif(trim(h.tipo),''),'Habitación')=typ and coalesce(h.activa,true) and coalesce(h.online_bookable,true)) then raise exception 'HL_CART_UNAVAILABLE';end if;
     cap:=coalesce(nullif(e.room_type_rules->typ->>'public_limit','')::int,10);
     if (select count(*) from jsonb_array_elements(items) j where trim(j->>'room_type')=typ)>cap then raise exception 'HL_CART_LIMIT';end if;
     if settings->>'mode'='split' then
       if kids>0 and not (line ? 'child_ages_months') then raise exception 'HL_CHILD_INVALID';end if;
       if line ? 'child_ages_months' and (private.hl_direct_party(e.property_id,qty,line->'child_ages_months')->>'menores')::int is distinct from kids then raise exception 'HL_CHILD_INVALID';end if;
       select * into meta from public.hotel_room_types t where t.property_id=e.property_id and trim(t.name)=typ and t.active and t.online_bookable order by t.id limit 1;
       if found and (adults>meta.adults or kids-coalesce((private.hl_direct_party(e.property_id,qty,coalesce(line->'child_ages_months','[]'::jsonb))->>'shared_children')::int,0)>meta.children) then raise exception 'HL_CART_OCCUPANCY';end if;
     elsif kids<>0 then raise exception 'HL_CART_OCCUPANCY';end if;
   end if;
   booking:=public.hl_public_booking_create_checked(p_slug,(p_payload-'items'-'voucher_slug')||line||jsonb_build_object(
     'request_id',md5(rec.basket_id::text||':'||i::text),'voucher_slug','','check_in',p_payload->>'check_in','check_out',p_payload->>'check_out'));
   if (booking->>'property_id')::uuid is distinct from e.property_id or coalesce((booking->>'idempotent_replay')::boolean,false)<>replay then raise exception 'HL_CART_INVALID'; end if;
   if curr is not null and curr is distinct from booking->>'currency' then raise exception 'HL_BOOKING_PRICE_CHANGED';end if;
   curr:=booking->>'currency';total:=total+(booking->>'total')::numeric;
   if not replay then
     insert into private.hl_direct_guest_fields(reservation_id,property_id,fields) values ((booking->>'id')::bigint,e.property_id,jsonb_strip_nulls(jsonb_build_object(
       'Nombre',nullif(left(p_payload->>'firstName',80),''),
       'Apellido',nullif(left(p_payload->>'lastName',80),''),
       'Nacionalidad',case when settings->>'nationality'='true' then nullif(left(p_payload->>'nationality',70),'') end,
       'Género',case when settings->>'gender'='true' then nullif(left(p_payload->>'gender',50),'') end,
       'Identificación fiscal',case when settings->>'taxId'='true' then nullif(left(p_payload->>'taxId',40),'') end,
       'Empresa',case when settings->>'company'='true' then nullif(left(p_payload->>'company',100),'') end,
       'Identificación fiscal de la empresa',case when settings->>'companyTax'='true' then nullif(left(p_payload->>'companyTax',40),'') end,
       'Llegada',case when settings->>'arrival'='true' then nullif(p_payload->>'arrival','') end)));
     note:=concat_ws(E'\n',
       case when n>1 then 'Reserva directa · '||left(rec.basket_id::text,8)||' · habitación '||i||' de '||n end,
       case when settings->>'mode'='split' then 'Adultos: '||adults||' · Menores: '||kids end,
       case when settings->>'arrival'='true' and (p_payload->>'arrival')~'^([01][0-9]|2[0-3]):[0-5][0-9]$' then 'Llegada estimada: '||(p_payload->>'arrival') end,
       case when settings->>'company'='true' and nullif(p_payload->>'company','') is not null then 'Empresa: '||left(p_payload->>'company',100) end,
       case when settings->>'requests'='true' and nullif(p_payload->>'requests','') is not null then 'Pedido del huésped: '||left(p_payload->>'requests',400) end);
     update public.reservas set
       notas=concat_ws(E'\n',nullif(notas,''),nullif(note,'')),
       habitaciones_detalle=jsonb_set(habitaciones_detalle,'{0}',(habitaciones_detalle->0)||
         jsonb_build_object('direct_booking_batch',rec.basket_id)||
         case when settings->>'mode'='split' then jsonb_build_object('adultos',adults,'menores',kids) else '{}'::jsonb end)
       where id=(booking->>'id')::bigint and property_id=e.property_id;
     if not found then raise exception 'HL_CART_INVALID'; end if;
   end if;
   if nullif(line->>'unit_id','') is not null then
     booking:=booking||jsonb_build_object('unit_name',(select h.nombre from public.habitaciones h where h.property_id=e.property_id and h.id::text=line->>'unit_id'));
   end if;
   bookings:=bookings||jsonb_build_array(booking||jsonb_build_object('guests',qty,'children',kids));
 end loop;
 return jsonb_build_object('bookings',bookings,'currency',curr,'total',total,'idempotent_replay',replay,'reference',left(rec.basket_id::text,8));
end $function$;

-- Quote the selected group room with its own contract and composition.
create function private.hl_group_move_contract(v public.reservas,src bigint,dst bigint,a date,b date)
returns jsonb language plpgsql stable set search_path='' as $$
declare d jsonb; q jsonb; h public.habitaciones;
begin
 select x into d from jsonb_array_elements(v.habitaciones_detalle) x where x->>'habitacion_id'=src::text limit 1;
 if d is null then raise exception 'No se encontró la habitación de origen.';end if;
 if not (d ? 'occupancy_fee' or d#>>'{direct_rate_plan_snapshot,id}' is not null) then return null;end if;
 v.habitacion_id:=src;v.habitaciones_ids:=array[src];v.habitaciones_detalle:=jsonb_build_array(d);
 v.cantidad_huespedes:=(d->>'huespedes')::int;v.tarifa_noche:=(d->>'tarifa_noche')::numeric;
 v.fecha_entrada:=coalesce((d->>'fecha_entrada')::date,v.fecha_entrada);v.fecha_salida:=coalesce((d->>'fecha_salida')::date,v.fecha_salida);
 q:=private.hl_contract_quote(v,dst,a,b);
 if q is null then raise exception 'No hay tarifa aplicable para el contrato de la habitación.';end if;
 return q;
end $$;
revoke all on function private.hl_group_move_contract(public.reservas,bigint,bigint,date,date) from public,anon,authenticated;
create function private.hl_validate_group_move_capacity(v public.reservas,src bigint,dst bigint)
returns void language plpgsql stable set search_path='' as $$
declare d jsonb; places int;
begin
 select x into d from jsonb_array_elements(v.habitaciones_detalle) x where x->>'habitacion_id'=src::text limit 1;
 places:=(d->>'huespedes')::int-coalesce((d->>'shared_children')::int,0);
 if places is null or places<0 or not exists(select from public.habitaciones h where h.property_id=v.property_id and h.id=dst and h.activa is distinct from false and h.capacidad>=places) then raise exception 'La habitación de destino no admite las plazas de esta habitación.';end if;
end $$;
revoke all on function private.hl_validate_group_move_capacity(public.reservas,bigint,bigint) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION private.hl_room_change_pricing_quote(p_reserva_id bigint, p_from_room_id bigint, p_to_room_id bigint, p_start date, p_end date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_res public.reservas%rowtype;
  v_group_contract jsonb;
  v_detail jsonb;
  v_settings jsonb:='{}'::jsonb;
  v_pricing jsonb:='{}'::jsonb;
  v_taxes jsonb:='{}'::jsonb;
  v_property_currency text:='ARS';
  v_reservation_currency text:='ARS';
  v_tax_enabled boolean:=true;
  v_tax_rate numeric:=21;
  v_tax_mode text:='tax_included';
  v_breakdown boolean:=false;
  v_nights integer;
  v_source_net numeric:=0;
  v_target_net numeric:=0;
  v_factor numeric:=1;
  v_source_local numeric:=0;
  v_target_local numeric:=0;
  v_local_delta numeric:=0;
  v_fx numeric:=1;
  v_fx_source text:='Misma moneda';
  v_to_res_factor numeric:=1;
  v_net_delta_res numeric:=0;
  v_final_delta_res numeric:=0;
  v_accounting_delta_res numeric:=0;
  v_old_booked_rate numeric:=0;
  v_new_booked_rate numeric:=0;
  v_target_final_rate_res numeric:=0;
  v_source_final_total_res numeric:=0;
  v_target_final_total_res numeric:=0;
  v_paid_total numeric:=0;
  v_source_lodging_paid numeric:=0;
  v_paid_to_segment numeric:=0;
  v_any_item_allocations integer:=0;
  v_source_start date;
  v_prior_source_net numeric:=0;
  v_prior_source_final_res numeric:=0;
begin
  select * into v_res
  from public.reservas
  where id=p_reserva_id;

  if not found then
    raise exception using errcode='P0002',message='Reserva inexistente.';
  end if;

  if p_start is null or p_end is null or p_end<=p_start then
    raise exception using errcode='22023',message='El rango del cambio de habitación no es válido.';
  end if;

  v_nights:=p_end-p_start;

  select coalesce(settings,'{}'::jsonb)
    into v_settings
  from public.property_settings
  where property_id=v_res.property_id;

  v_pricing:=coalesce(v_settings->'pricing','{}'::jsonb);
  v_taxes:=coalesce(v_settings->'taxes','{}'::jsonb);

  v_property_currency:=upper(coalesce(
    nullif(v_pricing->>'rate_currency',''),
    (select nullif(operational_settings->>'currency','')
       from public.hotel_os_settings
      where property_id=v_res.property_id),
    'ARS'
  ));
  v_reservation_currency:=upper(coalesce(nullif(v_res.moneda,''),'ARS'));
  v_tax_enabled:=coalesce(nullif(v_taxes->>'enabled','')::boolean,true);
  v_tax_rate:=greatest(0,coalesce(nullif(v_taxes->>'vat_rate','')::numeric,21));
  v_tax_mode:=coalesce(nullif(v_taxes->>'price_tax_mode',''),'tax_included');
  v_breakdown:=coalesce(v_res.impuestos_desglosados,false);

  select e into v_detail
  from jsonb_array_elements(coalesce(v_res.habitaciones_detalle,'[]'::jsonb)) e
  where coalesce(e->>'habitacion_id','')~'^[0-9]+$'
    and (e->>'habitacion_id')::bigint=p_from_room_id
  order by case when e->>'segment_role'='active_room' then 0 else 1 end
  limit 1;

  v_old_booked_rate:=greatest(
    0,
    coalesce(nullif(v_detail->>'tarifa_noche','')::numeric,v_res.tarifa_noche,0)
  );
  if jsonb_array_length(v_res.habitaciones_detalle)>1 then
    perform private.hl_validate_group_move_capacity(v_res,p_from_room_id,p_to_room_id);
    v_group_contract:=private.hl_group_move_contract(v_res,p_from_room_id,p_to_room_id,p_start,p_end);
    if v_group_contract is not null then
      if v_property_currency is distinct from v_reservation_currency then raise exception 'La moneda de la reserva difiere del calendario.';end if;
      -- The remaining accounting calculation uses the contract totals below.
    end if;
  end if;
  v_source_start:=coalesce(nullif(v_detail->>'fecha_entrada','')::date,v_res.fecha_entrada);

  select q.net_total into v_source_net
  from private.hl_calendar_room_pricing(v_res.property_id,p_from_room_id,p_start,p_end) q;

  select q.net_total into v_target_net
  from private.hl_calendar_room_pricing(v_res.property_id,p_to_room_id,p_start,p_end) q;

  if v_group_contract is not null then
    v_source_net:=v_old_booked_rate*v_nights;
    v_target_net:=(v_group_contract->>'net_total')::numeric;
  end if;
  if v_source_net is null or v_target_net is null then raise exception 'Falta tarifa válida para el cambio.';end if;
  v_factor:=case
    when v_tax_enabled and v_tax_mode='tax_included' then 1+v_tax_rate/100
    else 1
  end;

  v_source_local:=round(v_source_net*v_factor,2);
  v_target_local:=round(v_target_net*v_factor,2);
  v_local_delta:=round(v_target_local-v_source_local,2);

  if v_property_currency=v_reservation_currency then
    v_fx:=1;
    v_fx_source:='Misma moneda';
    v_to_res_factor:=1;
  elsif (v_property_currency='ARS' and v_reservation_currency='USD')
     or (v_property_currency='USD' and v_reservation_currency='ARS') then
    select p.fx_rate,coalesce(nullif(p.fx_source,''),'Pago registrado')
      into v_fx,v_fx_source
    from public.pagos p
    where p.reserva_id=v_res.id
      and lower(coalesce(p.estado,'')) in ('confirmado','confirmed','approved','aprobado','paid','completed','completado')
      and coalesce(p.fx_rate,0)>0
    order by p.created_at desc
    limit 1;

    if coalesce(v_fx,0)<=0 then
      v_fx:=coalesce(
        nullif(v_pricing->>'manual_usd_ars','')::numeric,
        nullif(v_pricing->>'last_conversion_rate','')::numeric,
        0
      );
      v_fx_source:=coalesce(
        nullif(v_pricing->>'last_fx_source',''),
        'Configuración de tarifas'
      );
    end if;

    if coalesce(v_fx,0)<=0 then
      raise exception using errcode='P0001',
        message='Falta una cotización USD/ARS válida para calcular la diferencia del cambio.';
    end if;

    v_to_res_factor:=case
      when v_property_currency='ARS' and v_reservation_currency='USD' then 1/v_fx
      else v_fx
    end;
  else
    raise exception using errcode='P0001',
      message=format(
        'No se puede convertir automáticamente la diferencia de %s a %s.',
        v_property_currency,
        v_reservation_currency
      );
  end if;

  v_net_delta_res:=round((v_target_net-v_source_net)*v_to_res_factor,2);
  v_final_delta_res:=round((v_target_local-v_source_local)*v_to_res_factor,2);
  v_accounting_delta_res:=case when v_breakdown then v_net_delta_res else v_final_delta_res end;
  if v_group_contract is not null then v_accounting_delta_res:=round(v_target_net-v_old_booked_rate*v_nights,2);end if;
  v_new_booked_rate:=round(v_old_booked_rate+(v_accounting_delta_res/v_nights),6);
  v_target_final_rate_res:=round((v_target_local*v_to_res_factor)/v_nights,2);
  v_source_final_total_res:=round(v_source_local*v_to_res_factor,2);
  v_target_final_total_res:=round(v_target_local*v_to_res_factor,2);

  select coalesce(sum(greatest(0,coalesce(p.monto,0)-coalesce(p.refunded_amount,0))),0)
    into v_paid_total
  from public.pagos p
  where p.reserva_id=v_res.id
    and lower(coalesce(p.estado,'')) in ('confirmado','confirmed','approved','aprobado','paid','completed','completado');

  select count(*)
    into v_any_item_allocations
  from public.hotel_folio_item_payment_allocations a
  where a.reservation_id=v_res.id;

  select coalesce(sum(greatest(0,coalesce(a.amount,0))),0)
    into v_source_lodging_paid
  from public.hotel_folio_item_payment_allocations a
  join public.hotel_folio_items i on i.id=a.folio_item_id
  where a.reservation_id=v_res.id
    and i.reservation_id=v_res.id
    and i.status='active'
    and lower(coalesce(i.source_type,''))='lodging'
    and (
      i.room_id=p_from_room_id
      or i.source_key='lodging:'||p_from_room_id::text
    );

  -- Los pagos de un cargo de alojamiento que abarca varias noches se aplican
  -- cronológicamente: primero cubren las noches anteriores y sólo el excedente
  -- alcanza al tramo futuro que se está cotizando.
  if v_source_start is not null and p_start>v_source_start then
    select q.net_total into v_prior_source_net
    from private.hl_calendar_room_pricing(
      v_res.property_id,
      p_from_room_id,
      v_source_start,
      p_start
    ) q;
    v_prior_source_final_res:=round(v_prior_source_net*v_factor*v_to_res_factor,2);
  else
    v_prior_source_final_res:=0;
  end if;

  if coalesce(v_source_lodging_paid,0)<=0 and v_any_item_allocations=0 then
    v_source_lodging_paid:=v_paid_total;
  end if;

  v_paid_to_segment:=round(
    greatest(
      0,
      least(
        v_source_final_total_res,
        coalesce(v_source_lodging_paid,0)-coalesce(v_prior_source_final_res,0)
      )
    ),
    2
  );

  return jsonb_build_object(
    'contract',v_group_contract,'nights',v_nights,
    'property_currency',v_property_currency,
    'reservation_currency',v_reservation_currency,
    'source_net_total',round(v_source_net,2),
    'target_net_total',round(v_target_net,2),
    'source_local_total',v_source_local,
    'target_local_total',v_target_local,
    'source_local_rate',round(v_source_local/v_nights,2),
    'target_local_rate',round(v_target_local/v_nights,2),
    'local_delta',v_local_delta,
    'fx_rate',v_fx,
    'fx_source',v_fx_source,
    'reservation_net_delta',v_net_delta_res,
    'reservation_final_delta',v_final_delta_res,
    'reservation_delta',v_accounting_delta_res,
    'current_booked_rate',v_old_booked_rate,
    'target_booked_rate',v_new_booked_rate,
    'source_reservation_final_total',v_source_final_total_res,
    'target_reservation_final_total',v_target_final_total_res,
    'source_reservation_final_rate',round(v_source_final_total_res/v_nights,2),
    'target_reservation_final_rate',v_target_final_rate_res,
    'tax_rate',v_tax_rate,
    'tax_mode',v_tax_mode,
    'tax_breakdown',v_breakdown,
    'paid_total',round(v_paid_total,2),
    'paid_to_segment',v_paid_to_segment,
    'segment_has_prepaid_amount',v_paid_to_segment>0.005,
    'segment_fully_prepaid',v_paid_to_segment>=v_source_final_total_res-0.01
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.hl_change_group_reservation_room_atomic(p_reserva_id bigint, p_from_room_id bigint, p_to_room_id bigint, p_reprice boolean DEFAULT false)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_before public.reservas%rowtype;
  v_after public.reservas%rowtype;
  v_target public.habitaciones%rowtype;
  v_source public.habitaciones%rowtype;
  v_source_detail jsonb;
  v_new_details jsonb;
  v_new_ids bigint[];
  v_start date;
  v_end date;
  v_nights integer;
  v_old_rate numeric := 0;
  v_new_rate numeric := 0;
  v_rate_delta numeric := 0;
  v_calendar_total numeric := 0;
  v_pricing_quote jsonb;
  v_total_rate numeric := 0;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_net numeric := 0;
  v_vat_rate numeric := 0;
  v_vat numeric := 0;
  v_total numeric := 0;
  v_operation_group uuid := gen_random_uuid();
begin
  if v_actor is null then
    raise exception using errcode='42501',message='Tenés que iniciar sesión.';
  end if;

  if p_from_room_id is null or p_to_room_id is null or p_from_room_id=p_to_room_id then
    raise exception using errcode='22023',message='Elegí una habitación de origen y otra de destino.';
  end if;

  select * into v_before
  from public.reservas
  where id=p_reserva_id
  for update;
  if not found then
    raise exception using errcode='P0002',message='Reserva inexistente.';
  end if;

  if not private.hl_operational_property_role(v_before.property_id,array['owner','admin','manager','reception']::text[]) then
    raise exception using errcode='42501',message='No tenés permisos para modificar esta reserva.';
  end if;

  if v_before.estado in ('cancelada','finalizada') or coalesce(v_before.no_show,false) then
    raise exception using errcode='P0001',message='Esta reserva ya no admite cambios de habitación.';
  end if;

  if coalesce(cardinality(v_before.habitaciones_ids),case when v_before.habitacion_id is null then 0 else 1 end)<=1 then
    raise exception using errcode='22023',message='Esta operación es para reservas con varias habitaciones.';
  end if;

  if not (p_from_room_id=any(coalesce(v_before.habitaciones_ids,array[]::bigint[])||array[v_before.habitacion_id])) then
    raise exception using errcode='22023',message='La habitación de origen no pertenece a esta reserva.';
  end if;

  if p_to_room_id=any(coalesce(v_before.habitaciones_ids,array[]::bigint[])||array[v_before.habitacion_id]) then
    raise exception using errcode='22023',message='La habitación de destino ya forma parte de esta reserva.';
  end if;

  if exists(
    select 1 from public.hotel_finance_documents d
    where d.property_id=v_before.property_id
      and d.reservation_id=v_before.id
      and coalesce(d.total,0)>0
      and lower(coalesce(d.document_type,'')) not like '%proforma%'
      and lower(coalesce(d.document_type,'')) not like '%presupuesto%'
      and lower(coalesce(d.status,'')) not in ('draft','borrador','cancelled','canceled','cancelada','anulado','anulada','void')
      and (d.issued_at is not null or lower(coalesce(d.status,'')) in ('issued','emitida','emitido','sent','enviada','enviado','paid','pagada','pagado','final','fiscal'))
  ) then
    raise exception using errcode='P0001',message='La reserva ya tiene un comprobante emitido. Rectificá el comprobante antes de cambiar la habitación.';
  end if;

  select e into v_source_detail
  from jsonb_array_elements(coalesce(v_before.habitaciones_detalle,'[]'::jsonb)) e
  where coalesce(e->>'habitacion_id','') ~ '^\d+$'
    and (e->>'habitacion_id')::bigint=p_from_room_id
  limit 1;
  if v_source_detail is null then
    raise exception using errcode='P0002',message='No encontramos el detalle de esa habitación dentro del grupo.';
  end if;

  if lower(coalesce(v_source_detail->>'movement_locked','false'))='true' then
    raise exception using errcode='P0001',message='Esta habitación tiene bloqueado el movimiento. Desbloqueala antes de reasignarla.';
  end if;

  if coalesce(v_before.room_checkout_dates,'{}'::jsonb) ? p_from_room_id::text then
    raise exception using errcode='P0001',message='La habitación ya fue liberada mediante check-out individual y no se puede reasignar.';
  end if;

  select * into v_source
  from public.habitaciones
  where id=p_from_room_id and property_id=v_before.property_id;

  select * into v_target
  from public.habitaciones
  where id=p_to_room_id and property_id=v_before.property_id and activa is distinct from false;
  if not found then
    raise exception using errcode='P0002',message='Habitación de destino inexistente o inactiva.';
  end if;
  if lower(coalesce(v_target.estado,'')) in ('mantenimiento','fuera_servicio') then
    raise exception using errcode='23P01',message='La habitación de destino está fuera de servicio.';
  end if;

  v_start:=public.hl_reservation_room_start_date(v_before.habitaciones_detalle,p_from_room_id,v_before.fecha_entrada);
  v_end:=public.hl_reservation_room_planned_end_date(v_before.habitaciones_detalle,p_from_room_id,v_before.fecha_salida);
  perform private.hl_assert_rate_restrictions(v_before.property_id,p_to_room_id,v_start,v_end);
  if v_start is null or v_end is null or v_end<=v_start then
    raise exception using errcode='22007',message='La habitación de origen no tiene una estadía válida.';
  end if;
  v_nights:=greatest(1,v_end-v_start);

  perform pg_advisory_xact_lock(hashtextextended(v_before.property_id::text||':'||least(p_from_room_id,p_to_room_id)::text,0));
  perform pg_advisory_xact_lock(hashtextextended(v_before.property_id::text||':'||greatest(p_from_room_id,p_to_room_id)::text,0));

  if exists(
    select 1
    from public.reservas r
    where r.property_id=v_before.property_id
      and r.id<>v_before.id
      and r.estado not in('cancelada','fusionada')
      and coalesce(r.no_show,false)=false
      and p_to_room_id=any(coalesce(r.habitaciones_ids,array[]::bigint[])||array[r.habitacion_id])
      and public.hl_reservation_room_start_date(r.habitaciones_detalle,p_to_room_id,r.fecha_entrada)<v_end
      and public.hl_reservation_room_effective_end_date(r.habitaciones_detalle,r.room_checkout_dates,p_to_room_id,r.fecha_salida)>v_start
  ) then
    raise exception using errcode='23P01',message=format('La habitación %s está ocupada durante parte de %s → %s.',coalesce(v_target.nombre,p_to_room_id::text),v_start,v_end);
  end if;

  if exists(
    select 1 from public.bloqueos b
    where b.property_id=v_before.property_id
      and b.habitacion_id=p_to_room_id
      and b.fecha_desde<v_end
      and b.fecha_hasta>v_start
  ) then
    raise exception using errcode='23P01',message=format('La habitación %s tiene un bloqueo operativo durante esas fechas.',coalesce(v_target.nombre,p_to_room_id::text));
  end if;

  if exists(
    select 1 from public.hotel_folios f
    where f.reservation_id=v_before.id
      and f.room_id=p_to_room_id
      and f.folio_type='room'
  ) then
    raise exception using errcode='23505',message='La reserva ya tiene un folio vinculado a la habitación de destino.';
  end if;

  perform private.hl_validate_group_move_capacity(v_before,p_from_room_id,p_to_room_id);
  v_old_rate:=greatest(0,coalesce(nullif(v_source_detail->>'tarifa_noche','')::numeric,v_source.precio,0));
  if coalesce(p_reprice,false) then
    v_pricing_quote:=private.hl_room_change_pricing_quote(v_before.id,p_from_room_id,p_to_room_id,v_start,v_end);
    v_new_rate:=coalesce((v_pricing_quote->>'target_booked_rate')::numeric,v_old_rate);
    v_rate_delta:=coalesce((v_pricing_quote->>'reservation_delta')::numeric,0);
  else
    v_new_rate:=v_old_rate;
    v_rate_delta:=0;
  end if;

  select coalesce(jsonb_agg(
    case
      when coalesce(d->>'habitacion_id','') ~ '^\d+$' and (d->>'habitacion_id')::bigint=p_from_room_id then
        d || jsonb_build_object(
          'habitacion_id',p_to_room_id,
          'nombre',v_target.nombre,
          'categoria_asignada',coalesce(nullif(trim(v_target.tipo),''),'Habitación'),
          'tarifa_noche',v_new_rate,
          'fecha_entrada',v_start,
          'fecha_salida',v_end
        ) || case when p_reprice and jsonb_typeof(v_pricing_quote->'contract')='object' then
          jsonb_strip_nulls(jsonb_build_object('tarifas_por_noche',v_pricing_quote#>'{contract,nightly}','tarifa_base_noche',v_pricing_quote#>'{contract,base_average}','occupancy_fee',v_pricing_quote#>'{contract,occupancy_fee}','direct_rate_plan_snapshot',v_pricing_quote#>'{contract,snapshot}'))
        else '{}'::jsonb end
      else d
    end
    order by ord
  ),'[]'::jsonb)
  into v_new_details
  from jsonb_array_elements(coalesce(v_before.habitaciones_detalle,'[]'::jsonb)) with ordinality as t(d,ord);

  select array_agg(case when x=p_from_room_id then p_to_room_id else x end order by ord)
  into v_new_ids
  from unnest(coalesce(v_before.habitaciones_ids,array[v_before.habitacion_id]::bigint[])) with ordinality as t(x,ord);

  select coalesce(sum(greatest(0,coalesce(nullif(e->>'tarifa_noche','')::numeric,0))),0)
  into v_total_rate
  from jsonb_array_elements(v_new_details) e
  where not (coalesce(v_before.room_checkout_dates,'{}'::jsonb) ? coalesce(e->>'habitacion_id',''));

  if coalesce(p_reprice,false) then
    v_subtotal:=greatest(0,coalesce(v_before.subtotal,0)+v_rate_delta);
    if lower(coalesce(v_before.descuento_tipo,'')) in ('percent','porcentaje','percentage') then
      v_discount:=round(v_subtotal*least(100,greatest(0,coalesce(v_before.descuento_valor,0)))/100,2);
    elsif lower(coalesce(v_before.descuento_tipo,'')) in ('amount','importe','fixed','fijo') then
      v_discount:=least(v_subtotal,greatest(0,coalesce(v_before.descuento_importe,v_before.descuento_valor,0)));
    else
      v_discount:=least(v_subtotal,greatest(0,coalesce(v_before.descuento_importe,0)));
    end if;
    v_net:=round(greatest(0,v_subtotal-v_discount),2);
    v_vat_rate:=case when coalesce(v_before.impuestos_desglosados,false) then greatest(0,coalesce(v_before.iva_porcentaje,0)) else 0 end;
    v_vat:=case when coalesce(v_before.impuestos_desglosados,false) then round(v_net*v_vat_rate/100,2) else 0 end;
    v_total:=round(v_net+v_vat,2);
  else
    v_subtotal:=v_before.subtotal;
    v_discount:=v_before.descuento_importe;
    v_net:=coalesce(v_before.precio_sin_impuestos_nacionales,case when coalesce(v_before.impuestos_desglosados,false) then greatest(0,coalesce(v_before.precio_total,0)-coalesce(v_before.iva_importe,0)) else v_before.precio_total end);
    v_vat:=coalesce(v_before.iva_importe,0);
    v_total:=v_before.precio_total;
  end if;

  insert into private.hl_repricing_scope values(txid_current(),v_before.id) on conflict do nothing;
  update public.hotel_folios
  set room_id=p_to_room_id,
      label='Habitación '||coalesce(v_target.nombre,p_to_room_id::text),
      updated_at=now()
  where property_id=v_before.property_id
    and reservation_id=v_before.id
    and room_id=p_from_room_id
    and folio_type='room';

  update public.hotel_folio_items
  set room_id=p_to_room_id,
      source_key=case when source_type='lodging' and source_key='lodging:'||p_from_room_id::text then 'lodging:'||p_to_room_id::text else source_key end,
      updated_at=now()
  where property_id=v_before.property_id
    and reservation_id=v_before.id
    and room_id=p_from_room_id
    and invoice_document_id is null;

  update public.hotel_reservation_guests
  set room_id=p_to_room_id,updated_at=now()
  where property_id=v_before.property_id
    and reservation_id=v_before.id
    and room_id=p_from_room_id
    and checked_out_at is null;

  update public.hotel_group_rooming
  set room_id=p_to_room_id,updated_at=now()
  where property_id=v_before.property_id
    and reservation_id=v_before.id
    and room_id=p_from_room_id;

  update public.reservas
  set habitacion_id=case when habitacion_id=p_from_room_id then p_to_room_id else habitacion_id end,
      alojamiento_id=case when habitacion_id=p_from_room_id then coalesce(v_target.alojamiento_id,alojamiento_id) else alojamiento_id end,
      habitaciones_ids=v_new_ids,
      habitaciones_detalle=v_new_details,
      tarifa_noche=v_total_rate,
      subtotal=case when p_reprice then v_subtotal else subtotal end,
      descuento_importe=case when p_reprice then v_discount else descuento_importe end,
      precio_sin_impuestos_nacionales=case when p_reprice then v_net else precio_sin_impuestos_nacionales end,
      iva_importe=case when p_reprice then v_vat else iva_importe end,
      precio_total=case when p_reprice then v_total else precio_total end,
      precio_total_usd=case when p_reprice and coalesce(tipo_cambio,0)>0 then round(v_total/tipo_cambio,2) else precio_total_usd end
  where id=v_before.id
  returning * into v_after;

  perform private.hl_sync_reservation_folios_internal(v_after.id);

  insert into public.hotel_reservation_events(
    property_id,reservation_id,event_type,title,detail,payload,actor_user_id,actor_name
  ) values (
    v_before.property_id,
    v_before.id,
    'room',
    case when (select count(*) from unnest(v_new_ids) x where not (coalesce(v_before.room_checkout_dates,'{}'::jsonb) ? x::text))<=1 then 'Cambio de habitación del tramo activo' else 'Cambio de habitación en reserva grupal' end,
    format('Habitación %s → %s · %s → %s%s',coalesce(v_source.nombre,p_from_room_id::text),coalesce(v_target.nombre,p_to_room_id::text),v_start,v_end,case when p_reprice then format(' · tarifa %s → %s',v_old_rate,v_new_rate) else ' · tarifa original mantenida' end),
    jsonb_build_object(
      'group_room_move',true,
      'from_room_id',p_from_room_id,
      'to_room_id',p_to_room_id,
      'before_room_name',coalesce(v_source.nombre,p_from_room_id::text),
      'after_room_name',coalesce(v_target.nombre,p_to_room_id::text),
      'before_category',v_source.tipo,
      'after_category',v_target.tipo,
      'before_rate',v_old_rate,
      'after_rate',v_new_rate,
      'reprice',coalesce(p_reprice,false),
      'room_start',v_start,
      'room_end',v_end
    ),
    v_actor,
    null
  );

  insert into public.hotel_planning_operation_log(
    operation_group,property_id,action,reservation_id,before_state,after_state,meta,created_by
  ) values (
    v_operation_group,v_before.property_id,'change_room',v_before.id,
    private.hl_planning_reservation_state(v_before),private.hl_planning_reservation_state(v_after),
    jsonb_build_object('group_room_move',true,'from_room_id',p_from_room_id,'to_room_id',p_to_room_id,'from_room_name',v_source.nombre,'to_room_name',v_target.nombre,'reprice',coalesce(p_reprice,false),'old_rate',v_old_rate,'new_rate',v_new_rate,'room_start',v_start,'room_end',v_end),
    v_actor
  );

  delete from private.hl_repricing_scope where tx=txid_current() and res_id=v_before.id;
  return v_after;
end;
$function$;

CREATE OR REPLACE FUNCTION public.hl_move_inhouse_group_room_segment_atomic_legacy_folios_v1(p_reserva_id bigint, p_from_room_id bigint, p_to_room_id bigint, p_effective_date date, p_reprice boolean DEFAULT false)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_before public.reservas%rowtype;
  v_after public.reservas%rowtype;
  v_source public.habitaciones%rowtype;
  v_target public.habitaciones%rowtype;
  v_source_detail jsonb;
  v_new_details jsonb;
  v_new_ids bigint[];
  v_new_checkout_dates jsonb;
  v_start date;
  v_end date;
  v_remaining_nights integer;
  v_old_rate numeric := 0;
  v_new_rate numeric := 0;
  v_rate_delta numeric := 0;
  v_calendar_total numeric := 0;
  v_pricing_quote jsonb;
  v_total_rate numeric := 0;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_net numeric := 0;
  v_vat_rate numeric := 0;
  v_vat numeric := 0;
  v_total numeric := 0;
  v_operation_group uuid := gen_random_uuid();
begin
  if v_actor is null then
    raise exception using errcode='42501',message='Tenés que iniciar sesión.';
  end if;
  if p_from_room_id is null or p_to_room_id is null or p_from_room_id=p_to_room_id then
    raise exception using errcode='22023',message='Elegí una habitación de origen y otra de destino.';
  end if;
  if p_effective_date is null then
    raise exception using errcode='22007',message='Indicá desde qué fecha se realiza el cambio de habitación.';
  end if;

  select * into v_before from public.reservas where id=p_reserva_id for update;
  if not found then raise exception using errcode='P0002',message='Reserva inexistente.'; end if;
  if not private.hl_operational_property_role(v_before.property_id,array['owner','admin','manager','reception']::text[]) then
    raise exception using errcode='42501',message='No tenés permisos para modificar esta reserva.';
  end if;
  if lower(coalesce(v_before.estado,'')) not in ('alojado','inhouse','in_house','in house') then
    raise exception using errcode='22023',message='El corte de estadía se usa solamente con huéspedes ya alojados.';
  end if;
  if v_before.estado in ('cancelada','finalizada') or coalesce(v_before.no_show,false) then
    raise exception using errcode='P0001',message='Esta reserva ya no admite cambios de habitación.';
  end if;
  if coalesce(cardinality(v_before.habitaciones_ids),case when v_before.habitacion_id is null then 0 else 1 end)<=1 then
    raise exception using errcode='22023',message='Esta operación es para una habitación dentro de una reserva grupal.';
  end if;
  if not (p_from_room_id=any(coalesce(v_before.habitaciones_ids,array[]::bigint[])||array[v_before.habitacion_id])) then
    raise exception using errcode='22023',message='La habitación de origen no pertenece a esta reserva.';
  end if;
  if coalesce(v_before.room_checkout_dates,'{}'::jsonb) ? p_from_room_id::text then
    raise exception using errcode='P0001',message='Ese tramo ya fue cerrado y no se puede volver a mover.';
  end if;
  if p_to_room_id=any(coalesce(v_before.habitaciones_ids,array[]::bigint[])||array[v_before.habitacion_id]) then
    raise exception using errcode='22023',message='La habitación de destino ya forma parte de esta reserva.';
  end if;

  if exists(
    select 1 from public.hotel_finance_documents d
    where d.property_id=v_before.property_id and d.reservation_id=v_before.id and coalesce(d.total,0)>0
      and lower(coalesce(d.document_type,'')) not like '%proforma%'
      and lower(coalesce(d.document_type,'')) not like '%presupuesto%'
      and lower(coalesce(d.status,'')) not in ('draft','borrador','cancelled','canceled','cancelada','anulado','anulada','void')
      and (d.issued_at is not null or lower(coalesce(d.status,'')) in ('issued','emitida','emitido','sent','enviada','enviado','paid','pagada','pagado','final','fiscal'))
  ) then
    raise exception using errcode='P0001',message='La reserva ya tiene un comprobante emitido. Rectificá el comprobante antes de cambiar la habitación.';
  end if;

  select e into v_source_detail
  from jsonb_array_elements(coalesce(v_before.habitaciones_detalle,'[]'::jsonb)) e
  where coalesce(e->>'habitacion_id','') ~ '^\d+$' and (e->>'habitacion_id')::bigint=p_from_room_id
  limit 1;
  if v_source_detail is null then raise exception using errcode='P0002',message='No encontramos el detalle de esa habitación dentro del grupo.'; end if;
  if lower(coalesce(v_source_detail->>'movement_locked','false'))='true' then
    raise exception using errcode='P0001',message='Esta habitación tiene bloqueado el movimiento. Desbloqueala antes de reasignarla.';
  end if;

  select * into v_source from public.habitaciones where id=p_from_room_id and property_id=v_before.property_id;
  select * into v_target from public.habitaciones where id=p_to_room_id and property_id=v_before.property_id and activa is distinct from false;
  if not found then raise exception using errcode='P0002',message='Habitación de destino inexistente o inactiva.'; end if;
  if lower(coalesce(v_target.estado,'')) in ('mantenimiento','fuera_servicio') then
    raise exception using errcode='23P01',message='La habitación de destino está fuera de servicio.';
  end if;

  v_start:=public.hl_reservation_room_start_date(v_before.habitaciones_detalle,p_from_room_id,v_before.fecha_entrada);
  v_end:=public.hl_reservation_room_planned_end_date(v_before.habitaciones_detalle,p_from_room_id,v_before.fecha_salida);
  if v_start is null or v_end is null or v_end<=v_start then raise exception using errcode='22007',message='La habitación de origen no tiene una estadía válida.'; end if;
  if p_effective_date<=v_start or p_effective_date>=v_end then
    raise exception using errcode='22023',message=format('El cambio debe hacerse después del ingreso de este tramo (%s) y antes de su salida (%s).',v_start,v_end);
  end if;
  v_remaining_nights:=greatest(1,v_end-p_effective_date);

  perform pg_advisory_xact_lock(hashtextextended(v_before.property_id::text||':'||least(p_from_room_id,p_to_room_id)::text,0));
  perform pg_advisory_xact_lock(hashtextextended(v_before.property_id::text||':'||greatest(p_from_room_id,p_to_room_id)::text,0));

  if exists(
    select 1 from public.reservas r
    where r.property_id=v_before.property_id and r.id<>v_before.id and r.estado not in('cancelada','fusionada') and coalesce(r.no_show,false)=false
      and p_to_room_id=any(coalesce(r.habitaciones_ids,array[]::bigint[])||array[r.habitacion_id])
      and public.hl_reservation_room_start_date(r.habitaciones_detalle,p_to_room_id,r.fecha_entrada)<v_end
      and public.hl_reservation_room_effective_end_date(r.habitaciones_detalle,r.room_checkout_dates,p_to_room_id,r.fecha_salida)>p_effective_date
  ) then
    raise exception using errcode='23P01',message=format('La habitación %s está ocupada durante parte de %s → %s.',coalesce(v_target.nombre,p_to_room_id::text),p_effective_date,v_end);
  end if;
  if exists(
    select 1 from public.bloqueos b where b.property_id=v_before.property_id and b.habitacion_id=p_to_room_id
      and b.fecha_desde<v_end and b.fecha_hasta>p_effective_date
  ) then
    raise exception using errcode='23P01',message=format('La habitación %s tiene un bloqueo operativo durante el tramo nuevo.',coalesce(v_target.nombre,p_to_room_id::text));
  end if;

  perform private.hl_validate_group_move_capacity(v_before,p_from_room_id,p_to_room_id);
  v_old_rate:=greatest(0,coalesce(nullif(v_source_detail->>'tarifa_noche','')::numeric,v_source.precio,0));
  if coalesce(p_reprice,false) then
    v_pricing_quote:=private.hl_room_change_pricing_quote(v_before.id,p_from_room_id,p_to_room_id,p_effective_date,v_end);
    v_new_rate:=coalesce((v_pricing_quote->>'target_booked_rate')::numeric,v_old_rate);
    v_rate_delta:=coalesce((v_pricing_quote->>'reservation_delta')::numeric,0);
  else
    v_new_rate:=v_old_rate;
    v_rate_delta:=0;
  end if;
  v_total_rate:=greatest(0,coalesce(v_before.tarifa_noche,0)-v_old_rate+v_new_rate);

  select coalesce(jsonb_agg(
    case when coalesce(d->>'habitacion_id','') ~ '^\d+$' and (d->>'habitacion_id')::bigint=p_from_room_id then
      (d - 'movement_locked' - 'movement_lock_reason' - 'movement_locked_at' - 'movement_locked_by') || jsonb_build_object(
        'fecha_salida',p_effective_date,
        'noches',greatest(1,p_effective_date-v_start),
        'segment_role','previous_room',
        'moved_to_room_id',p_to_room_id,
        'moved_at',now()
      )
    else d end order by ord
  ),'[]'::jsonb)
  into v_new_details
  from jsonb_array_elements(coalesce(v_before.habitaciones_detalle,'[]'::jsonb)) with ordinality as t(d,ord);

  v_new_details:=v_new_details || jsonb_build_array(
    (v_source_detail - 'movement_locked' - 'movement_lock_reason' - 'movement_locked_at' - 'movement_locked_by') || jsonb_build_object(
      'habitacion_id',p_to_room_id,
      'nombre',v_target.nombre,
      'categoria_asignada',coalesce(nullif(trim(v_target.tipo),''),'Habitación'),
      'tarifa_noche',v_new_rate,
      'fecha_entrada',p_effective_date,
      'fecha_salida',v_end,
      'noches',v_remaining_nights,
      'segment_role','active_room',
      'moved_from_room_id',p_from_room_id,
      'moved_at',now()
    ) || case when p_reprice and jsonb_typeof(v_pricing_quote->'contract')='object' then
      jsonb_strip_nulls(jsonb_build_object('tarifas_por_noche',v_pricing_quote#>'{contract,nightly}','tarifa_base_noche',v_pricing_quote#>'{contract,base_average}','occupancy_fee',v_pricing_quote#>'{contract,occupancy_fee}','direct_rate_plan_snapshot',v_pricing_quote#>'{contract,snapshot}'))
    else '{}'::jsonb end
  );

  select array_agg(x order by ord) into v_new_ids
  from (
    select x,ord from unnest(coalesce(v_before.habitaciones_ids,array[v_before.habitacion_id]::bigint[])) with ordinality as a(x,ord)
    union all
    select p_to_room_id,coalesce(cardinality(v_before.habitaciones_ids),1)+1
  ) q;
  v_new_checkout_dates:=coalesce(v_before.room_checkout_dates,'{}'::jsonb)||jsonb_build_object(p_from_room_id::text,p_effective_date);

  if coalesce(p_reprice,false) then
    v_subtotal:=greatest(0,coalesce(v_before.subtotal,0)+v_rate_delta);
    if lower(coalesce(v_before.descuento_tipo,'')) in ('percent','porcentaje','percentage') then
      v_discount:=round(v_subtotal*least(100,greatest(0,coalesce(v_before.descuento_valor,0)))/100,2);
    elsif lower(coalesce(v_before.descuento_tipo,'')) in ('amount','importe','fixed','fijo') then
      v_discount:=least(v_subtotal,greatest(0,coalesce(v_before.descuento_importe,v_before.descuento_valor,0)));
    else
      v_discount:=least(v_subtotal,greatest(0,coalesce(v_before.descuento_importe,0)));
    end if;
    v_net:=round(greatest(0,v_subtotal-v_discount),2);
    v_vat_rate:=case when coalesce(v_before.impuestos_desglosados,false) then greatest(0,coalesce(v_before.iva_porcentaje,0)) else 0 end;
    v_vat:=case when coalesce(v_before.impuestos_desglosados,false) then round(v_net*v_vat_rate/100,2) else 0 end;
    v_total:=round(v_net+v_vat,2);
  else
    v_subtotal:=v_before.subtotal;
    v_discount:=v_before.descuento_importe;
    v_net:=coalesce(v_before.precio_sin_impuestos_nacionales,case when coalesce(v_before.impuestos_desglosados,false) then greatest(0,coalesce(v_before.precio_total,0)-coalesce(v_before.iva_importe,0)) else v_before.precio_total end);
    v_vat:=coalesce(v_before.iva_importe,0);
    v_total:=v_before.precio_total;
  end if;

  update public.hotel_reservation_guests set room_id=p_to_room_id,updated_at=now()
  where property_id=v_before.property_id and reservation_id=v_before.id and room_id=p_from_room_id and checked_out_at is null;
  update public.hotel_group_rooming set room_id=p_to_room_id,updated_at=now()
  where property_id=v_before.property_id and reservation_id=v_before.id and room_id=p_from_room_id;

  update public.reservas set
    habitacion_id=case when habitacion_id=p_from_room_id then p_to_room_id else habitacion_id end,
    alojamiento_id=case when habitacion_id=p_from_room_id then coalesce(v_target.alojamiento_id,alojamiento_id) else alojamiento_id end,
    habitaciones_ids=v_new_ids,
    habitaciones_detalle=v_new_details,
    room_checkout_dates=v_new_checkout_dates,
    tarifa_noche=v_total_rate,
    subtotal=case when p_reprice then v_subtotal else subtotal end,
    descuento_importe=case when p_reprice then v_discount else descuento_importe end,
    precio_sin_impuestos_nacionales=case when p_reprice then v_net else precio_sin_impuestos_nacionales end,
    iva_importe=case when p_reprice then v_vat else iva_importe end,
    precio_total=case when p_reprice then v_total else precio_total end,
    precio_total_usd=case when p_reprice and coalesce(tipo_cambio,0)>0 then round(v_total/tipo_cambio,2) else precio_total_usd end
  where id=v_before.id returning * into v_after;

  update public.habitaciones set estado='sucia' where id=p_from_room_id and property_id=v_before.property_id and lower(coalesce(estado,'')) not in ('mantenimiento','fuera_servicio');

  perform private.hl_sync_reservation_folios_internal(v_after.id);
  perform private.hl_rebalance_split_payment_allocations(v_after.id,p_from_room_id,p_to_room_id);

  insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id,actor_name)
  values(
    v_before.property_id,v_before.id,'room','Cambio de habitación durante la estadía',
    format(
      'Hab. %s hasta %s → Hab. %s desde %s hasta %s%s',
      coalesce(v_source.nombre,p_from_room_id::text),p_effective_date,coalesce(v_target.nombre,p_to_room_id::text),p_effective_date,v_end,
      case when p_reprice then format(
        ' · tarifa comercial %s → %s',
        (private.hl_price_breakdown_from_net(v_before.property_id,v_old_rate)->>'commercial'),
        (private.hl_price_breakdown_from_net(v_before.property_id,v_new_rate)->>'commercial')
      ) else ' · tarifa original mantenida' end
    ),
    jsonb_build_object(
      'mid_stay_split',true,
      'from_room_id',p_from_room_id,
      'to_room_id',p_to_room_id,
      'split_date',p_effective_date,
      'room_start',v_start,
      'room_end',v_end,
      'before_rate',v_old_rate,
      'after_rate',v_new_rate,
      'before_commercial_rate',(private.hl_price_breakdown_from_net(v_before.property_id,v_old_rate)->>'commercial')::numeric,
      'after_commercial_rate',(private.hl_price_breakdown_from_net(v_before.property_id,v_new_rate)->>'commercial')::numeric,
      'price_tax_mode',private.hl_price_breakdown_from_net(v_before.property_id,v_new_rate)->>'price_tax_mode',
      'vat_rate',(private.hl_price_breakdown_from_net(v_before.property_id,v_new_rate)->>'vat_rate')::numeric,
      'rate_currency',private.hl_price_breakdown_from_net(v_before.property_id,v_new_rate)->>'rate_currency',
      'reprice',coalesce(p_reprice,false)
    ),
    v_actor,null
  );
  insert into public.hotel_planning_operation_log(operation_group,property_id,action,reservation_id,before_state,after_state,meta,created_by)
  values(v_operation_group,v_before.property_id,'split_room_move',v_before.id,private.hl_planning_reservation_state(v_before),private.hl_planning_reservation_state(v_after),jsonb_build_object('mid_stay_split',true,'from_room_id',p_from_room_id,'to_room_id',p_to_room_id,'split_date',p_effective_date,'reprice',coalesce(p_reprice,false),'old_rate',v_old_rate,'new_rate',v_new_rate),v_actor);

  return v_after;
end;
$function$;

CREATE OR REPLACE FUNCTION public.hl_move_inhouse_group_room_segment_atomic(p_reserva_id bigint, p_from_room_id bigint, p_to_room_id bigint, p_effective_date date, p_reprice boolean DEFAULT false)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_before public.reservas%rowtype;
  v_after public.reservas%rowtype;
  v_source_folio uuid;
  v_target_folio uuid;
  v_delta numeric;
  v_key text;
  v_target_name text;
  v_source_name text;
  v_move_at timestamptz:=now();
begin
  select * into v_before from public.reservas where id=p_reserva_id;
  if not found then
    raise exception using errcode='P0002',message='Reserva inexistente.';
  end if;

  if auth.uid() is null or not coalesce(private.hl_operational_property_role(v_before.property_id,array['owner','admin','manager','reception']),false) then raise exception 'Sin permiso';end if;
  perform private.hl_validate_group_move_capacity(v_before,p_from_room_id,p_to_room_id);
  insert into private.hl_repricing_scope values(txid_current(),v_before.id) on conflict do nothing;
  v_source_folio:=private.hl_freeze_room_change_source_folio(p_reserva_id,p_from_room_id);

  select * into v_after
  from public.hl_move_inhouse_group_room_segment_atomic_legacy_folios_v1(
    p_reserva_id,p_from_room_id,p_to_room_id,p_effective_date,p_reprice
  );

  v_delta:=round(coalesce(v_after.precio_total,0)-coalesce(v_before.precio_total,0),2);
  v_key:='room-change-delta:'||p_from_room_id::text||':'||p_to_room_id::text||':'||
    replace(replace(v_move_at::text,' ','T'),'+','_');

  select nombre into v_target_name from public.habitaciones where id=p_to_room_id;
  select nombre into v_source_name from public.habitaciones where id=p_from_room_id;

  select id into v_target_folio
  from public.hotel_folios
  where reservation_id=p_reserva_id
    and room_id=p_to_room_id
    and folio_type='room'
    and status<>'void'
  order by created_at
  limit 1;

  if v_target_folio is null then
    insert into public.hotel_folios(
      property_id,reservation_id,room_id,folio_type,label,payer_type,payer_name,
      currency,status,is_primary,sort_order
    )
    values(
      v_after.property_id,v_after.id,p_to_room_id,'room',
      'Habitación '||coalesce(v_target_name,p_to_room_id::text),'guest',
      v_after.nombre_huesped,v_after.moneda,'open',true,
      coalesce((select max(sort_order)+1 from public.hotel_folios where reservation_id=v_after.id),1)
    )
    returning id into v_target_folio;
  end if;

  update public.hotel_folios
  set is_primary=false,updated_at=now()
  where reservation_id=p_reserva_id and folio_type='room' and id<>v_target_folio;
  update public.hotel_folios
  set is_primary=true,label='Habitación '||coalesce(v_target_name,p_to_room_id::text),updated_at=now()
  where id=v_target_folio;

  update public.reservas r
  set habitaciones_detalle=(
    select coalesce(jsonb_agg(
      case
        when coalesce(d->>'habitacion_id','')=p_to_room_id::text then
          d || jsonb_build_object(
            'financial_component_only',true,
            'financial_delta',v_delta,
            'financial_delta_source_key',v_key,
            'financial_from_room_name',coalesce(v_source_name,p_from_room_id::text),
            'financial_effective_date',p_effective_date,
            'financial_folio_id',v_target_folio
          )
        when coalesce(d->>'habitacion_id','')=p_from_room_id::text then
          d || jsonb_build_object(
            'financial_folio_id',v_source_folio,
            'financial_base_frozen',true
          )
        else d
      end
      order by ord
    ),'[]'::jsonb)
    from jsonb_array_elements(coalesce(r.habitaciones_detalle,'[]'::jsonb)) with ordinality x(d,ord)
  )
  where r.id=p_reserva_id
  returning * into v_after;

  perform private.hl_apply_room_change_financial_folios_internal(p_reserva_id);
  perform private.hl_reconcile_reservation_rounding(p_reserva_id);
  perform private.hl_apply_room_change_financial_folios_internal(p_reserva_id);
  perform private.hl_rebuild_item_payment_allocations_from_folios(p_reserva_id);

  update public.hotel_reservation_events
  set payload=coalesce(payload,'{}'::jsonb)||jsonb_build_object(
    'source_folio_id',v_source_folio,
    'target_folio_id',v_target_folio,
    'financial_delta_only',true,
    'financial_delta',v_delta,
    'source_folio_preserved',true
  )
  where id=(
    select id from public.hotel_reservation_events
    where reservation_id=p_reserva_id and event_type='room'
    order by created_at desc limit 1
  );

  select * into v_after from public.reservas where id=p_reserva_id;
  delete from private.hl_repricing_scope where tx=txid_current() and res_id=v_before.id;
  return v_after;
end;
$function$;

create function public.hl_preview_group_room_move(res_id bigint,src bigint,dst bigint,a date,b date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.reservas; q jsonb; d jsonb; rate numeric;
begin
 select * into strict v from public.reservas where id=res_id;
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(v.property_id,array['owner','admin','manager','reception']),false) then raise exception 'Sin permiso';end if;
 if v.estado in ('cancelada','finalizada') or coalesce(v.no_show,false) or src=dst or coalesce(v.room_checkout_dates,'{}') ? src::text or dst=any(coalesce(v.habitaciones_ids,'{}')||array[v.habitacion_id]) then raise exception 'El cambio no está disponible.';end if;
 select x into d from jsonb_array_elements(v.habitaciones_detalle) x where x->>'habitacion_id'=src::text limit 1;
 if d is null or coalesce((d->>'movement_locked')::bool,false) or b is distinct from public.hl_reservation_room_planned_end_date(v.habitaciones_detalle,src,v.fecha_salida) or a<public.hl_reservation_room_start_date(v.habitaciones_detalle,src,v.fecha_entrada) or b<=a then raise exception 'Revisá la habitación de origen y las fechas.';end if;
 perform private.hl_validate_group_move_capacity(v,src,dst);
 q:=private.hl_room_change_pricing_quote(res_id,src,dst,a,b);
 rate:=(q->>'target_booked_rate')::numeric;
 if rate is null or rate<0 then raise exception 'No hay tarifa aplicable.';end if;
 return jsonb_build_object('name',coalesce(q#>>'{contract,name}','Alojamiento de la habitación'),'average',rate,'net',round(rate*(b-a),2),'before',round((q->>'current_booked_rate')::numeric*(b-a),2),'delta',q->'reservation_delta');
end $$;
revoke all on function public.hl_preview_group_room_move(bigint,bigint,bigint,date,date) from public,anon;
grant execute on function public.hl_preview_group_room_move(bigint,bigint,bigint,date,date) to authenticated;
create function public.hl_apply_group_room_move(res_id bigint,src bigint,dst bigint,a date,b date,reprice boolean,expected_rate numeric)
returns public.reservas language plpgsql security definer set search_path='' as $$
declare v public.reservas; after_v public.reservas; q jsonb; actual numeric; start_date date;
begin
 select * into strict v from public.reservas where id=res_id for update;
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(v.property_id,array['owner','admin','manager','reception']),false) then raise exception 'Sin permiso';end if;
 start_date:=public.hl_reservation_room_start_date(v.habitaciones_detalle,src,v.fecha_entrada);
 if b is distinct from public.hl_reservation_room_planned_end_date(v.habitaciones_detalle,src,v.fecha_salida) or a is null or a<start_date or b<=a then raise exception 'Cambió el tramo de la habitación.';end if;
 if reprice then
  q:=public.hl_preview_group_room_move(res_id,src,dst,a,b);
  if expected_rate is null or abs((q->>'average')::numeric-expected_rate)>.000001 then raise exception 'HL_GROUP_PRICE_CHANGED';end if;
 end if;
 if a>start_date then
   after_v:=public.hl_move_inhouse_group_room_segment_atomic(res_id,src,dst,a,reprice);
 else
   after_v:=public.hl_change_group_reservation_room_atomic(res_id,src,dst,reprice);
 end if;
 if reprice then
  select (x->>'tarifa_noche')::numeric into actual from jsonb_array_elements(after_v.habitaciones_detalle) x where x->>'habitacion_id'=dst::text limit 1;
  if actual is null or abs(actual-expected_rate)>.000001 then raise exception 'HL_GROUP_PRICE_CHANGED';end if;
 end if;
 return after_v;
end $$;
revoke all on function public.hl_apply_group_room_move(bigint,bigint,bigint,date,date,bool,numeric) from public,anon;
grant execute on function public.hl_apply_group_room_move(bigint,bigint,bigint,date,date,bool,numeric) to authenticated;
notify pgrst,'reload schema';
