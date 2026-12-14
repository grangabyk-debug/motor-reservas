-- Candidate: separate net service accrual from document issuance and fiscal tax.
-- Only validated dated service charges; no estimated historical nights.
-- This read model does not alter folios, fiscal documents or the public ledger.
create function private.hl_night_audit_folio_service_events(p_property_id uuid,p_start date,p_end date)
returns table(item_id uuid,reservation_id bigint,service_date date,currency text,net numeric,tax numeric,gross numeric,source_type text,invoice_id uuid)
language plpgsql stable set search_path='' as $fn$
declare f record; v_rates jsonb; v_count int; v_start date; v_end date; v_alloc jsonb;
begin
 if p_start is null or p_end is null or p_end<p_start or p_end-p_start>3660 then raise exception using errcode='22023',message='Rango de servicios inválido.';end if;
 for f in select i.*,r.estado reservation_status,r.fecha_entrada,r.fecha_salida,r.habitaciones_detalle,r.no_show
 from public.hotel_folio_items i join public.reservas r on r.property_id=i.property_id and r.id=i.reservation_id
 where i.property_id=p_property_id and i.status='active' and i.service_date<=p_end
 and (i.service_date>=p_start or (i.source_type='lodging' and r.fecha_salida>p_start))
 and r.estado in ('alojado','finalizada') and not coalesce(r.no_show,false)
 loop
  if coalesce(f.currency,'') !~ '^[A-Z]{3}$' or f.total is null or f.tax is null or f.subtotal is null or abs(f.total-f.subtotal-f.tax)>0.005 then raise exception using errcode='22023',message='Cargo sin importes conciliados.';end if;
  if f.source_type='lodging' then
   if coalesce(f.metadata,'{}'::jsonb) ? 'variable_occupancy' or f.metadata ? 'room_change_base_frozen' then raise exception using errcode='22023',message='El traslado u ocupación variable requiere desglose explícito.';end if;
   select count(*),min(coalesce(nullif(d->>'fecha_entrada','')::date,f.fecha_entrada)),max(coalesce(nullif(d->>'fecha_salida','')::date,f.fecha_salida))
   into v_count,v_start,v_end from jsonb_array_elements(coalesce(f.habitaciones_detalle,'[]'::jsonb)) d where d->>'habitacion_id'=f.room_id::text and lower(coalesce(d->>'segment_role','active_room')) not in ('previous_room','transient_room');
   if v_count<>1 then raise exception using errcode='22023',message='Segmento de alojamiento no inequívoco.';end if;
   select d->'tarifas_por_noche' into v_rates from jsonb_array_elements(f.habitaciones_detalle) d where d->>'habitacion_id'=f.room_id::text and lower(coalesce(d->>'segment_role','active_room')) not in ('previous_room','transient_room');
   if v_end-v_start=1 and (v_rates is null or v_rates='[]'::jsonb) then v_rates:=jsonb_build_array(jsonb_build_object('fecha',v_start,'tarifa_neta',f.subtotal,'fuente','single_night_folio'));end if;
   v_alloc:=private.hl_night_audit_nightly_allocation(v_rates,v_start,v_end,f.subtotal,f.tax,f.total);
   return query select f.id,f.reservation_id,x.service_date,f.currency,x.net,x.tax,x.gross,f.source_type,f.invoice_document_id from jsonb_to_recordset(v_alloc) x(service_date date,net numeric,tax numeric,gross numeric) where x.service_date between p_start and p_end;
  elsif f.source_type in ('extra','fee','minibar','parking','pet','restaurant','service') then
   if f.total<0 or f.tax<0 or f.subtotal<0 or round(f.subtotal,2)+round(f.tax,2)<>round(f.total,2) then raise exception using errcode='22023',message='El servicio no concilia al centavo.';end if;
   return query select f.id,f.reservation_id,f.service_date,f.currency,round(f.subtotal,2),round(f.tax,2),round(f.total,2),f.source_type,f.invoice_document_id;
  else
   -- Discounts, OTA fees and adjustments need a verified service-date allocation/account classification.
   raise exception using errcode='22023',message='Hay ajustes o comisiones sin clasificación de devengamiento.';
  end if;
 end loop;
