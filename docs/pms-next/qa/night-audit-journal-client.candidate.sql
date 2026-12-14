-- Private candidate API for staging. Does not claim full accounting-day closure.
-- New properties only: opening from zero must be justified by absence of previous sources.
-- Existing properties with history require a separate reconciled opening balance migration.
create function private.hl_night_audit_opening_blockers(p_property_id uuid) returns jsonb
language sql stable set search_path='' as $fn$
 select jsonb_build_object(
 'payments',(select count(*) from public.pagos where property_id=p_property_id),
 'documents',(select count(*) from public.hotel_finance_documents where property_id=p_property_id and status<>'draft'),
 'expenses',(select count(*) from public.hotel_accounting_expenses where property_id=p_property_id),
 'cash_movements',(select count(*) from public.hotel_cash_movements where property_id=p_property_id),
 'cash_sessions',(select count(*) from public.hotel_cash_sessions where property_id=p_property_id),
 'deposits',(select count(*) from public.hotel_deposits where property_id=p_property_id),
 'prior_folio_items',(select count(*) from public.hotel_folio_items where property_id=p_property_id and status='active' and service_date<private.hl_night_audit_local_date(p_property_id)),
 'prior_stays',(select count(*) from public.reservas where property_id=p_property_id and estado in ('alojado','finalizada','confirmada','pendiente') and fecha_entrada<private.hl_night_audit_local_date(p_property_id)),
 'ledger_history',(select count(*) from private.hl_night_audit_ledger_days where property_id=p_property_id))
$fn$;
revoke all on function private.hl_night_audit_opening_blockers(uuid) from public,anon,authenticated,service_role;

create function public.hl_night_audit_journal_state(p_property_id uuid,p_date date) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare v_today date;v_start date;v_next date;v_report jsonb;v_blockers jsonb;v_review jsonb;v_status text;v_can_start boolean;
begin
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then raise exception using errcode='42501',message='No tenés acceso al diario.';end if;
 v_today:=private.hl_night_audit_local_date(p_property_id);
 if p_date is null or p_date>v_today then raise exception using errcode='22023',message='Fecha inválida.';end if;
 select first_date into v_start from private.hl_night_audit_journal_start where property_id=p_property_id;
 v_can_start:=private.user_has_property_role(p_property_id,array['owner']);
 if v_start is null then
  v_blockers:=private.hl_night_audit_opening_blockers(p_property_id);
  return jsonb_build_object('property_id',p_property_id,'date',p_date,'today',v_today,'status','not_configured','can_start',v_can_start and not exists(select 1 from jsonb_each_text(v_blockers)b where b.value::bigint<>0),'opening_blockers',v_blockers,'financial_day_closed',false);
 end if;
 select coalesce(max(ledger_date)+1,v_start) into v_next from private.hl_night_audit_journal_closures where property_id=p_property_id;
 if exists(select 1 from private.hl_night_audit_journal_closures where property_id=p_property_id and ledger_date=p_date) then
  v_report:=private.hl_night_audit_closed_report(p_property_id,p_date,p_date);
  v_status:='journal_closed';
 elsif p_date<v_start then v_status:='before_start';
 elsif p_date<>v_next then v_status:='out_of_sequence';
 elsif p_date>=v_today then v_status:='current_day';
 else
  v_blockers:=private.hl_night_audit_journal_blockers(p_property_id,p_date);
  v_review:=private.hl_night_audit_review_core(p_property_id,p_date);
  if public.hl_accounting_period_closed(p_property_id,p_date) or public.hl_accounting_period_closed(p_property_id,v_today) then v_status:='period_closed';
  elsif coalesce((v_review->>'open_cash_sessions')::int,-1)<>0 or coalesce((v_review->>'unassigned_reservations')::int,-1)<>0 or v_review->'issue_counts' is distinct from '{}'::jsonb then v_status:='operational_pending';
  elsif exists(select 1 from jsonb_each_text(v_blockers)b where b.value::bigint<>0) then v_status:='source_incomplete';
  else
   begin perform private.hl_night_audit_ledger_delta(private.hl_night_audit_source_lines(p_property_id,p_date),private.hl_night_audit_source_lines(p_property_id,p_date));v_status:='ready';
   exception when invalid_parameter_value then v_status:='source_incomplete';v_blockers:=v_blockers||jsonb_build_object('journal_not_balanced',1);end;
  end if;
 end if;
 return jsonb_build_object('property_id',p_property_id,'date',p_date,'today',v_today,'first_date',v_start,'next_date',v_next,'status',v_status,'blockers',v_blockers,'report',v_report,'financial_day_closed',false);
