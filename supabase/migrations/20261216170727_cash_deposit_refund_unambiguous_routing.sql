-- Do not select the latest open drawer for financial operations without an explicit till.
create function private.hl_cash_resolve_operation_session(p_property_id uuid,p_session_id uuid default null)
returns uuid language plpgsql set search_path to '' as $$
declare v_session uuid; v_ids uuid[];
begin
 if p_session_id is not null then
   select s.id into v_session from public.hotel_cash_sessions s
   where s.property_id=p_property_id and s.id=p_session_id and s.status='open' for update;
   if v_session is null then raise exception using errcode='22023',message='La caja seleccionada no está abierta o no pertenece al hotel.';end if;
   return v_session;
 end if;
 select array_agg(q.id) into v_ids from (
   select s.id from public.hotel_cash_sessions s where s.property_id=p_property_id and s.status='open' order by s.id limit 2 for update
 ) q;
 if coalesce(cardinality(v_ids),0)>1 then raise exception using errcode='22023',message='Hay varias cajas abiertas. Seleccioná la caja de esta operación.';end if;
 return v_ids[1];
end $$;
revoke all on function private.hl_cash_resolve_operation_session(uuid,uuid) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION private.hl_night_audit_deposit_cash_receipt()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_session uuid;v_zone text;
begin
 if not exists(select 1 from private.hl_night_audit_journal_start where property_id=new.property_id) or private.hl_night_audit_deposit_asset(new.method) is distinct from 'cash' then return new;end if;
 select coalesce((select nullif(settings->'preferences'->>'timezone','') from public.property_settings where property_id=new.property_id),'America/Argentina/Buenos_Aires') into v_zone;
 if (new.held_at at time zone v_zone)::date<>private.hl_night_audit_local_date(new.property_id) then raise exception using errcode='22023',message='Un depósito en efectivo necesita una caja abierta de su fecha real.';end if;
 v_session:=private.hl_cash_resolve_operation_session(new.property_id);
 if v_session is null then raise exception using errcode='22023',message='Abrí la caja para recibir el depósito en efectivo.';end if;
 insert into public.hotel_cash_movements(property_id,session_id,reservation_id,movement_type,method,amount,currency,concept,reference,created_by) values(new.property_id,v_session,new.reserva_id,'income','Efectivo',new.amount,new.currency,'Depósito recibido','deposit-hold:'||new.id::text,coalesce(new.created_by,auth.uid()));
 return new;
