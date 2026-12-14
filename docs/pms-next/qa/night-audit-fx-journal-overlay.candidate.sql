-- Candidate: actual settlement and evidenced refunds, separate balances by currency.
create or replace function private.hl_night_audit_fx_lines(p_property_id uuid,p_date date)
returns jsonb language plpgsql stable set search_path='' as $fn$
declare p record;e record;v_zone text;v_clearing text;v_clear_name text;v_asset text;v_asset_name text;v_key text;v_count int;v_result jsonb:='[]';v_expected numeric;v_tol numeric;v_base jsonb;v_settlement jsonb;v_ref numeric;v_paid_ref numeric;v_net numeric;v_settlement_net numeric;v_ref_asset text;v_ref_name text;
begin
 select coalesce((select nullif(ps.settings->'preferences'->>'timezone','') from public.property_settings ps where ps.property_id=p_property_id),'America/Argentina/Buenos_Aires') into v_zone;
 for p in select x.* from public.pagos x where x.property_id=p_property_id and lower(trim(coalesce(x.estado,''))) in ('confirmado','approved') and x.payment_currency is distinct from x.moneda and (x.created_at at time zone v_zone)::date=p_date loop
  if p.moneda not in ('ARS','USD') or p.payment_currency not in ('ARS','USD') or p.monto<=0 or p.payment_amount<=0 or p.fx_rate<=0 or p.source='deposit' then raise exception using errcode='22023',message='La liquidación multimoneda requiere evidencia del importe real.';end if;
  v_expected:=round(case when p.moneda='ARS' then p.payment_amount*p.fx_rate else p.payment_amount/p.fx_rate end,2);
  v_tol:=case when p.moneda='ARS' then greatest(.01,p.fx_rate/200) else .01 end;
  if abs(p.monto-v_expected)>v_tol or p.monto<>round(p.monto,2) or p.payment_amount<>round(p.payment_amount,2) then raise exception using errcode='22023',message='El importe del cobro no concilia con la cotización guardada.';end if;
  select coalesce(sum(accounting_amount),0),coalesce(sum(settlement_amount),0) into v_ref,v_paid_ref from private.hl_night_audit_fx_refunds where property_id=p_property_id and payment_id=p.id;
  if p.refunded_amount is distinct from v_ref or v_ref>p.monto or v_paid_ref>p.payment_amount or exists(select 1 from private.hl_night_audit_fx_refunds rf where rf.property_id=p_property_id and rf.payment_id=p.id and (rf.accounting_currency<>p.moneda or rf.settlement_currency<>p.payment_currency or rf.posting_date<=p_date)) then raise exception using errcode='22023',message='La devolución multimoneda requiere evidencia del importe real.';end if;
  v_net:=p.monto-v_ref;v_settlement_net:=p.payment_amount-v_paid_ref;
  if (v_net=0)<>(v_settlement_net=0) then raise exception using errcode='22023',message='Saldo multimoneda incompatible.';end if;
  select count(*),max(code),max(name) into v_count,v_clearing,v_clear_name from public.hotel_chart_accounts where property_id=p_property_id and active and kind='asset' and system_key='fx_clearing';
  if v_count<>1 then raise exception using errcode='22023',message='Falta una cuenta de compensación multimoneda inequívoca.';end if;
  v_key:=case when lower(trim(coalesce(p.metodo,''))) in ('efectivo','cash') then 'cash'
   when lower(trim(coalesce(p.metodo,''))) like '%mercado pago%' or lower(trim(coalesce(p.metodo,''))) like '%tarjeta%' or lower(trim(coalesce(p.metodo,''))) like '%crédito%' or lower(trim(coalesce(p.metodo,''))) like '%credito%' or lower(trim(coalesce(p.metodo,''))) like '%débito%' or lower(trim(coalesce(p.metodo,''))) like '%debito%' then 'wallets'
   when lower(trim(coalesce(p.metodo,''))) in ('transferencia','transferencia bancaria','bank transfer') then 'bank' end;
  select count(*),max(code),max(name) into v_count,v_asset,v_asset_name from public.hotel_chart_accounts where property_id=p_property_id and active and kind='asset' and system_key=v_key;
  if v_count<>1 or v_asset=v_clearing then raise exception using errcode='22023',message='No se pudo conciliar el medio de cobro multimoneda.';end if;
  v_base:=jsonb_build_object('entry_key','pay:'||p.id::text,'source_type','payment','source_id',p.id::text,'currency',p.moneda,'reservation_id',p.reserva_id,'reference',p.id::text,'description','Contrapartida del cobro en '||p.payment_currency||' · TC '||p.fx_rate::text);
  v_settlement:=v_base||jsonb_build_object('currency',p.payment_currency,'description','Importe efectivamente recibido · TC '||p.fx_rate::text);
  if v_net>0 then v_result:=v_result||jsonb_build_array(v_base||jsonb_build_object('account_code',v_clearing,'account_name',v_clear_name,'debit',v_net,'credit',0));end if;
  v_result:=v_result||jsonb_build_array(v_settlement||jsonb_build_object('account_code',v_asset,'account_name',v_asset_name,'debit',p.payment_amount,'credit',0));
  if v_settlement_net>0 then v_result:=v_result||jsonb_build_array(v_settlement||jsonb_build_object('account_code',v_clearing,'account_name',v_clear_name,'debit',0,'credit',v_settlement_net));end if;
  for e in select * from private.hl_night_audit_fx_refunds where property_id=p_property_id and payment_id=p.id order by recorded_at,id loop
   select count(*),max(code),max(name) into v_count,v_ref_asset,v_ref_name from public.hotel_chart_accounts where property_id=p_property_id and active and kind='asset' and system_key=e.asset_key;
   if v_count<>1 or v_ref_asset=v_clearing then raise exception using errcode='22023',message='Cuenta del reintegro multimoneda no inequívoca.';end if;
   if e.asset_key='cash' and (select count(*) from public.hotel_cash_movements m where m.property_id=p_property_id and m.reference='fx-refund:'||e.id::text and m.movement_type='expense' and m.currency=e.settlement_currency and m.amount=e.settlement_amount and m.session_id is not null)<>1 then raise exception using errcode='22023',message='Reintegro multimoneda sin movimiento de caja conciliado.';end if;
   v_result:=v_result||jsonb_build_array(v_settlement||jsonb_build_object('account_code',v_ref_asset,'account_name',v_ref_name,'debit',0,'credit',e.settlement_amount,'description','Reintegro documentado · '||e.reference));
  end loop;
 end loop;
 return v_result;
