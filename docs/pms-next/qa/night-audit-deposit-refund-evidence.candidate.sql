-- Candidate, no public grant: recording a payout is NOT initiating a money transfer.
-- The hotel must confirm actual method, currency and full deposit amount.
create table private.hl_night_audit_deposit_refunds(
 property_id uuid not null references public.properties(id),
 deposit_id uuid primary key references public.hotel_deposits(id),
 posting_date date not null,
 amount numeric not null check(amount>0 and amount=round(amount,2)),
 currency text not null check(currency in ('ARS','USD')),
 asset_key text not null check(asset_key in ('cash','bank','wallets')),
 reference text not null check(length(trim(reference)) between 1 and 250),
 actor_id uuid not null,
 recorded_at timestamptz not null default clock_timestamp()
);
alter table private.hl_night_audit_deposit_refunds enable row level security;
revoke all on private.hl_night_audit_deposit_refunds from public,anon,authenticated,service_role;
create trigger hl_audit_deposit_evidence_immutable before update or delete on private.hl_night_audit_deposit_refunds for each row execute function private.hl_night_audit_immutable_rows();
create trigger hl_audit_deposit_evidence_no_truncate before truncate on private.hl_night_audit_deposit_refunds for each statement execute function private.hl_night_audit_immutable_rows();

create function private.hl_night_audit_deposit_asset(p_method text) returns text language sql immutable set search_path='' as $fn$
 select case when lower(trim(coalesce(p_method,''))) in ('efectivo','cash') then 'cash'
 when lower(trim(coalesce(p_method,''))) in ('transferencia','transferencia bancaria','bank transfer') then 'bank'
 when lower(trim(coalesce(p_method,''))) in ('mercado pago','tarjeta','tarjeta de crédito','tarjeta de débito') then 'wallets' end
$fn$;

create function private.hl_night_audit_deposit_guard() returns trigger language plpgsql security definer set search_path='' as $fn$
declare v_start date;v_property uuid;v_zone text;v_refund private.hl_night_audit_deposit_refunds%rowtype;
begin
 v_property:=case when tg_op='DELETE' then old.property_id else new.property_id end;
 select first_date into v_start from private.hl_night_audit_journal_start where property_id=v_property;
 if not found then if tg_op='DELETE' then return old;else return new;end if;end if;
 if tg_op='DELETE' then raise exception using errcode='55000',message='No se elimina un depósito en un diario activo; registrá su resolución documentada.';end if;
 if tg_op='INSERT' then
  if new.status<>'held' or private.hl_night_audit_deposit_asset(new.method) is null or new.currency not in ('ARS','USD') or new.amount<>round(new.amount,2) then raise exception using errcode='22023',message='El depósito necesita importe, moneda y medio de recepción comprobables.';end if;
  select coalesce((select nullif(settings->'preferences'->>'timezone','') from public.property_settings where property_id=v_property),'America/Argentina/Buenos_Aires') into v_zone;
  if (new.held_at at time zone v_zone)::date<v_start then raise exception using errcode='22023',message='El depósito es anterior al inicio contable.';end if;
  return new;
 end if;
 if (new.property_id,new.reserva_id,new.amount,new.currency,new.method,new.held_at) is distinct from (old.property_id,old.reserva_id,old.amount,old.currency,old.method,old.held_at) then raise exception using errcode='55000',message='No se reescribe la recepción original del depósito.';end if;
 if new.status is distinct from old.status then
  if old.status<>'held' or new.status not in ('applied','refunded') then raise exception using errcode='55000',message='La resolución del depósito requiere un movimiento contable compatible.';end if;
  if new.status='refunded' then
   select * into v_refund from private.hl_night_audit_deposit_refunds where property_id=old.property_id and deposit_id=old.id;
   if not found or v_refund.amount<>old.amount or v_refund.currency<>old.currency then raise exception using errcode='22023',message='Registrá el medio y referencia reales de devolución antes de confirmarla.';end if;
  end if;
 end if;
 return new;
end $fn$;
create trigger hl_audit_deposit_evidence_guard before insert or update or delete on public.hotel_deposits for each row execute function private.hl_night_audit_deposit_guard();

create function private.hl_night_audit_deposit_cash_receipt() returns trigger language plpgsql security definer set search_path='' as $fn$
declare v_session uuid;v_zone text;
begin
 if not exists(select 1 from private.hl_night_audit_journal_start where property_id=new.property_id) or private.hl_night_audit_deposit_asset(new.method) is distinct from 'cash' then return new;end if;
 select coalesce((select nullif(settings->'preferences'->>'timezone','') from public.property_settings where property_id=new.property_id),'America/Argentina/Buenos_Aires') into v_zone;
 if (new.held_at at time zone v_zone)::date<>private.hl_night_audit_local_date(new.property_id) then raise exception using errcode='22023',message='Un depósito en efectivo necesita una caja abierta de su fecha real.';end if;
 select id into v_session from public.hotel_cash_sessions where property_id=new.property_id and status='open' order by opened_at desc limit 1 for update;
 if not found then raise exception using errcode='22023',message='Abrí la caja para recibir el depósito en efectivo.';end if;
 insert into public.hotel_cash_movements(property_id,session_id,reservation_id,movement_type,method,amount,currency,concept,reference,created_by) values(new.property_id,v_session,new.reserva_id,'income','Efectivo',new.amount,new.currency,'Depósito recibido','deposit-hold:'||new.id::text,coalesce(new.created_by,auth.uid()));
 return new;