end $fn$;

create function public.hl_night_audit_start_empty_journal(p_property_id uuid,p_confirm_zero boolean) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare v_today date;v_actor uuid:=auth.uid();v_blockers jsonb;v_existing date;r record;
begin
 if v_actor is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner']),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then raise exception using errcode='42501',message='Sólo el titular puede iniciar el diario.';end if;
 if p_confirm_zero is distinct from true then raise exception using errcode='22023',message='Confirmá la apertura sin saldos anteriores.';end if;
 if current_setting('transaction_isolation')<>'read committed' then raise exception using errcode='25001',message='El inicio requiere read committed.';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_night_audit_ledger:'||p_property_id::text,0));
 v_today:=private.hl_night_audit_local_date(p_property_id);
 select first_date into v_existing from private.hl_night_audit_journal_start where property_id=p_property_id;
 if found then return jsonb_build_object('started',true,'already_started',true,'first_date',v_existing);end if;
 v_blockers:=private.hl_night_audit_opening_blockers(p_property_id);
 if exists(select 1 from jsonb_each_text(v_blockers)b where b.value::bigint<>0) then return jsonb_build_object('started',false,'status','opening_reconciliation_required','blockers',v_blockers);end if;
 if public.hl_accounting_period_closed(p_property_id,v_today) then raise exception using errcode='55000',message='El período contable no está abierto.';end if;
 for r in select * from (values('1105','Servicios devengados no facturados','asset','unbilled_receivable'),('2104','Ingresos diferidos','liability','deferred_revenue'),('1106','Compensación multimoneda','asset','fx_clearing'))v(code,name,kind,system_key) loop
  if not exists(select 1 from public.hotel_chart_accounts a where a.property_id=p_property_id and a.system_key=r.system_key) then
   insert into public.hotel_chart_accounts(property_id,code,name,kind,system_key) values(p_property_id,r.code,r.name,r.kind,r.system_key) on conflict(property_id,code) do nothing;
  end if;
  if (select count(*) from public.hotel_chart_accounts a where a.property_id=p_property_id and a.system_key=r.system_key and a.kind=r.kind and a.active)<>1 or (select count(*) from public.hotel_chart_accounts a where a.property_id=p_property_id and a.system_key=r.system_key)<>1 then raise exception using errcode='22023',message='Revisá la cuenta contable de apertura: '||r.name;end if;
 end loop;
 insert into private.hl_night_audit_journal_start(property_id,first_date,authorized_by) values(p_property_id,v_today,v_actor);
 return jsonb_build_object('started',true,'already_started',false,'first_date',v_today);
end $fn$;

create function public.hl_night_audit_confirm_journal(p_property_id uuid,p_date date,p_confirm boolean) returns jsonb
language plpgsql security definer set search_path='' as $fn$
begin
 if p_confirm is distinct from true then raise exception using errcode='22023',message='Confirmá el cierre irreversible del diario.';end if;
 return private.hl_night_audit_close_journal(p_property_id,p_date);
end $fn$;

revoke all on function public.hl_night_audit_journal_state(uuid,date),public.hl_night_audit_start_empty_journal(uuid,boolean),public.hl_night_audit_confirm_journal(uuid,date,boolean) from public,anon,authenticated,service_role;
grant execute on function public.hl_night_audit_journal_state(uuid,date),public.hl_night_audit_start_empty_journal(uuid,boolean),public.hl_night_audit_confirm_journal(uuid,date,boolean) to authenticated;