end $fn$;
revoke all on function private.hl_night_audit_folio_service_events(uuid,date,date) from public,anon,authenticated,service_role;

-- Pure journal lines for one item/day. Net unbilled receivable, not tax liability until invoice.
-- Accounts must be existing, distinct, property-local; no new chart account created by this function.
create function private.hl_night_audit_service_entry(p_key text,p_item uuid,p_currency text,p_net numeric,p_unbilled_code text,p_revenue_code text)
returns jsonb language plpgsql immutable set search_path='' as $fn$
begin
 if nullif(p_key,'') is null or p_item is null or coalesce(p_currency,'') !~ '^[A-Z]{3}$' or p_net is null or p_net<>round(p_net,2) or p_net<0 or nullif(p_unbilled_code,'') is null or nullif(p_revenue_code,'') is null or p_unbilled_code=p_revenue_code then raise exception using errcode='22023',message='Asiento de servicio inválido.';end if;
 if p_net=0 then return '[]'::jsonb;end if;
 return jsonb_build_array(
 jsonb_build_object('entry_key',p_key,'source_type','service_accrual','source_id',p_item::text,'account_code',p_unbilled_code,'currency',p_currency,'debit',p_net,'credit',0),
 jsonb_build_object('entry_key',p_key,'source_type','service_accrual','source_id',p_item::text,'account_code',p_revenue_code,'currency',p_currency,'debit',0,'credit',p_net));
end $fn$;

-- When a linked invoice is issued after service, neutralize ONLY the income already recognized.
-- Invoice itself still posts AR and fiscal tax. No inferred link by reservation/amount.
create function private.hl_night_audit_invoice_accrual_offset(p_document uuid,p_item uuid,p_currency text,p_recognized_net numeric,p_unbilled_code text,p_revenue_code text)
returns jsonb language plpgsql immutable set search_path='' as $fn$
declare v_lines jsonb;
begin
 if p_document is null then raise exception using errcode='22023',message='Falta vínculo de factura.';end if;
 v_lines:=private.hl_night_audit_service_entry('invoice-accrual:'||p_document::text||':'||p_item::text,p_item,p_currency,p_recognized_net,p_unbilled_code,p_revenue_code);
 return coalesce((select jsonb_agg((x-'debit'-'credit')||jsonb_build_object('source_type','invoice_accrual_offset','debit',x->'credit','credit',x->'debit')) from jsonb_array_elements(v_lines)x),'[]'::jsonb);
end $fn$;
revoke all on function private.hl_night_audit_service_entry(text,uuid,text,numeric,text,text),private.hl_night_audit_invoice_accrual_offset(uuid,uuid,text,numeric,text,text) from public,anon,authenticated,service_role;
 or f.total is null or f.tax is null or f.subtotal is null or abs(f.total-f.subtotal-f.tax)>0.005 then raise exception using errcode='22023',message='Cargo sin importes conciliados.';end if;
  if f.source_type='lodging' then
   if f.metadata ? 'variable_occupancy' or f.metadata ? 'room_change_base_frozen' then raise exception using errcode='22023',message='El traslado u ocupación variable requiere desglose explícito.';end if;
   select count(*),min(coalesce(nullif(d->>'fecha_entrada','')::date,f.fecha_entrada)),max(coalesce(nullif(d->>'fecha_salida','')::date,f.fecha_salida))
   into v_count,v_start,v_end from jsonb_array_elements(coalesce(f.habitaciones_detalle,'[]'::jsonb)) d where d->>'habitacion_id'=f.room_id::text and lower(coalesce(d->>'segment_role','active_room')) not in ('previous_room','transient_room');
   if v_count<>1 then raise exception using errcode='22023',message='Segmento de alojamiento no inequívoco.';end if;
   select d->'tarifas_por_noche' into v_rates from jsonb_array_elements(f.habitaciones_detalle) d where d->>'habitacion_id'=f.room_id::text and lower(coalesce(d->>'segment_role','active_room')) not in ('previous_room','transient_room');
   if v_end-v_start=1 and (v_rates is null or v_rates='[]'::jsonb) then v_rates:=jsonb_build_array(jsonb_build_object('fecha',v_start,'tarifa_neta',f.subtotal,'fuente','single_night_folio'));end if;
   v_alloc:=private.hl_night_audit_nightly_allocation(v_rates,v_start,v_end,f.subtotal,f.tax,f.total);
   return query select f.id,f.reservation_id,x.service_date,f.currency,x.net,x.tax,x.gross,f.source_type,f.invoice_document_id from jsonb_to_recordset(v_alloc) x(service_date date,net numeric,tax numeric,gross numeric) where x.service_date between p_start and p_end;
  elsif f.source_type in ('extra','fee','minibar','parking','pet','restaurant','service') then
   if f.total<0 or f.tax<0 or f.subtotal<0 or round(f.subtotal,2)+round(f.tax,2)<>round(f.total,2) then raise exception using errcode='22023',message='El servicio no concilia al centavo.';end if;
   return query select f.id,f.reservation_id,f.service_date,f.currency,round(f.subtotal,2),round(f.tax,2),round(f.total,2),f.source_type,f.invoice_document_id;
  else
   -- Discounts, OTA fees and adjustments need a verified service-date allocation/account classification.
   raise exception using errcode='22023',message='Hay ajustes o comisiones sin clasificación de devengamiento.';
  end if;
 end loop;