end $fn$;
create trigger hl_audit_deposit_cash_receipt after insert on public.hotel_deposits for each row execute function private.hl_night_audit_deposit_cash_receipt();

create function private.hl_night_audit_record_deposit_refund(p_property_id uuid,p_deposit_id uuid,p_asset_key text,p_reference text,p_currency text,p_amount numeric)
returns jsonb language plpgsql security definer set search_path='' as $fn$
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
  select id into v_session from public.hotel_cash_sessions where property_id=p_property_id and status='open' order by opened_at desc limit 1 for update;
  if not found then raise exception using errcode='22023',message='Abrí la caja para registrar el reintegro en efectivo.';end if;
 end if;
 insert into private.hl_night_audit_deposit_refunds(property_id,deposit_id,posting_date,amount,currency,asset_key,reference,actor_id) values(p_property_id,p_deposit_id,v_date,p_amount,p_currency,p_asset_key,trim(p_reference),v_actor);
 perform public.hl_refund_deposit(p_deposit_id,trim(p_reference));
 if p_asset_key='cash' then
  insert into public.hotel_cash_movements(property_id,session_id,reservation_id,movement_type,method,amount,currency,concept,reference,created_by) values(p_property_id,v_session,v_dep.reserva_id,'expense','Efectivo',p_amount,p_currency,'Devolución de depósito','deposit-refund:'||p_deposit_id::text,v_actor);
 end if;
 return jsonb_build_object('recorded',true,'already_recorded',false,'posting_date',v_date);
end $fn$;
revoke all on function private.hl_night_audit_deposit_asset(text),private.hl_night_audit_deposit_guard(),private.hl_night_audit_deposit_cash_receipt(),private.hl_night_audit_record_deposit_refund(uuid,uuid,text,text,text,numeric) from public,anon,authenticated,service_role;

create function private.hl_night_audit_deposit_refund_lines(p_property_id uuid,p_date date) returns jsonb language plpgsql stable set search_path='' as $fn$
declare e record;v_zone text;v_adv text;v_adv_name text;v_asset text;v_asset_name text;v_count int;v_result jsonb:='[]';v_base jsonb;
begin
 select coalesce((select nullif(settings->'preferences'->>'timezone','') from public.property_settings where property_id=p_property_id),'America/Argentina/Buenos_Aires') into v_zone;
 for e in select r.*,d.reserva_id,d.status,d.refunded_at,d.amount deposit_amount,d.currency deposit_currency from private.hl_night_audit_deposit_refunds r join public.hotel_deposits d on d.property_id=r.property_id and d.id=r.deposit_id where r.property_id=p_property_id and r.posting_date=p_date loop
  if e.status<>'refunded' or e.amount<>e.deposit_amount or e.currency<>e.deposit_currency or (e.refunded_at at time zone v_zone)::date is distinct from p_date then raise exception using errcode='22023',message='La devolución documentada no coincide con el depósito.';end if;
  if e.asset_key='cash' and (select count(*) from public.hotel_cash_movements m where m.property_id=p_property_id and m.reference='deposit-refund:'||e.deposit_id::text and m.movement_type='expense' and m.currency=e.currency and m.amount=e.amount and m.session_id is not null)<>1 then raise exception using errcode='22023',message='La devolución en efectivo no concilia con caja.';end if;
  select count(*),max(code),max(name) into v_count,v_adv,v_adv_name from public.hotel_chart_accounts where property_id=p_property_id and active and system_key='guest_advances';if v_count<>1 then raise exception using errcode='22023',message='Cuenta de anticipos faltante o duplicada.';end if;
  select count(*),max(code),max(name) into v_count,v_asset,v_asset_name from public.hotel_chart_accounts where property_id=p_property_id and active and system_key=e.asset_key;if v_count<>1 or v_asset=v_adv then raise exception using errcode='22023',message='Cuenta del reintegro faltante o duplicada.';end if;
  v_base:=jsonb_build_object('entry_key','deposit-refund:'||e.deposit_id::text,'source_type','deposit_refund','source_id',e.deposit_id::text,'currency',e.currency,'reservation_id',e.reserva_id,'reference',e.reference,'description','Devolución de depósito');
  v_result:=v_result||jsonb_build_array(v_base||jsonb_build_object('account_code',v_adv,'account_name',v_adv_name,'debit',e.amount,'credit',0),v_base||jsonb_build_object('account_code',v_asset,'account_name',v_asset_name,'debit',0,'credit',e.amount));
 end loop;
 return v_result;
end $fn$;
revoke all on function private.hl_night_audit_deposit_refund_lines(uuid,date) from public,anon,authenticated,service_role;
