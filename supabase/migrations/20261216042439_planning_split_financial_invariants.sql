do $migration$
declare
  d text;
  a constant text := '  v_target_folio_lodging_total numeric := 0;';
  b constant text := '  v_scheduled:=p_effective_date>v_today;';
  c constant text := '  select id into v_master_before from public.hotel_folios';
  e constant text := '  insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id,actor_name)';
begin
  select pg_get_functiondef('public.hl_move_inhouse_room_segment_atomic(bigint,bigint,bigint,date,boolean,text)'::regprocedure) into d;
  if strpos(d,'v_split_payments_before jsonb')=0 then
    if strpos(d,a)=0 or strpos(d,b)=0 or strpos(d,c)=0 or strpos(d,e)=0 then raise exception 'Unexpected split definition; review required'; end if;
    d:=replace(d,a,a||$decl$
  v_split_payments_before jsonb;
  v_split_cash_before jsonb;
  v_split_alloc_before jsonb;
  v_split_items_before jsonb;
  v_split_totals_before jsonb;
  v_split_totals_after jsonb;
  v_split_currency text;
$decl$);
    d:=replace(d,b,b||$dates$
  if p_effective_date<v_today then raise exception using errcode='22023',message='No se puede dividir una noche operativa ya cerrada.'; end if;
  if lower(coalesce(v_before.tipo_estadia,'overnight')) in ('day_use','dayuse','day-use') then raise exception using errcode='22023',message='Una reserva Day Use no admite división por noches.'; end if;
$dates$);
    d:=replace(d,c,$before$
  -- The canonical operation may redistribute folios, not create or alter receipts or cash.
  select coalesce(jsonb_agg(to_jsonb(p)-'charge_allocations'-'folio_id'-'updated_at' order by p.id),'[]'::jsonb) into v_split_payments_before from public.pagos p where p.reserva_id=v_before.id and p.property_id=v_before.property_id;
  select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) into v_split_cash_before from public.hotel_cash_movements m where m.reservation_id=v_before.id and m.property_id=v_before.property_id;
  select coalesce(jsonb_agg(to_jsonb(a) order by a.payment_id,a.currency),'[]'::jsonb) into v_split_alloc_before from (select payment_id,currency,sum(amount) amount from public.hotel_folio_payment_allocations where reservation_id=v_before.id and property_id=v_before.property_id group by payment_id,currency) a;
  select coalesce(jsonb_agg(jsonb_build_array(i.id,i.total,i.subtotal,i.tax,i.currency,i.status,i.invoice_document_id) order by i.id),'[]'::jsonb) into v_split_items_before from public.hotel_folio_items i where i.reservation_id=v_before.id and i.property_id=v_before.property_id and i.source_type<>'lodging' and coalesce(i.metadata->>'auto_synced','false')<>'true';
  select coalesce(jsonb_object_agg(currency,amount),'{}'::jsonb) into v_split_totals_before from (select upper(coalesce(nullif(currency,''),'ARS')) currency,round(sum(total),2) amount from public.hotel_folio_items where reservation_id=v_before.id and property_id=v_before.property_id and status='active' group by 1) totals;
  v_split_currency:=upper(coalesce(nullif(v_before.moneda,''),'ARS'));
  if not exists(select 1 from public.hotel_folio_items where reservation_id=v_before.id and property_id=v_before.property_id and status='active' and source_type='lodging') then raise exception using errcode='P0001',message='Conciliá primero los cargos de alojamiento de la reserva.'; end if;
  if coalesce((v_source_detail->>'huespedes')::integer,v_before.cantidad_huespedes,1)>coalesce(v_target.capacidad,0) then raise exception using errcode='22023',message='La habitación destino no tiene capacidad suficiente.'; end if;
$before$||c);
    d:=replace(d,e,$after$
  if v_split_payments_before is distinct from (select coalesce(jsonb_agg(to_jsonb(p)-'charge_allocations'-'folio_id'-'updated_at' order by p.id),'[]'::jsonb) from public.pagos p where p.reserva_id=v_before.id and p.property_id=v_before.property_id) or
     v_split_cash_before is distinct from (select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) from public.hotel_cash_movements m where m.reservation_id=v_before.id and m.property_id=v_before.property_id) or
     v_split_alloc_before is distinct from (select coalesce(jsonb_agg(to_jsonb(a) order by a.payment_id,a.currency),'[]'::jsonb) from (select payment_id,currency,sum(amount) amount from public.hotel_folio_payment_allocations where reservation_id=v_before.id and property_id=v_before.property_id group by payment_id,currency) a) or
     v_split_items_before is distinct from (select coalesce(jsonb_agg(jsonb_build_array(i.id,i.total,i.subtotal,i.tax,i.currency,i.status,i.invoice_document_id) order by i.id),'[]'::jsonb) from public.hotel_folio_items i where i.reservation_id=v_before.id and i.property_id=v_before.property_id and i.source_type<>'lodging' and coalesce(i.metadata->>'auto_synced','false')<>'true') then
    raise exception using errcode='P0001',message='La división alteraría cobros, caja o cargos manuales. No se guardó ningún cambio.';
  end if;
  select coalesce(jsonb_object_agg(currency,amount),'{}'::jsonb) into v_split_totals_after from (select upper(coalesce(nullif(currency,''),'ARS')) currency,round(sum(total),2) amount from public.hotel_folio_items where reservation_id=v_before.id and property_id=v_before.property_id and status='active' group by 1) totals;
  if (v_split_totals_before-v_split_currency) is distinct from (v_split_totals_after-v_split_currency)
     or abs(coalesce((v_split_totals_after->>v_split_currency)::numeric,0)-coalesce((v_split_totals_before->>v_split_currency)::numeric,0)-(coalesce(v_after.precio_total,0)-coalesce(v_before.precio_total,0)))>0.01
     or (not coalesce(p_reprice,false) and v_after.precio_total is distinct from v_before.precio_total)
     or v_source_folio is null or v_target_folio is null then
    raise exception using errcode='P0001',message='La división no conserva la conciliación de folios y tarifa. No se guardó ningún cambio.';
  end if;
$after$||e);
    execute d;
  end if;
end;
$migration$;
revoke execute on function public.hl_split_reservation_atomic(bigint,date,bigint,boolean) from public, anon, authenticated;
