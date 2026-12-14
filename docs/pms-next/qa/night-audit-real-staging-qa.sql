-- Run ONLY on isolated, empty staging after installing the private candidate.
-- The caller must independently verify project ref wgoolznprwrjiwlgwrdo.
-- Every scenario is synthetic and rolled back; never run on a production connection.
do $qa$
declare
 p uuid:='70000000-0000-0000-0000-000000000001';p2 uuid:='70000000-0000-0000-0000-000000000002';
 u uuid:='71000000-0000-0000-0000-000000000001';u2 uuid:='71000000-0000-0000-0000-000000000002';
 mode text;d date;v jsonb;results jsonb:='{}';r jsonb;
 a bigint;h bigint;rid bigint;pay bigint;e uuid;item uuid;folio uuid;doc uuid;
 revenue numeric;unbilled numeric;deferred numeric;
begin
 if to_regclass('public.hl_billing_test_attempts') is null or exists(select 1 from public.properties) or exists(select 1 from auth.users) then raise exception 'QA requires verified empty staging';end if;
 foreach mode in array array['expense_permissions','payment_refunds','post_invoice','pre_invoice','fx_gate','fx_verified'] loop
 begin
  insert into auth.users(id,email,aud,role) values(u,'audit-qa-one@example.invalid','authenticated','authenticated'),(u2,'audit-qa-two@example.invalid','authenticated','authenticated');
  insert into public.hotel_module_catalog(module_code,label,category,base_required,active) values('core_pms','PMS QA','base',true,true),('finance','Finance QA','base',true,true),('housekeeping','Housekeeping QA','base',true,true);
  insert into public.properties(id,name,owner_id) values(p,'QA contable 1',u),(p2,'QA contable 2',u2);
  insert into public.property_members(property_id,user_id,role) values(p,u,'owner'),(p2,u2,'owner') on conflict do nothing;
  perform set_config('request.jwt.claim.sub',u::text,true);
  d:=private.hl_night_audit_local_date(p)-case when mode in ('post_invoice','pre_invoice') then 3 else 1 end;
  insert into private.hl_night_audit_journal_start(property_id,first_date,authorized_by) values(p,d,u);
  if mode='expense_permissions' then
   insert into public.hotel_accounting_expenses(property_id,occurred_on,concept,amount,currency,payment_method,created_by) values(p,d,'Gasto QA A',1000,'ARS','Transferencia',u) returning id into e;
   insert into public.hotel_accounting_expenses(property_id,occurred_on,concept,amount,currency,payment_method,created_by) values(p2,d,'Gasto QA B',2000,'ARS','Transferencia',u2);
   v:=private.hl_night_audit_close_journal(p,d);if v->>'journal_closed' is distinct from 'true' then raise exception 'expense close: %',v;end if;
   if private.hl_night_audit_close_journal(p,d)->>'already_closed' is distinct from 'true' then raise exception 'duplicate close';end if;
   update public.hotel_accounting_expenses set amount=1250 where id=e;set constraints all immediate;
   if (select sum((x->>'debit')::numeric) from private.hl_night_audit_ledger_corrections c cross join lateral jsonb_array_elements(c.lines)x where c.property_id=p) is distinct from 250::numeric then raise exception 'expense correction';end if;
   begin update private.hl_night_audit_ledger_days set source_lines='[]' where property_id=p;raise exception 'mutable ledger';exception when object_not_in_prerequisite_state then null;end;
   grant usage on schema private to authenticated;
   grant execute on function private.user_has_property_access(uuid),private.hl_operational_property_access(uuid),private.property_has_module(uuid,text),private.hl_night_audit_closed_report(uuid,date,date) to authenticated;
   grant select on public.properties,public.hotel_accounting_expenses to authenticated;
   set local role authenticated;
   if current_user<>'authenticated' or (select count(*) from public.properties)<>1 or (select count(*) from public.hotel_accounting_expenses)<>1 or (select sum(amount) from public.hotel_accounting_expenses) is distinct from 1250::numeric then raise exception 'RLS A';end if;
   if (private.hl_night_audit_closed_report(p,d,d)->'totals'->0->>'debit')::numeric is distinct from 1000::numeric then raise exception 'historical report';end if;
   perform set_config('request.jwt.claim.sub',u2::text,true);
   if (select count(*) from public.properties)<>1 or (select sum(amount) from public.hotel_accounting_expenses) is distinct from 2000::numeric then raise exception 'RLS B';end if;
   begin perform private.hl_night_audit_closed_report(p,d,d);raise exception 'cross tenant access';exception when insufficient_privilege then null;end;
   reset role;
   r:=jsonb_build_object('closed_original',1000,'adjustment',250,'duplicate_prevented',true,'immutable',true,'authenticated_rls',true,'cross_tenant_report_denied',true);
  else
   insert into public.alojamientos(property_id,nombre,user_id) values(p,'QA',u) returning id into a;
   insert into public.habitaciones(property_id,alojamiento_id,nombre,tipo,capacidad,precio,user_id) values(p,a,'101','Doble',2,case when mode in ('post_invoice','pre_invoice') then 100 else 1000 end,u) returning id into h;
   if mode in ('payment_refunds','fx_gate','fx_verified') then
    insert into public.reservas(property_id,alojamiento_id,habitacion_id,nombre_huesped,fecha_entrada,fecha_salida,estado,user_id,tarifa_noche,noches,precio_total,subtotal,moneda,habitaciones_ids,habitaciones_detalle) values(p,a,h,'QA huésped',d+5,d+6,'confirmada',u,1000,1,1000,1000,'ARS',array[h],jsonb_build_array(jsonb_build_object('habitacion_id',h,'fecha_entrada',d+5,'fecha_salida',d+6,'tarifa_noche',1000))) returning id into rid;
    insert into public.pagos(property_id,user_id,reserva_id,monto,metodo,moneda,estado,source,created_at,payment_currency,payment_amount,fx_rate,created_by) values(p,u,rid,1000,'Transferencia','ARS','confirmado','manual',(d+time '12:00') at time zone 'America/Argentina/Buenos_Aires',case when mode in ('fx_gate','fx_verified') then 'USD' else 'ARS' end,case when mode in ('fx_gate','fx_verified') then 1 else 1000 end,case when mode in ('fx_gate','fx_verified') then 1000 else 1 end,u) returning id into pay;
    if mode='fx_verified' then insert into public.hotel_chart_accounts(property_id,code,name,kind,system_key) values(p,'1106','Compensación multimoneda','asset','fx_clearing');end if;
    v:=private.hl_night_audit_close_journal(p,d);
    if mode='fx_verified' then
     if v->>'journal_closed' is distinct from 'true' then raise exception 'FX closure: %',v;end if;
     select coalesce(sum((x->>'debit')::numeric) filter(where x->>'account_code'='1103' and x->>'currency'='USD'),0),coalesce(sum((x->>'debit')::numeric) filter(where x->>'account_code'='1103' and x->>'currency'='ARS'),0),coalesce(sum((x->>'credit')::numeric) filter(where x->>'account_code'='2103' and x->>'currency'='ARS'),0) into revenue,unbilled,deferred from private.hl_night_audit_ledger_days j cross join lateral jsonb_array_elements(j.source_lines)x where j.property_id=p;
     if revenue is distinct from 1::numeric or unbilled is distinct from 0::numeric or deferred is distinct from 1000::numeric then raise exception 'FX cash actual currency mismatch';end if;
     begin update public.pagos set refunded_amount=250 where id=pay;set constraints all immediate;raise exception 'unverified FX refund accepted';exception when invalid_parameter_value then null;end;
     if (select refunded_amount from public.pagos where id=pay)<>0 then raise exception 'FX refund changed without evidence';end if;
     v:=private.hl_night_audit_record_fx_refund(p,pay,'72000000-0000-0000-0000-000000000001',250,.25,'USD',1000,'bank','QA FX bank refund');
     if v->>'recorded' is distinct from 'true' then raise exception 'FX refund not recorded';end if;
     set constraints all immediate;
     if (select sum((x->>'credit')::numeric) from private.hl_night_audit_ledger_corrections c cross join lateral jsonb_array_elements(c.lines)x where c.property_id=p and x->>'currency'='USD' and x->>'account_code'='1103') is distinct from .25::numeric then raise exception 'FX actual payout mismatch';end if;
     insert into public.hotel_cash_sessions(property_id,opened_by,opening_amount,opening_amount_usd) values(p,u,0,10);
     v:=private.hl_night_audit_record_fx_refund(p,pay,'72000000-0000-0000-0000-000000000002',150,.15,'USD',1000,'cash','QA FX cash refund');
     if v->>'recorded' is distinct from 'true' then raise exception 'FX cash refund not recorded';end if;
     set constraints all immediate;
     if private.hl_night_audit_record_fx_refund(p,pay,'72000000-0000-0000-0000-000000000002',150,.15,'USD',1000,'cash','QA FX cash refund')->>'already_recorded' is distinct from 'true' then raise exception 'FX duplicate refund';end if;
     if (select refunded_amount from public.pagos where id=pay) is distinct from 400::numeric or (select count(*) from private.hl_night_audit_fx_refunds where property_id=p)<>2 or (select count(*) from private.hl_night_audit_ledger_corrections where property_id=p)<>2 then raise exception 'FX refund count mismatch';end if;
     if (select sum((x->>'credit')::numeric) from private.hl_night_audit_ledger_corrections c cross join lateral jsonb_array_elements(c.lines)x where c.property_id=p and x->>'currency'='USD' and x->>'account_code'='1102') is distinct from .15::numeric then raise exception 'FX cash payout mismatch';end if;
     if (select count(*) from public.hotel_cash_movements where property_id=p and reference like 'fx-refund:%')<>1 then raise exception 'FX cash duplicate';end if;
     if exists(select 1 from jsonb_array_elements(private.hl_night_audit_source_lines(p,d+1))x where x->>'source_type'='cash_movement') then raise exception 'FX duplicated current cash posting';end if;
     r:=jsonb_build_object('usd_bank',revenue,'ars_bank',unbilled,'ars_advance',deferred,'unverified_fx_refund_blocked',true,'evidenced_refund_ars',400,'actual_usd_bank_refund',.25,'actual_usd_cash_refund',.15,'duplicate_prevented',true);
    elsif mode='fx_gate' then
     if v->>'status' is distinct from 'source_incomplete' or (v->'blockers'->>'fx_settlement_unverified')::int is distinct from 1 or exists(select 1 from private.hl_night_audit_ledger_days where property_id=p) then raise exception 'FX gate: %',v;end if;
     r:=jsonb_build_object('unverified_fx_blocked',true,'no_frozen_day',true);
    else
     if v->>'journal_closed' is distinct from 'true' then raise exception 'payment close: %',v;end if;
     update public.pagos set refunded_amount=250 where id=pay;set constraints all immediate;
     if (select sum((x->>'debit')::numeric) from private.hl_night_audit_ledger_corrections c cross join lateral jsonb_array_elements(c.lines)x where c.property_id=p) is distinct from 250::numeric then raise exception 'first refund';end if;
     update public.pagos set refunded_amount=400 where id=pay;
     update public.pagos set refunded_amount=400 where id=pay;
     if (select sum((x->>'debit')::numeric) from private.hl_night_audit_ledger_corrections c cross join lateral jsonb_array_elements(c.lines)x where c.property_id=p) is distinct from 400::numeric or (select count(*) from private.hl_night_audit_ledger_corrections where property_id=p)<>2 then raise exception 'cumulative refunds';end if;
     if (private.hl_night_audit_closed_report(p,d,d)->'totals'->0->>'debit')::numeric is distinct from 1000::numeric then raise exception 'historic payment';end if;
     r:=jsonb_build_object('original',1000,'refunds',400,'batches',2);
    end if;
   else
    insert into public.hotel_chart_accounts(property_id,code,name,kind,system_key) values(p,'1105','Servicios devengados no facturados','asset','unbilled_receivable'),(p,'2104','Ingresos diferidos','liability','deferred_revenue');
    insert into public.reservas(property_id,alojamiento_id,habitacion_id,nombre_huesped,fecha_entrada,fecha_salida,estado,user_id,tarifa_noche,noches,precio_total,subtotal,moneda,iva_porcentaje,iva_importe,habitaciones_ids,habitaciones_detalle)
    values(p,a,h,'QA huésped',d+case when mode='pre_invoice' then 1 else 0 end,d+case when mode='pre_invoice' then 3 else 2 end,case when mode='pre_invoice' then 'confirmada' else 'finalizada' end,u,100,2,200,200,'ARS',0,0,array[h],jsonb_build_array(jsonb_build_object('habitacion_id',h,'fecha_entrada',d+case when mode='pre_invoice' then 1 else 0 end,'fecha_salida',d+case when mode='pre_invoice' then 3 else 2 end,'tarifa_noche',100,'tarifa_manual',true,'tarifa_fuente','manual','checked_in',mode='post_invoice'))) returning id into rid;
    select i.id,i.folio_id into strict item,folio from public.hotel_folio_items i where i.reservation_id=rid and i.status='active' and i.source_type='lodging';
    if mode='post_invoice' then
     v:=private.hl_night_audit_close_journal(p,d);if v->>'journal_closed' is distinct from 'true' then raise exception 'first night: %',v;end if;
     v:=private.hl_night_audit_close_journal(p,d+1);if v->>'journal_closed' is distinct from 'true' then raise exception 'second night: %',v;end if;
    end if;
    insert into public.hotel_finance_documents(property_id,reservation_id,folio_id,folio_item_ids,document_type,status,currency,subtotal,tax,total,balance,issued_at,created_by,number) values(p,rid,folio,array[item],'invoice','issued','ARS',200,0,200,200,(d+case when mode='pre_invoice' then 0 else 2 end+time '12:00') at time zone 'America/Argentina/Buenos_Aires',u,'QA-001') returning id into doc;
    if mode='pre_invoice' then
     v:=private.hl_night_audit_close_journal(p,d);if v->>'journal_closed' is distinct from 'true' then raise exception 'early invoice: %',v;end if;
     select sum((x->>'credit')::numeric-(x->>'debit')::numeric) filter(where x->>'account_code'='4101'),sum((x->>'credit')::numeric-(x->>'debit')::numeric) filter(where x->>'account_code'='2104') into revenue,deferred from private.hl_night_audit_ledger_days j cross join lateral jsonb_array_elements(j.source_lines)x where j.property_id=p;
     if revenue is distinct from 0::numeric or deferred is distinct from 200::numeric then raise exception 'preinvoice deferral';end if;
     update public.reservas set estado='alojado',habitaciones_detalle=jsonb_set(habitaciones_detalle,'{0,checked_in}','true'::jsonb,true) where id=rid;
     set constraints all immediate;
     v:=private.hl_night_audit_close_journal(p,d+1);if v->>'journal_closed' is distinct from 'true' then raise exception 'first earned night: %',v;end if;
    else
     set constraints all immediate;
    end if;
    v:=private.hl_night_audit_close_journal(p,d+2);if v->>'journal_closed' is distinct from 'true' then raise exception 'third close: %',v;end if;
    select sum((x->>'credit')::numeric-(x->>'debit')::numeric) filter(where x->>'account_code'='4101'),coalesce(sum((x->>'debit')::numeric-(x->>'credit')::numeric) filter(where x->>'account_code'='1105'),0),coalesce(sum((x->>'credit')::numeric-(x->>'debit')::numeric) filter(where x->>'account_code'='2104'),0) into revenue,unbilled,deferred from private.hl_night_audit_ledger_days j cross join lateral jsonb_array_elements(j.source_lines)x where j.property_id=p;
    if revenue is distinct from 200::numeric or unbilled is distinct from 0::numeric or deferred is distinct from 0::numeric then raise exception 'revenue mismatch % % %',revenue,unbilled,deferred;end if;
    update public.hotel_finance_documents set status='paid' where id=doc;
    if exists(select 1 from private.hl_night_audit_ledger_corrections where property_id=p) then raise exception 'unexpected invoice correction';end if;
    r:=jsonb_build_object('closed_days',3,'revenue',revenue,'unbilled',unbilled,'deferred',deferred,'paid_status_preserved',true);
    if mode='post_invoice' then
     insert into public.hotel_finance_documents(property_id,reservation_id,folio_id,related_document_id,document_type,status,currency,subtotal,tax,total,balance,issued_at,created_by,number,adjustment_reason) values(p,rid,folio,doc,'credit_note','issued','ARS',50,0,50,0,now(),u,'QA-NC-001','QA ajuste posterior') returning id into item;
     insert into public.hotel_finance_documents(property_id,reservation_id,folio_id,related_document_id,document_type,status,currency,subtotal,tax,total,balance,issued_at,created_by,number,adjustment_reason) values(p,rid,folio,item,'debit_note','issued','ARS',25,0,25,25,now(),u,'QA-ND-001','QA reversión parcial');
     set constraints all immediate;
     select coalesce(sum((x->>'credit')::numeric-(x->>'debit')::numeric) filter(where x->>'account_code'='4101'),0) into revenue from jsonb_array_elements(private.hl_night_audit_source_lines(p,d+3))x;
     if revenue is distinct from -25::numeric then raise exception 'credit/debit note net mismatch %',revenue;end if;
     if exists(select 1 from private.hl_night_audit_ledger_corrections where property_id=p) then raise exception 'note rewrote prior revenue';end if;
     r:=r||jsonb_build_object('credit_note',50,'debit_note',25,'net_adjustment',revenue,'prior_revenue_unchanged',true);
    end if;
   end if;
  end if;
  results:=results||jsonb_build_object(mode,r||jsonb_build_object('rolled_back',true));
  raise exception using errcode='ZX001',message='rollback successful QA';
 exception when sqlstate 'ZX001' then null;end;
 end loop;
 perform set_config('hl.qa_result',results::text,true);
