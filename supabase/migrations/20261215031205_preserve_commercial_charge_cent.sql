-- Correct only a proven one-cent artifact in a simple tax-included stay.
-- No historical data backfill, no changes to payment records or fiscal documents.
CREATE OR REPLACE FUNCTION private.hl_preserve_commercial_charge_cent()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_mode text; v_room jsonb; v_service jsonb;
  v_factor numeric; v_room_net numeric; v_net_raw numeric;
  v_gross numeric; v_service_net numeric; v_service_gross numeric;
  v_net numeric; v_paid numeric; v_nights integer;
begin
  if not coalesce(new.impuestos_desglosados,false)
     or coalesce(new.iva_porcentaje,0)<=0
     or coalesce(new.precio_total,0)<=0
     or coalesce(new.estado,'') in ('cancelada','finalizada','fusionada')
     or coalesce(new.no_show,false) or new.package_id is not null
     or coalesce(new.tipo_estadia,'overnight')<>'overnight'
     or coalesce(new.descuento_importe,0)<>0
     or coalesce(new.cochera_total,0)<>0 or coalesce(new.mascotas_total,0)<>0
     or coalesce(new.early_checkin_importe,0)<>0 or coalesce(new.late_checkout_importe,0)<>0
     or coalesce(new.extra,0)<>0
     or jsonb_typeof(coalesce(new.habitaciones_detalle,'[]'::jsonb))<>'array'
     or jsonb_array_length(coalesce(new.habitaciones_detalle,'[]'::jsonb))<>1
     or jsonb_typeof(coalesce(new.servicios,'[]'::jsonb))<>'array' then
    return new;
  end if;
  if tg_op='UPDATE' then
    if new.precio_total is not distinct from old.precio_total
       and new.subtotal is not distinct from old.subtotal
       and new.iva_importe is not distinct from old.iva_importe
       and new.tarifa_noche is not distinct from old.tarifa_noche
       and new.habitaciones_detalle is not distinct from old.habitaciones_detalle
       and new.servicios is not distinct from old.servicios then return new; end if;
  end if;
  select settings->'taxes'->>'price_tax_mode' into v_mode
  from public.property_settings where property_id=new.property_id;
  if coalesce(v_mode,'')<>'tax_included' then return new; end if;
  v_room:=new.habitaciones_detalle->0;
  if coalesce(v_room->>'habitacion_id','')<>coalesce(new.habitacion_id::text,'')
     or lower(coalesce(v_room->>'financial_component_only','false'))='true'
     or lower(coalesce(v_room->>'same_day_component_only','false'))='true'
     or coalesce(v_room->>'tarifa_noche','') !~ '^[0-9]+(\.[0-9]+)?$'
     or coalesce(new.noches,0)<=0
     or coalesce(new.tarifa_noche,0)<0 then return new; end if;
  v_nights:=new.noches;
  v_factor:=1+new.iva_porcentaje/100;
  v_room_net:=(v_room->>'tarifa_noche')::numeric*v_nights;
  if abs(v_room_net-coalesce(new.tarifa_noche,0)*v_nights)>.01 then return new; end if;
  v_net_raw:=v_room_net;
  v_gross:=round(v_room_net*v_factor,2);
  for v_service in select value from jsonb_array_elements(coalesce(new.servicios,'[]'::jsonb)) loop
    if coalesce(v_service->>'price_tax_mode','')<>'tax_included'
       or coalesce(v_service->>'total','') !~ '^[0-9]+(\.[0-9]+)?$'
       or coalesce(v_service->>'total_final','') !~ '^[0-9]+(\.[0-9]+)?$' then return new; end if;
    v_service_net:=(v_service->>'total')::numeric;
    v_service_gross:=(v_service->>'total_final')::numeric;
    if round(v_service_net*v_factor,2)<>v_service_gross then return new; end if;
    v_net_raw:=v_net_raw+v_service_net;
    v_gross:=v_gross+v_service_gross;
  end loop;
  v_net:=round(v_net_raw,2);
  -- Only change a proven one-cent artifact. Preserve real price changes,
  -- complex folios, issued documents and even a one-cent overpayment.
  if abs(round(new.precio_total-v_gross,2))<>.01
     or abs(v_net-coalesce(new.precio_sin_impuestos_nacionales,new.subtotal,0))>.02
     or abs(v_net-coalesce(new.subtotal,0))>.02
     or v_gross<v_net then return new; end if;
  if exists(select 1 from public.hotel_finance_documents d
      where d.property_id=new.property_id and d.reservation_id=new.id)
     or exists(select 1 from public.hotel_folio_items i
      where i.property_id=new.property_id and i.reservation_id=new.id
      and (i.invoice_document_id is not null or (i.source_key='reservation:rounding' and exists(
        select 1 from public.hotel_folio_item_payment_allocations a
        where a.property_id=new.property_id and a.reservation_id=new.id and a.folio_item_id=i.id)))) then
    return new;
  end if;
  select coalesce(sum(greatest(0,coalesce(p.monto,0)-coalesce(p.refunded_amount,0))),0) into v_paid
  from public.pagos p where p.property_id=new.property_id and p.reserva_id=new.id
    and lower(trim(coalesce(p.estado,''))) not in ('anulado','anulada','cancelado','cancelada','void','rechazado','rechazada','rejected','cancelled');
  if v_paid>v_gross then return new; end if;
  new.subtotal:=v_net;
  new.precio_sin_impuestos_nacionales:=v_net;
  new.iva_importe:=round(v_gross-v_net,2);
  new.precio_total:=v_gross;
  if upper(coalesce(new.moneda,'ARS'))='USD' then new.precio_total_usd:=v_gross;
  elsif coalesce(new.tipo_cambio,0)>1 then new.precio_total_usd:=round(v_gross/new.tipo_cambio,2); end if;
  return new;
end;
$function$;

revoke all on function private.hl_preserve_commercial_charge_cent() from public,anon,authenticated;
drop trigger if exists zzzz_hl_preserve_commercial_charge_cent on public.reservas;
create trigger zzzz_hl_preserve_commercial_charge_cent before insert or update of precio_total,subtotal,iva_importe,tarifa_noche,habitaciones_detalle,servicios
on public.reservas for each row execute function private.hl_preserve_commercial_charge_cent();
