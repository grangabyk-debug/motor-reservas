-- Explicitly allow removing the default, preserving ownership and atomicity.
CREATE OR REPLACE FUNCTION public.hl_change_cancellation_policy(p_property_id uuid, p_id uuid, p_payload jsonb, p_replacement_id uuid DEFAULT NULL::uuid, p_remove boolean DEFAULT false)
 RETURNS hotel_cancellation_policies
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare old_row public.hotel_cancellation_policies; replacement public.hotel_cancellation_policies; saved public.hotel_cancellation_policies;
begin
 if not private.user_has_property_role(p_property_id,array['owner']::text[]) then raise exception 'No tenés permiso para editar políticas de este hotel.';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_property_id::text,48301));
 if p_id is not null then
   select * into old_row from public.hotel_cancellation_policies where property_id=p_property_id and id=p_id and archived_at is null for update;
   if not found then raise exception 'La política ya no está disponible.';end if;
 end if;
 if coalesce(old_row.is_default,false) and (p_remove or not coalesce((p_payload->>'is_default')::boolean,false)) then
   if p_replacement_id is null and coalesce(p_payload->'allow_no_default'='true'::jsonb,false) then
     update public.hotel_cancellation_policies set is_default=false,updated_at=now(),updated_by=auth.uid()
       where property_id=p_property_id and id=p_id and archived_at is null and is_default=true;
     if not found then raise exception 'No se pudo quitar la política predeterminada.';end if;
   else
     select * into replacement from public.hotel_cancellation_policies where property_id=p_property_id and id=p_replacement_id and id<>p_id and active=true and visible_in_booking_engine=true and archived_at is null for update;
     if not found then raise exception 'Elegí otra política activa y visible o confirmá continuar sin predeterminada.';end if;
     perform public.hl_save_cancellation_policy(p_property_id,replacement.id,to_jsonb(replacement)||'{"is_default":true}'::jsonb);
   end if;
 end if;
 if p_remove then
   if p_id is null then raise exception 'Política inválida.';end if;
   perform public.hl_archive_cancellation_policy(p_property_id,p_id);
   select * into saved from public.hotel_cancellation_policies where property_id=p_property_id and id=p_id;
 else
   saved:=public.hl_save_cancellation_policy(p_property_id,p_id,p_payload);
 end if;
 return saved;
end;
$function$;