end $qa$;


-- Actual deposit refund: the original bank receipt and later cash payout must not be conflated.
do $depositqa$
declare p uuid:='70000000-0000-0000-0000-000000000001';u uuid:='71000000-0000-0000-0000-000000000001';d date;v jsonb;result jsonb;a bigint;h bigint;rid bigint;dep uuid;sess uuid;cash_dep uuid; cash_debit numeric;cash_credit numeric;adv_debit numeric;
begin
 if to_regclass('public.hl_billing_test_attempts') is null or exists(select 1 from public.properties) or exists(select 1 from auth.users) then raise exception 'QA requires verified empty staging';end if;
 begin
 insert into auth.users(id,email,aud,role) values(u,'audit-qa-one@example.invalid','authenticated','authenticated');
 insert into public.hotel_module_catalog(module_code,label,category,base_required,active) values('core_pms','PMS QA','base',true,true),('finance','Finance QA','base',true,true),('housekeeping','Housekeeping QA','base',true,true);
 insert into public.properties(id,name,owner_id) values(p,'QA contable 1',u);
 insert into public.property_members(property_id,user_id,role) values(p,u,'owner') on conflict do nothing;
 perform set_config('request.jwt.claim.sub',u::text,true);
 d:=private.hl_night_audit_local_date(p)-1;
 insert into public.alojamientos(property_id,nombre,user_id) values(p,'QA',u) returning id into a;
 insert into public.habitaciones(property_id,alojamiento_id,nombre,tipo,capacidad,precio,user_id) values(p,a,'101','Doble',2,1000,u) returning id into h;
 insert into public.reservas(property_id,alojamiento_id,habitacion_id,nombre_huesped,fecha_entrada,fecha_salida,estado,user_id,tarifa_noche,noches,precio_total,subtotal,moneda,habitaciones_ids,habitaciones_detalle) values(p,a,h,'QA huésped',d+5,d+6,'confirmada',u,1000,1,1000,1000,'ARS',array[h],jsonb_build_array(jsonb_build_object('habitacion_id',h,'fecha_entrada',d+5,'fecha_salida',d+6,'tarifa_noche',1000))) returning id into rid;
 insert into private.hl_night_audit_journal_start(property_id,first_date,authorized_by) values(p,d,u);
 insert into public.hotel_deposits(property_id,reserva_id,amount,currency,method,held_at,created_by) values(p,rid,300,'ARS','Transferencia',(d+time '12:00') at time zone 'America/Argentina/Buenos_Aires',u) returning id into dep;
 v:=private.hl_night_audit_close_journal(p,d);
 if v->>'journal_closed' is distinct from 'true' then raise exception 'deposit close: %',v;end if;
 begin perform public.hl_refund_deposit(dep,'sin evidencia');raise exception 'unsupported legacy refund accepted';exception when invalid_parameter_value then null;end;
 insert into public.hotel_cash_sessions(property_id,opened_by,opening_amount,opening_amount_usd) values(p,u,1000,0) returning id into sess;
 v:=private.hl_night_audit_record_deposit_refund(p,dep,'cash','QA devolución confirmada','ARS',300);
 if v->>'recorded' is distinct from 'true' then raise exception 'refund failed: %',v;end if;
 if private.hl_night_audit_record_deposit_refund(p,dep,'cash','QA devolución confirmada','ARS',300)->>'already_recorded' is distinct from 'true' then raise exception 'refund idempotency';end if;
 insert into public.hotel_deposits(property_id,reserva_id,amount,currency,method,created_by) values(p,rid,200,'ARS','Efectivo',u) returning id into cash_dep;
 set constraints all immediate;
 select coalesce(sum((x->>'debit')::numeric) filter(where x->>'account_code'='1102'),0),coalesce(sum((x->>'credit')::numeric) filter(where x->>'account_code'='1102'),0),coalesce(sum((x->>'debit')::numeric) filter(where x->>'account_code'='2103'),0) into cash_debit,cash_credit,adv_debit from jsonb_array_elements(private.hl_night_audit_source_lines(p,d+1))x;
 if cash_debit is distinct from 200::numeric or cash_credit is distinct from 300::numeric or adv_debit is distinct from 300::numeric then raise exception 'deposit journal amount % % %',cash_debit,cash_credit,adv_debit;end if;
 if (select count(*) from public.hotel_cash_movements where property_id=p and session_id=sess and reference in ('deposit-refund:'||dep::text,'deposit-hold:'||cash_dep::text))<>2 then raise exception 'cash movement duplicates or missing';end if;
 if (private.hl_night_audit_closed_report(p,d,d)->'totals'->0->>'debit')::numeric is distinct from 300::numeric then raise exception 'original deposit changed';end if;
 if exists(select 1 from private.hl_night_audit_ledger_corrections where property_id=p) then raise exception 'original deposit receipt unexpectedly changed';end if;
 result:=jsonb_build_object('receipt_preserved',300,'cash_deposit',cash_debit,'cash_refund',cash_credit,'advance_reversed',adv_debit,'cash_rows',2,'idempotent',true,'legacy_refund_blocked',true,'rolled_back',true);
 raise exception using errcode='ZX001',message='rollback successful QA';
 exception when sqlstate 'ZX001' then null;end;
 perform set_config('hl.qa_result',(current_setting('hl.qa_result',true)::jsonb||jsonb_build_object('deposit_refund',result))::text,true);
end $depositqa$;
select current_setting('hl.qa_result',true)::jsonb as qa_result;