end $fn$;
revoke all on function private.hl_night_audit_fx_lines(uuid,date) from public,anon,authenticated,service_role;

create or replace function private.hl_night_audit_source_lines(p_property_id uuid,p_date date)
returns jsonb language sql stable set search_path='' as $fn$
 select coalesce(jsonb_agg(jsonb_build_object(
 'entry_key',l.entry_key,'source_type',l.source_type,'source_id',l.source_id,
 'account_code',l.account_code,'account_name',l.account_name,'currency',l.currency,
 'debit',l.debit,'credit',l.credit,'reservation_id',l.reservation_id,
 'reference',l.reference,'description',l.description)
 order by l.entry_key,l.source_type,l.source_id,l.account_code,l.currency,l.debit,l.credit),'[]'::jsonb)
 ||private.hl_night_audit_accrual_lines(p_property_id,p_date)
 ||private.hl_night_audit_fx_lines(p_property_id,p_date)
 ||private.hl_night_audit_deposit_refund_lines(p_property_id,p_date)
 from private.hl_night_audit_canonical_source l
 where l.property_id=p_property_id and l.entry_date=p_date
 and not (l.source_type='cash_movement' and exists(select 1 from public.hotel_deposits d where d.property_id=l.property_id and l.reference='deposit-hold:'||d.id::text and private.hl_night_audit_deposit_asset(d.method)='cash'))
 and not (l.source_type='cash_movement' and exists(select 1 from private.hl_night_audit_deposit_refunds r where r.property_id=l.property_id and l.reference='deposit-refund:'||r.deposit_id::text and r.asset_key='cash'))
 and not (l.source_type='cash_movement' and exists(select 1 from private.hl_night_audit_fx_refunds r where r.property_id=l.property_id and l.reference='fx-refund:'||r.id::text and r.asset_key='cash'))
 and not (l.source_type='payment' and l.debit>0 and exists(select 1 from public.pagos p where p.property_id=l.property_id and p.id::text=l.source_id and p.payment_currency is distinct from p.moneda))
$fn$;
revoke all on function private.hl_night_audit_source_lines(uuid,date) from public,anon,authenticated,service_role;