end $fn$;
revoke all on function private.hl_night_audit_folio_service_events(uuid,date,date) from public,anon,authenticated,service_role;

-- Pure journal lines for one item/day. Net unbilled receivable, not tax liability until invoice.
-- Accounts must be existing, distinct, property-local; no new chart account created by this function.
create function private.hl_night_audit_service_entry(p_key text,p_item uuid,p_currency text,p_net numeric,p_unbilled_code text,p_revenue_code text)
returns jsonb language plpgsql immutable set search_path='' as $fn$
begin
 if nullif(p_key,'') is null or p_item is null or coalesce(p_currency,'') !~ '^[A-Z]{3}$' or p_net is null or p_net<>round(p_net,2) or p_net<0 or nullif(p_unbilled_code,'') is null or nullif(p_revenue_code,'') is null or p_unbilled_code=p_revenue_code then raise exception using errcode='22023',message='Asiento de servicio inválido.';end if;
 if p_net=0 then return '[]'::jsonb;end if;
 return jsonb_build_array(
 jsonb_build_object('entry_key',p_key,'source_type','service_accrual','source_id',p_item::text,'account_code',p_unbilled_code,'currency',p_currency,'debit',p_net,'credit',0),
 jsonb_build_object('entry_key',p_key,'source_type','service_accrual','source_id',p_item::text,'account_code',p_revenue_code,'currency',p_currency,'debit',0,'credit',p_net));
end $fn$;

-- When a linked invoice is issued after service, neutralize ONLY the income already recognized.
-- Invoice itself still posts AR and fiscal tax. No inferred link by reservation/amount.
create function private.hl_night_audit_invoice_accrual_offset(p_document uuid,p_item uuid,p_currency text,p_recognized_net numeric,p_unbilled_code text,p_revenue_code text)
returns jsonb language plpgsql immutable set search_path='' as $fn$
declare v_lines jsonb;
begin
 if p_document is null then raise exception using errcode='22023',message='Falta vínculo de factura.';end if;
 v_lines:=private.hl_night_audit_service_entry('invoice-accrual:'||p_document::text||':'||p_item::text,p_item,p_currency,p_recognized_net,p_unbilled_code,p_revenue_code);
 return coalesce((select jsonb_agg((x-'debit'-'credit')||jsonb_build_object('source_type','invoice_accrual_offset','debit',x->'credit','credit',x->'debit')) from jsonb_array_elements(v_lines)x),'[]'::jsonb);
end $fn$;
revoke all on function private.hl_night_audit_service_entry(text,uuid,text,numeric,text,text),private.hl_night_audit_invoice_accrual_offset(uuid,uuid,text,numeric,text,text) from public,anon,authenticated,service_role;