end $function$
;
CREATE OR REPLACE FUNCTION private.hl_night_audit_record_deposit_refund(p_property_id uuid, p_deposit_id uuid, p_asset_key text, p_reference text, p_currency text, p_amount numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_dep public.hotel_deposits%rowtype;v_existing private.hl_night_audit_deposit_refunds%rowtype;v_actor uuid:=auth.uid();v_date date;v_session uuid;v_start date;v_zone text;
begin
 if v_actor is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','manager','admin','night_audit']),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then raise exception using errcode='42501',message='No tenés permiso para registrar esta devolución.';end if;
 if p_asset_key not in ('cash','bank','wallets') or p_asset_key is null or p_reference is null or length(trim(p_reference)) not between 1 and 250 or p_currency not in ('ARS','USD') or p_currency is null or p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) then raise exception using errcode='22023',message='Completá el medio, importe, moneda y comprobante reales de devolución.';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_night_audit_ledger:'||p_property_id::text,0));
 select first_date into v_start from private.hl_night_audit_journal_start where property_id=p_property_id;
 if not found then raise exception using errcode='55000',message='El diario no está configurado.';end if;
 select * into v_dep from public.hotel_deposits where property_id=p_property_id and id=p_deposit_id for update;
 if not found then raise exception using errcode='22023',message='Depósito inexistente.';end if;
 select * into v_existing from private.hl_night_audit_deposit_refunds where property_id=p_property_id and deposit_id=p_deposit_id;
 if found then
  if v_dep.status='refunded' and (v_existing.asset_key,v_existing.reference,v_existing.currency,v_existing.amount) is not distinct from (p_asset_key,trim(p_reference),p_currency,p_amount) then return jsonb_build_object('recorded',true,'already_recorded',true,'posting_date',v_existing.posting_date);end if;
  raise exception using errcode='55000',message='La devolución ya fue registrada con otros datos.';
 end if;
 if v_dep.status<>'held' or v_dep.currency<>p_currency or v_dep.amount<>p_amount then raise exception using errcode='22023',message='Sólo se admite la devolución íntegra de un depósito retenido en su moneda original.';end if;
 select coalesce((select nullif(settings->'preferences'->>'timezone','') from public.property_settings where property_id=p_property_id),'America/Argentina/Buenos_Aires') into v_zone;
 if (v_dep.held_at at time zone v_zone)::date<v_start then raise exception using errcode='22023',message='Falta conciliar el saldo inicial del depósito.';end if;
 v_date:=private.hl_night_audit_local_date(p_property_id);
 if v_date<v_start or public.hl_accounting_period_closed(p_property_id,v_date) or exists(select 1 from private.hl_night_audit_ledger_days where property_id=p_property_id and ledger_date=v_date) then raise exception using errcode='55000',message='La fecha de devolución no está abierta.';end if;
 if p_asset_key='cash' then
  v_session:=private.hl_cash_resolve_operation_session(p_property_id);
  if v_session is null then raise exception using errcode='22023',message='Abrí la caja para registrar el reintegro en efectivo.';end if;
 end if;
 insert into private.hl_night_audit_deposit_refunds(property_id,deposit_id,posting_date,amount,currency,asset_key,reference,actor_id) values(p_property_id,p_deposit_id,v_date,p_amount,p_currency,p_asset_key,trim(p_reference),v_actor);
 perform public.hl_refund_deposit(p_deposit_id,trim(p_reference));
 if p_asset_key='cash' then
  insert into public.hotel_cash_movements(property_id,session_id,reservation_id,movement_type,method,amount,currency,concept,reference,created_by) values(p_property_id,v_session,v_dep.reserva_id,'expense','Efectivo',p_amount,p_currency,'Devolución de depósito','deposit-refund:'||p_deposit_id::text,v_actor);
 end if;
 return jsonb_build_object('recorded',true,'already_recorded',false,'posting_date',v_date);