-- Keep the public booking fallback consistent with what the guest sees; never use internal or archived policies or reseed after a deliberate deactivation.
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
  select * into e from public.hotel_booking_engines where slug=lower(trim(p_slug)) and enabled=true;
  if not found then raise exception 'Motor no disponible'; end if;
  select * into p from public.properties where id=e.property_id;
  select * into w from public.hotel_websites where property_id=e.property_id;
  select to_jsonb(cp) into v_default from public.hotel_cancellation_policies cp where cp.property_id=e.property_id and cp.active=true and cp.visible_in_booking_engine=true and cp.archived_at is null order by cp.is_default desc,cp.created_at asc,cp.id asc limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('id',cp.id,'code',cp.code,'name',cp.name,'description',cp.description,'policy_type',cp.policy_type,'cancellation_rules',cp.cancellation_rules,'no_show_rule',cp.no_show_rule,'early_checkout_rule',cp.early_checkout_rule,'prepayment_required',cp.prepayment_required,'prepayment_percent',cp.prepayment_percent,'is_default',cp.is_default) order by cp.is_default desc,cp.name),'[]'::jsonb) into v_policies from public.hotel_cancellation_policies cp where cp.property_id=e.property_id and cp.active=true and cp.visible_in_booking_engine=true and cp.archived_at is null;
  select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,'slug',v.slug,'language',v.language,'description',v.description,'image_url',v.image_url,'commercial_conditions',v.commercial_conditions,'price_mode',v.price_mode,'price',v.price,'currency',v.currency,'tax_included',v.tax_included,'tax_percent',v.tax_percent,'date_mode',v.date_mode,'stay_type',v.stay_type,'nights',v.nights,'room_type',v.room_type,'inventory_mode',v.inventory_mode,'inventory_quantity',v.inventory_quantity,'validity_mode',v.validity_mode,'valid_from',v.valid_from,'valid_to',v.valid_to,'visibility',v.visibility) order by v.sort_order,v.name),'[]'::jsonb) into v_vouchers from public.hotel_vouchers v where v.property_id=e.property_id and v.active=true and coalesce((v.visibility->>'booking_engine')::boolean,true)=true and (v.validity_mode='unlimited' or v.valid_to>=current_date);
  select coalesce(jsonb_agg(jsonb_build_object('name',q.name,'units',q.units,'from_price',q.from_price,'capacity',q.capacity) order by q.name),'[]'::jsonb) into v_room_types from (select coalesce(nullif(trim(h.tipo),''),'Habitación') name,count(*)::int units,min(coalesce(h.precio,0)) from_price,max(coalesce(h.capacidad,2))::int capacity from public.habitaciones h where h.property_id=e.property_id and coalesce(h.activa,true)=true and coalesce(h.online_bookable,true)=true group by coalesce(nullif(trim(h.tipo),''),'Habitación')) q;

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
    'withdrawal_button_enabled',true,'website_mode',coalesce(w.mode,'managed'),'website_enabled',coalesce(w.enabled,true),'website_custom_domain',w.custom_domain,
    'website_domain_status',coalesce(w.domain_status,'not_connected'),'website_seo_indexable',coalesce(w.seo_indexable,true),'website_seo_canonical_url',w.seo_canonical_url
  ) ||
  jsonb_build_object(
    'website_sections',coalesce(w.published_sections,w.sections,'[]'::jsonb),'website_studio_config',coalesce(w.published_studio_config,w.studio_config,'{}'::jsonb),
    'website_languages',coalesce(w.languages,array['es']::text[]),'website_default_language',coalesce(w.default_language,'es'),
    'floating_booking_enabled',coalesce(w.floating_booking_enabled,true),'floating_booking_label',coalesce(nullif(w.floating_booking_label,''),'Reservar'),
    'floating_booking_position',coalesce(w.floating_booking_position,'bottom_right'),'analytics_enabled',coalesce(w.analytics_enabled,true),
    'analytics_ga4_id',w.analytics_ga4_id,'analytics_gtm_id',w.analytics_gtm_id,'analytics_meta_pixel_id',w.analytics_meta_pixel_id,
    'website_room_types',v_room_types,'vouchers',v_vouchers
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
  v_in date; v_out date; v_guests integer; v_nights integer;
  v_total numeric; v_subtotal numeric; v_tax numeric:=0; v_regular_total numeric; v_nightly numeric;
  v_name text; v_email text; v_phone text; v_type text; v_request text; v_existing bigint; v_channel_code text; v_manage uuid;
  v_rooming jsonb; v_matrimonial integer; v_individual integer; v_policy_snapshot jsonb;
  v_voucher_slug text; v_voucher_snapshot jsonb; v_voucher_used integer:=0; v_currency text;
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
    and not exists(
      select 1 from public.hotel_rate_calendar rc
      where rc.property_id=e.property_id and rc.habitacion_id=h0.id
        and rc.stay_date>=v_in and rc.stay_date<v_out and rc.stop_sell=true
    )
    and coalesce((
      select max(rc.min_stay)
      from public.hotel_rate_calendar rc
      where rc.property_id=e.property_id and rc.habitacion_id=h0.id
        and rc.stay_date>=v_in and rc.stay_date<v_out
    ),1)<=v_nights
  order by (select q.net_total from private.hl_calendar_room_pricing(e.property_id,h0.id,v_in,v_out) q),h0.id
  limit 1
  for update of h0;
  if not found then raise exception 'Ese tipo de habitación o configuración de camas acaba de dejar de estar disponible'; end if;
  if v_matrimonial+v_individual=0 and jsonb_array_length(private.hl_booking_room_beds(h))>0 then v_rooming:=private.hl_booking_room_beds(h)->0;end if;

  select q.net_total into v_regular_total
  from private.hl_calendar_room_pricing(e.property_id,h.id,v_in,v_out) q;

  if v_voucher_slug is null then
    v_subtotal:=round(v_regular_total,2);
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
      'tarifa_fuente','calendar_room',
      'tarifa_manual',false,
      'rooming',v_rooming
    )),
    v_name,v_email,v_phone,v_in,v_out,v_guests,'confirmada',v_nightly,v_nights,v_subtotal,
    v_subtotal,v_applied_tax_rate,v_tax,v_applied_tax_rate>0,
    v_total,v_currency,'Motor web',v_channel_code,'overnight',
    case when v_voucher_slug is null then 'Reserva creada desde motor web' else 'Reserva creada desde motor web · Voucher '||v.name end,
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
    'voucher',v_voucher_snapshot,'idempotent_replay',false
  );
end;
$function$;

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
  if coalesce(e.payment_mode,'')<>'at_property' or coalesce(cp.prepayment_required,false) then
    raise exception 'El pago anticipado todavía no está disponible.';
  end if;
  result:=public.hl_public_booking_create(p_slug,p_payload);
  return result;
end;
$function$;

notify pgrst,'reload schema';
