-- Candidate: explicit, append-only FX refund evidence for a previously closed receipt.
-- Records an already performed refund; never calls payment providers. Settlement currency must
-- match the original received currency, with a separately confirmed conversion and actual asset.
create table private.hl_night_audit_fx_refunds(
 id uuid primary key default gen_random_uuid(),
 property_id uuid not null references public.properties(id),
 payment_id bigint not null references public.pagos(id),
 operation_key uuid not null,
 posting_date date not null,
 accounting_amount numeric not null check(accounting_amount>0 and accounting_amount=round(accounting_amount,2)),
 accounting_currency text not null check(accounting_currency in ('ARS','USD')),
 settlement_amount numeric not null check(settlement_amount>0 and settlement_amount=round(settlement_amount,2)),
 settlement_currency text not null check(settlement_currency in ('ARS','USD')),
 fx_rate numeric not null check(fx_rate>0),
 asset_key text not null check(asset_key in ('cash','bank','wallets')),
 reference text not null check(length(trim(reference)) between 1 and 250),
 actor_id uuid not null,
 recorded_at timestamptz not null default clock_timestamp(),
 unique(property_id,operation_key)
);
alter table private.hl_night_audit_fx_refunds enable row level security;
revoke all on private.hl_night_audit_fx_refunds from public,anon,authenticated,service_role;
create trigger hl_audit_fx_refund_immutable before update or delete on private.hl_night_audit_fx_refunds for each row execute function private.hl_night_audit_immutable_rows();
create trigger hl_audit_fx_refund_no_truncate before truncate on private.hl_night_audit_fx_refunds for each statement execute function private.hl_night_audit_immutable_rows();

create function private.hl_night_audit_record_fx_refund(p_property_id uuid,p_payment_id bigint,p_operation_key uuid,p_accounting_amount numeric,p_settlement_amount numeric,p_settlement_currency text,p_fx_rate numeric,p_asset_key text,p_reference text)
returns jsonb language plpgsql security definer set search_path='' as $fn$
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
  select id into v_session from public.hotel_cash_sessions where property_id=p_property_id and status='open' order by opened_at desc limit 1 for update;
  if not found then raise exception using errcode='22023',message='Abrí una caja para registrar el reintegro en efectivo.';end if;
 end if;
 set constraints private.hl_audit_post_source_event deferred;
 insert into private.hl_night_audit_fx_refunds(property_id,payment_id,operation_key,posting_date,accounting_amount,accounting_currency,settlement_amount,settlement_currency,fx_rate,asset_key,reference,actor_id)
 values(p_property_id,p_payment_id,p_operation_key,v_date,p_accounting_amount,p.moneda,p_settlement_amount,p.payment_currency,p_fx_rate,p_asset_key,trim(p_reference),v_actor) returning * into e;
 update public.pagos set refunded_amount=v_existing_accounting+p_accounting_amount,updated_at=now() where property_id=p_property_id and id=p_payment_id;
 if p_asset_key='cash' then
  insert into public.hotel_cash_movements(property_id,session_id,reservation_id,movement_type,method,amount,currency,concept,reference,created_by) values(p_property_id,v_session,p.reserva_id,'expense','Efectivo',p_settlement_amount,p_settlement_currency,'Reintegro multimoneda','fx-refund:'||e.id::text,v_actor);
 end if;
 return jsonb_build_object('recorded',true,'already_recorded',false,'posting_date',v_date,'refund_id',e.id);
end $fn$;
revoke all on function private.hl_night_audit_record_fx_refund(uuid,bigint,uuid,numeric,numeric,text,numeric,text,text) from public,anon,authenticated,service_role;