end $function$
;
CREATE OR REPLACE FUNCTION private.hl_night_audit_record_fx_refund(p_property_id uuid, p_payment_id bigint, p_operation_key uuid, p_accounting_amount numeric, p_settlement_amount numeric, p_settlement_currency text, p_fx_rate numeric, p_asset_key text, p_reference text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.pagos%rowtype;e private.hl_night_audit_fx_refunds%rowtype;v_actor uuid:=auth.uid();v_date date;v_original date;v_zone text;v_session uuid;v_existing_accounting numeric;v_existing_settlement numeric;v_expected numeric;v_count int;
begin
 if v_actor is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then raise exception using errcode='42501',message='No tenés permiso para registrar reintegros.';end if;
 if p_operation_key is null or p_accounting_amount is null or p_accounting_amount<=0 or p_accounting_amount<>round(p_accounting_amount,2) or p_settlement_amount is null or p_settlement_amount<=0 or p_settlement_amount<>round(p_settlement_amount,2) or p_fx_rate is null or p_fx_rate<=0 or p_asset_key is null or p_asset_key not in ('cash','bank','wallets') or p_reference is null or length(trim(p_reference)) not between 1 and 250 then raise exception using errcode='22023',message='Completá los importes, cotización, medio y comprobante reales.';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_night_audit_ledger:'||p_property_id::text,0));
 select * into p from public.pagos where property_id=p_property_id and id=p_payment_id for update;
 if not found or p.moneda=p.payment_currency or p.source='deposit' or lower(trim(coalesce(p.estado,''))) not in ('confirmado','approved') or p_settlement_currency is distinct from p.payment_currency or p.moneda not in ('ARS','USD') or p.payment_currency not in ('ARS','USD') then raise exception using errcode='22023',message='El pago no admite este reintegro multimoneda.';end if;
 select * into e from private.hl_night_audit_fx_refunds where property_id=p_property_id and operation_key=p_operation_key;
 if found then
  if (e.payment_id,e.accounting_amount,e.settlement_amount,e.settlement_currency,e.fx_rate,e.asset_key,e.reference) is not distinct from (p_payment_id,p_accounting_amount,p_settlement_amount,p_settlement_currency,p_fx_rate,p_asset_key,trim(p_reference)) then return jsonb_build_object('recorded',true,'already_recorded',true,'posting_date',e.posting_date);end if;
  raise exception using errcode='22023',message='La clave de operación ya corresponde a otro reintegro.';
 end if;
 select coalesce(sum(accounting_amount),0),coalesce(sum(settlement_amount),0) into v_existing_accounting,v_existing_settlement from private.hl_night_audit_fx_refunds where property_id=p_property_id and payment_id=p_payment_id;
 if p.refunded_amount is distinct from v_existing_accounting or v_existing_accounting+p_accounting_amount>p.monto or v_existing_settlement+p_settlement_amount>p.payment_amount then raise exception using errcode='22023',message='El importe supera el saldo reintegrable o falta evidencia previa.';end if;
 v_expected:=round(case when p.moneda='ARS' then p_settlement_amount*p_fx_rate else p_settlement_amount/p_fx_rate end,2);
 if abs(v_expected-p_accounting_amount)>.01 then raise exception using errcode='22023',message='El reintegro no concilia con su cotización confirmada.';end if;
 -- Full accounting refund must also exhaust actual settlement for this supported route.
 if (v_existing_accounting+p_accounting_amount=p.monto)<>(v_existing_settlement+p_settlement_amount=p.payment_amount) then raise exception using errcode='22023',message='La diferencia cambiaria final requiere conciliación específica.';end if;
 select coalesce((select nullif(settings->'preferences'->>'timezone','') from public.property_settings where property_id=p_property_id),'America/Argentina/Buenos_Aires') into v_zone;
 v_original:=(p.created_at at time zone v_zone)::date;v_date:=private.hl_night_audit_local_date(p_property_id);
 if not exists(select 1 from private.hl_night_audit_journal_closures where property_id=p_property_id and ledger_date=v_original) or v_date<=v_original or public.hl_accounting_period_closed(p_property_id,v_date) or exists(select 1 from private.hl_night_audit_ledger_days where property_id=p_property_id and ledger_date=v_date) then raise exception using errcode='55000',message='Se requiere un cobro de día cerrado y una fecha de reintegro abierta.';end if;
 select count(*) into v_count from public.hotel_chart_accounts where property_id=p_property_id and active and system_key=p_asset_key and kind='asset';
 if v_count<>1 then raise exception using errcode='22023',message='Cuenta del reintegro no inequívoca.';end if;
 if p_asset_key='cash' then
  v_session:=private.hl_cash_resolve_operation_session(p_property_id);
  if v_session is null then raise exception using errcode='22023',message='Abrí una caja para registrar el reintegro en efectivo.';end if;
 end if;
 set constraints private.hl_audit_post_source_event deferred;
 insert into private.hl_night_audit_fx_refunds(property_id,payment_id,operation_key,posting_date,accounting_amount,accounting_currency,settlement_amount,settlement_currency,fx_rate,asset_key,reference,actor_id)
 values(p_property_id,p_payment_id,p_operation_key,v_date,p_accounting_amount,p.moneda,p_settlement_amount,p.payment_currency,p_fx_rate,p_asset_key,trim(p_reference),v_actor) returning * into e;
 update public.pagos set refunded_amount=v_existing_accounting+p_accounting_amount,updated_at=now() where property_id=p_property_id and id=p_payment_id;
 if p_asset_key='cash' then
  insert into public.hotel_cash_movements(property_id,session_id,reservation_id,movement_type,method,amount,currency,concept,reference,created_by) values(p_property_id,v_session,p.reserva_id,'expense','Efectivo',p_settlement_amount,p_settlement_currency,'Reintegro multimoneda','fx-refund:'||e.id::text,v_actor);
 end if;
 return jsonb_build_object('recorded',true,'already_recorded',false,'posting_date',v_date,'refund_id',e.id);
end $function$
;
