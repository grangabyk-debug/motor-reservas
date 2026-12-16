-- Auditable transfer within the customer control account: no payment or new revenue.
alter table public.hotel_receivable_assignments add column posting_date date;
create function private.hl_receivable_transfer_date() returns trigger language plpgsql security definer set search_path to '' as $$
begin
 new.posting_date:=private.hl_night_audit_local_date(new.property_id);
 if public.hl_accounting_period_closed(new.property_id,new.posting_date) or exists(select 1 from private.hl_night_audit_ledger_days where property_id=new.property_id and ledger_date=new.posting_date) then raise exception 'La fecha contable está cerrada.';end if;
 return new;
end $$;
revoke all on function private.hl_receivable_transfer_date() from public,anon,authenticated;
create trigger hl_receivable_transfer_date before insert on public.hotel_receivable_assignments for each row execute function private.hl_receivable_transfer_date();
create view public.hotel_receivable_book_transfers with (security_invoker=true) as
select a.id as transfer_id,a.property_id,a.folio_id,a.account_id,a.currency,a.posting_date,a.assigned_at,a.assigned_by,a.note,
 x.book,x.debit,x.credit
from public.hotel_receivable_assignments a cross join lateral (values ('guest'::text,0::numeric,a.assigned_balance),('receivable'::text,a.assigned_balance,0::numeric)) x(book,debit,credit)
where a.posting_date is not null;
revoke all on public.hotel_receivable_book_transfers from public,anon,authenticated;
grant select on public.hotel_receivable_book_transfers to authenticated;
-- Preserve historical observed balances prospectively. No historical backfill.
CREATE OR REPLACE FUNCTION private.hl_operational_book_balances_core(p_property_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_rows jsonb;v_issues bigint;v_missing bigint;
begin
 with charges as (select folio_id,currency,sum(total) amount from public.hotel_folio_items where property_id=p_property_id and status='active' group by 1,2),
 allocations as (select folio_id,currency,sum(amount) amount from public.hotel_folio_payment_allocations where property_id=p_property_id group by 1,2),
 balances as (
 select f.id,f.currency,case when ar.id is null then 'guest' else 'receivable' end book,coalesce(c.amount,0)-coalesce(a.amount,0) balance,
 f.currency in ('ARS','USD') and not exists(select 1 from charges x where x.folio_id=f.id and x.currency is distinct from f.currency) and not exists(select 1 from allocations x where x.folio_id=f.id and x.currency is distinct from f.currency) and (ar.id is null or ar.currency=f.currency) as consistent
 from public.hotel_folios f left join charges c on c.folio_id=f.id and c.currency=f.currency left join allocations a on a.folio_id=f.id and a.currency=f.currency left join public.hotel_receivable_assignments ar on ar.property_id=f.property_id and ar.folio_id=f.id where f.property_id=p_property_id
 ), entries as (
 select book,currency,balance amount from balances where consistent
 union all select 'internal',currency,case when kind in ('charge','reverse_payment') then amount else -amount end from public.hotel_internal_account_entries where property_id=p_property_id
 union all select 'deposit',currency,amount from public.hotel_deposits where property_id=p_property_id and status='held' and currency in ('ARS','USD')
 ), totals as (select b.book,c.currency,coalesce(sum(e.amount),0) balance from (values('guest'),('receivable'),('internal'),('deposit')) b(book) cross join (values('ARS'),('USD')) c(currency) left join entries e on e.book=b.book and e.currency=c.currency group by 1,2)
 select (select jsonb_agg(to_jsonb(t) order by currency,book) from totals t),(select count(*) from balances where not consistent) into v_rows,v_issues;
 select count(*) into v_missing from public.reservas r where r.property_id=p_property_id and r.estado in ('alojado','finalizada','confirmada') and not exists(select 1 from public.hotel_folios f where f.property_id=r.property_id and f.reservation_id=r.id);
 return jsonb_build_object('property_id',p_property_id,'as_of',now(),'rows',v_rows,'inconsistent_folios',v_issues,'reservations_without_folio',v_missing,'historical',false,'formal_gl_reclassification',false);
end $function$
;
revoke all on function private.hl_operational_book_balances_core(uuid) from public,anon,authenticated;
create table private.hl_book_balance_snapshots (
 property_id uuid not null references public.properties(id),
 book_date date not null,
 captured_at timestamptz not null default clock_timestamp(),
 payload jsonb not null,
 primary key(property_id,book_date)
);
alter table private.hl_book_balance_snapshots enable row level security;
revoke all on private.hl_book_balance_snapshots from public,anon,authenticated;
create function private.hl_capture_book_balances(p_property_id uuid) returns void language plpgsql security definer set search_path to '' as $$
declare v_date date;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_night_audit_ledger:'||p_property_id::text,0));
 v_date:=private.hl_night_audit_local_date(p_property_id);
 insert into private.hl_book_balance_snapshots(property_id,book_date,payload) values(p_property_id,v_date,private.hl_operational_book_balances_core(p_property_id))
 on conflict(property_id,book_date) do update set payload=excluded.payload,captured_at=clock_timestamp();
end $$;
revoke all on function private.hl_capture_book_balances(uuid) from public,anon,authenticated;
create table private.hl_book_snapshot_queue(property_id uuid not null, transaction_id text not null,primary key(property_id,transaction_id));
alter table private.hl_book_snapshot_queue enable row level security;
revoke all on private.hl_book_snapshot_queue from public,anon,authenticated;
create function private.hl_enqueue_book_snapshot() returns trigger language plpgsql security definer set search_path to '' as $$
declare p uuid;
begin
 for p in select distinct id from unnest(array[case when tg_op<>'INSERT' then old.property_id end,case when tg_op<>'DELETE' then new.property_id end]) id where id is not null order by id loop
 insert into private.hl_book_snapshot_queue values(p,pg_catalog.pg_current_xact_id()::text) on conflict do nothing;
 end loop;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
revoke all on function private.hl_enqueue_book_snapshot() from public,anon,authenticated;
create function private.hl_flush_book_snapshot() returns trigger language plpgsql security definer set search_path to '' as $$
begin
 perform private.hl_capture_book_balances(new.property_id);
 delete from private.hl_book_snapshot_queue where property_id=new.property_id and transaction_id=new.transaction_id;
 return new;
end $$;
revoke all on function private.hl_flush_book_snapshot() from public,anon,authenticated;
create constraint trigger hl_book_snapshot_flush after insert on private.hl_book_snapshot_queue deferrable initially deferred for each row execute function private.hl_flush_book_snapshot();
create trigger hl_book_snapshot_enqueue after insert or update or delete on public.hotel_folios for each row execute function private.hl_enqueue_book_snapshot();
create trigger hl_book_snapshot_enqueue after insert or update or delete on public.hotel_folio_items for each row execute function private.hl_enqueue_book_snapshot();
create trigger hl_book_snapshot_enqueue after insert or update or delete on public.hotel_folio_payment_allocations for each row execute function private.hl_enqueue_book_snapshot();
create trigger hl_book_snapshot_enqueue after insert or update or delete on public.hotel_receivable_assignments for each row execute function private.hl_enqueue_book_snapshot();
create trigger hl_book_snapshot_enqueue after insert or update or delete on public.hotel_internal_account_entries for each row execute function private.hl_enqueue_book_snapshot();
create trigger hl_book_snapshot_enqueue after insert or update or delete on public.hotel_deposits for each row execute function private.hl_enqueue_book_snapshot();
-- Initial observation, not a reconstructed opening balance.
insert into private.hl_book_balance_snapshots(property_id,book_date,payload)
select id,private.hl_night_audit_local_date(id),private.hl_operational_book_balances_core(id) from public.properties;
create function private.hl_book_balances_at(p_property_id uuid,p_date date) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_today date; s private.hl_book_balance_snapshots%rowtype; v_transfer jsonb;
begin
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then raise exception using errcode='42501',message='No tenés permiso para consultar los libros.';end if;
 v_today:=private.hl_night_audit_local_date(p_property_id);
 if p_date is null or p_date>v_today then raise exception 'Fecha inválida.';end if;
 select coalesce(jsonb_agg(to_jsonb(t) order by currency,book),'[]') into v_transfer from (select currency,book,sum(debit) debit,sum(credit) credit from public.hotel_receivable_book_transfers where property_id=p_property_id and posting_date=p_date group by currency,book)t;
 if p_date=v_today then return private.hl_operational_book_balances_core(p_property_id)||jsonb_build_object('requested_date',p_date,'today',v_today,'available',true,'observed_date',v_today,'transfers',v_transfer);end if;
 select * into s from private.hl_book_balance_snapshots where property_id=p_property_id and book_date<=p_date order by book_date desc limit 1;
 if not found then return jsonb_build_object('property_id',p_property_id,'requested_date',p_date,'today',v_today,'available',false,'rows','[]'::jsonb,'transfers',v_transfer);end if;
 return s.payload||jsonb_build_object('requested_date',p_date,'today',v_today,'available',true,'historical',true,'observed_date',s.book_date,'as_of',s.captured_at,'transfers',v_transfer);
end $$;
revoke all on function private.hl_book_balances_at(uuid,date) from public,anon,authenticated;
grant execute on function private.hl_book_balances_at(uuid,date) to authenticated;
create function public.hl_book_balances_at(p_property_id uuid,p_date date) returns jsonb language sql stable security invoker set search_path to '' as $$select private.hl_book_balances_at(p_property_id,p_date)$$;
revoke all on function public.hl_book_balances_at(uuid,date) from public,anon,authenticated;
grant execute on function public.hl_book_balances_at(uuid,date) to authenticated;
-- Exact drawer for new deposit receipt; old callers retain fail-closed routing.
alter table public.hotel_deposits add column cash_session_id uuid;
alter table public.hotel_deposits add constraint hl_deposit_cash_session_property_fk foreign key(cash_session_id,property_id) references public.hotel_cash_sessions(id,property_id);
create function private.hl_deposit_cash_session_immutable() returns trigger language plpgsql set search_path to '' as $$
begin if new.cash_session_id is distinct from old.cash_session_id then raise exception 'La caja de recepción del depósito es inmutable.';end if;return new;end $$;
revoke all on function private.hl_deposit_cash_session_immutable() from public,anon,authenticated;
create trigger hl_deposit_cash_session_immutable before update of cash_session_id on public.hotel_deposits for each row execute function private.hl_deposit_cash_session_immutable();
CREATE OR REPLACE FUNCTION private.hl_night_audit_deposit_cash_receipt()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_session uuid;v_zone text;
begin
 if new.cash_session_id is not null and (private.hl_night_audit_deposit_asset(new.method) is distinct from 'cash' or not exists(select 1 from private.hl_night_audit_journal_start where property_id=new.property_id)) then raise exception 'La caja explícita requiere un depósito en efectivo con diario inicializado.';end if;
 if not exists(select 1 from private.hl_night_audit_journal_start where property_id=new.property_id) or private.hl_night_audit_deposit_asset(new.method) is distinct from 'cash' then return new;end if;
 select coalesce((select nullif(settings->'preferences'->>'timezone','') from public.property_settings where property_id=new.property_id),'America/Argentina/Buenos_Aires') into v_zone;
 if (new.held_at at time zone v_zone)::date<>private.hl_night_audit_local_date(new.property_id) then raise exception using errcode='22023',message='Un depósito en efectivo necesita una caja abierta de su fecha real.';end if;
 v_session:=private.hl_cash_resolve_operation_session(new.property_id,new.cash_session_id);
 if v_session is null then raise exception using errcode='22023',message='Abrí la caja para recibir el depósito en efectivo.';end if;
 insert into public.hotel_cash_movements(property_id,session_id,reservation_id,movement_type,method,amount,currency,concept,reference,created_by) values(new.property_id,v_session,new.reserva_id,'income','Efectivo',new.amount,new.currency,'Depósito recibido','deposit-hold:'||new.id::text,coalesce(new.created_by,auth.uid()));
 return new;
end $function$
;
CREATE OR REPLACE FUNCTION private.hl_night_audit_record_deposit_refund_drawer(p_property_id uuid, p_deposit_id uuid, p_asset_key text, p_reference text, p_currency text, p_amount numeric, p_session_id uuid)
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
  v_session:=private.hl_cash_resolve_operation_session(p_property_id,p_session_id);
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
revoke all on function private.hl_night_audit_record_deposit_refund_drawer(uuid,uuid,text,text,text,numeric,uuid) from public,anon,authenticated;
grant execute on function private.hl_night_audit_record_deposit_refund_drawer(uuid,uuid,text,text,text,numeric,uuid) to authenticated;
create function public.hl_night_audit_record_deposit_refund_drawer(p_property_id uuid, p_deposit_id uuid, p_asset_key text, p_reference text, p_currency text, p_amount numeric,p_session_id uuid) returns jsonb language sql security invoker set search_path to '' as $$select private.hl_night_audit_record_deposit_refund_drawer(p_property_id,p_deposit_id,p_asset_key,p_reference,p_currency,p_amount,p_session_id)$$;
revoke all on function public.hl_night_audit_record_deposit_refund_drawer(uuid,uuid,text,text,text,numeric,uuid) from public,anon,authenticated;
grant execute on function public.hl_night_audit_record_deposit_refund_drawer(uuid,uuid,text,text,text,numeric,uuid) to authenticated;
CREATE OR REPLACE FUNCTION private.hl_night_audit_record_fx_refund_drawer(p_property_id uuid, p_payment_id bigint, p_operation_key uuid, p_accounting_amount numeric, p_settlement_amount numeric, p_settlement_currency text, p_fx_rate numeric, p_asset_key text, p_reference text, p_session_id uuid)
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
  v_session:=private.hl_cash_resolve_operation_session(p_property_id,p_session_id);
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
revoke all on function private.hl_night_audit_record_fx_refund_drawer(uuid,bigint,uuid,numeric,numeric,text,numeric,text,text,uuid) from public,anon,authenticated;
grant execute on function private.hl_night_audit_record_fx_refund_drawer(uuid,bigint,uuid,numeric,numeric,text,numeric,text,text,uuid) to authenticated;
create function public.hl_night_audit_record_fx_refund_drawer(p_property_id uuid, p_payment_id bigint, p_operation_key uuid, p_accounting_amount numeric, p_settlement_amount numeric, p_settlement_currency text, p_fx_rate numeric, p_asset_key text, p_reference text,p_session_id uuid) returns jsonb language sql security invoker set search_path to '' as $$select private.hl_night_audit_record_fx_refund_drawer(p_property_id,p_payment_id,p_operation_key,p_accounting_amount,p_settlement_amount,p_settlement_currency,p_fx_rate,p_asset_key,p_reference,p_session_id)$$;
revoke all on function public.hl_night_audit_record_fx_refund_drawer(uuid,bigint,uuid,numeric,numeric,text,numeric,text,text,uuid) from public,anon,authenticated;
grant execute on function public.hl_night_audit_record_fx_refund_drawer(uuid,bigint,uuid,numeric,numeric,text,numeric,text,text,uuid) to authenticated;
create function private.hl_receive_deposit_drawer(p_property_id uuid,p_reservation_id bigint,p_deposit_id uuid,p_amount numeric,p_currency text,p_method text,p_reference text,p_session_id uuid)
returns uuid language plpgsql security definer set search_path to '' as $$
declare d public.hotel_deposits%rowtype;v_date date;v_start date;v_asset text;
begin
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then raise exception using errcode='42501',message='No tenés permiso para registrar depósitos.';end if;
 v_asset:=private.hl_night_audit_deposit_asset(p_method);
 if p_deposit_id is null or p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) or p_currency is null or p_currency not in ('ARS','USD') or v_asset is null or p_reference is null or length(trim(p_reference)) not between 1 and 250 or (v_asset='cash')<>(p_session_id is not null) then raise exception 'Completá el importe, medio, referencia y caja real.';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_night_audit_ledger:'||p_property_id::text,0));
 select * into d from public.hotel_deposits where id=p_deposit_id and property_id=p_property_id;
 if found then
 if (d.reserva_id,d.amount,d.currency,d.method,d.reference,d.cash_session_id) is not distinct from (p_reservation_id,p_amount,p_currency,p_method,trim(p_reference),p_session_id) then return d.id;end if;
 raise exception 'Identificador de depósito ya utilizado.';end if;
 select first_date into v_start from private.hl_night_audit_journal_start where property_id=p_property_id;
 v_date:=private.hl_night_audit_local_date(p_property_id);
 if v_start is null or v_date<v_start or public.hl_accounting_period_closed(p_property_id,v_date) or exists(select 1 from private.hl_night_audit_ledger_days where property_id=p_property_id and ledger_date=v_date) then raise exception 'El diario debe estar inicializado y la fecha abierta.';end if;
 if not exists(select 1 from public.reservas where id=p_reservation_id and property_id=p_property_id and estado in ('confirmada','alojado','pendiente')) then raise exception 'Reserva no disponible para recibir depósito.';end if;
 insert into public.hotel_deposits(id,property_id,reserva_id,amount,currency,method,reference,created_by,cash_session_id) values(p_deposit_id,p_property_id,p_reservation_id,p_amount,p_currency,p_method,trim(p_reference),auth.uid(),p_session_id);
 return p_deposit_id;
end $$;
revoke all on function private.hl_receive_deposit_drawer(uuid,bigint,uuid,numeric,text,text,text,uuid) from public,anon,authenticated;
grant execute on function private.hl_receive_deposit_drawer(uuid,bigint,uuid,numeric,text,text,text,uuid) to authenticated;
create function public.hl_receive_deposit_drawer(p_property_id uuid,p_reservation_id bigint,p_deposit_id uuid,p_amount numeric,p_currency text,p_method text,p_reference text,p_session_id uuid) returns uuid language sql security invoker set search_path to '' as $$select private.hl_receive_deposit_drawer(p_property_id,p_reservation_id,p_deposit_id,p_amount,p_currency,p_method,p_reference,p_session_id)$$;
revoke all on function public.hl_receive_deposit_drawer(uuid,bigint,uuid,numeric,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.hl_receive_deposit_drawer(uuid,bigint,uuid,numeric,text,text,text,uuid) to authenticated;