-- Construct a complete dated schedule for an exact, linked invoice, including prebilling.
-- p_events is a full validated single-item service schedule, NOT a subset of nights.
-- Documents posted before cutover and unverified credits are deliberately excluded by caller.
-- The issued invoice already contributes its original AR/revenue/tax entries.
create function private.hl_night_audit_service_invoice_schedule(
 p_item uuid,p_currency text,p_events jsonb,p_invoice uuid,p_invoice_date date,p_invoice_net numeric,
 p_unbilled_code text,p_deferred_code text,p_revenue_code text)
returns jsonb language plpgsql immutable set search_path='' as $fn$
declare v_before numeric;v_after numeric;v_total numeric;v_day record;v_lines jsonb;v_result jsonb:='[]'::jsonb;v_offset jsonb;
begin
 if p_item is null or coalesce(p_currency,'') !~ '^[A-Z]{3}$' or jsonb_typeof(p_events) is distinct from 'array' or jsonb_array_length(p_events)=0 or
 nullif(p_unbilled_code,'') is null or nullif(p_deferred_code,'') is null or nullif(p_revenue_code,'') is null or
 p_unbilled_code in (p_deferred_code,p_revenue_code) or p_deferred_code=p_revenue_code or
 ((p_invoice is null)<>(p_invoice_date is null)) or ((p_invoice is null)<>(p_invoice_net is null)) then raise exception using errcode='22023',message='Vínculo o cuentas de devengamiento inválidos.';end if;
 if exists(select 1 from jsonb_to_recordset(p_events) e(service_date date,net numeric) where e.service_date is null or e.net is null or e.net<0 or e.net<>round(e.net,2))
 or exists(select 1 from jsonb_to_recordset(p_events) e(service_date date) group by e.service_date having count(*)<>1) then raise exception using errcode='22023',message='Noches de servicio inválidas o duplicadas.';end if;
 select sum(net),coalesce(sum(net) filter(where service_date<p_invoice_date),0),coalesce(sum(net) filter(where service_date>=p_invoice_date),0) into v_total,v_before,v_after from jsonb_to_recordset(p_events) e(service_date date,net numeric);
 if p_invoice is not null and p_invoice_net<>v_total then raise exception using errcode='22023',message='La factura no concilia con el neto del servicio.';end if;
 for v_day in select * from jsonb_to_recordset(p_events) e(service_date date,net numeric) order by service_date loop
  v_lines:=private.hl_night_audit_service_entry('service:'||p_item::text||':'||v_day.service_date::text,p_item,p_currency,v_day.net,
  case when p_invoice_date is not null and v_day.service_date>=p_invoice_date then p_deferred_code else p_unbilled_code end,p_revenue_code);
  if v_lines<>'[]'::jsonb then v_result:=v_result||jsonb_build_array(jsonb_build_object('date',v_day.service_date,'lines',v_lines));end if;
 end loop;
 if p_invoice is not null then
  v_offset:=private.hl_night_audit_invoice_accrual_offset(p_invoice,p_item,p_currency,v_before,p_unbilled_code,p_revenue_code);
  -- The already invoiced but unearned part goes to deferred revenue, not earned income.
  if v_after>0 then
   v_offset:=v_offset||jsonb_build_array(
    jsonb_build_object('entry_key','invoice-deferral:'||p_invoice::text||':'||p_item::text,'source_type','invoice_deferral','source_id',p_item::text,'account_code',p_revenue_code,'currency',p_currency,'debit',v_after,'credit',0),
    jsonb_build_object('entry_key','invoice-deferral:'||p_invoice::text||':'||p_item::text,'source_type','invoice_deferral','source_id',p_item::text,'account_code',p_deferred_code,'currency',p_currency,'debit',0,'credit',v_after));
  end if;
  if v_offset<>'[]'::jsonb then v_result:=v_result||jsonb_build_array(jsonb_build_object('date',p_invoice_date,'lines',v_offset));end if;
 end if;
 return v_result;
end $fn$;
revoke all on function private.hl_night_audit_service_invoice_schedule(uuid,text,jsonb,uuid,date,numeric,text,text,text) from public,anon,authenticated,service_role;
