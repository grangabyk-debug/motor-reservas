-- Candidate: private capture and reconciliation coordinator. No RPC grants or cron.
-- Uses the current ledger as a source, with the explicit limitations documented in the contract.
-- Source-write locking, canonical status/FX handling and journal date alignment are release gates.
create or replace function private.hl_night_audit_reconcile_ledger(
 p_property_id uuid,p_open_date date,p_capture_date date default null
) returns jsonb language plpgsql set search_path='' as $fn$
declare v_day date; v_result jsonb; v_adjustments jsonb:='[]'::jsonb; v_capture jsonb:=null;
begin
 if p_property_id is null or p_open_date is null or (p_capture_date is not null and p_capture_date>=p_open_date) then
  raise exception using errcode='22023',message='Fecha contable inválida.';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_night_audit_ledger:'||p_property_id::text,0));
 if exists(select 1 from private.hl_night_audit_ledger_days where property_id=p_property_id and ledger_date=p_open_date)
 or public.hl_accounting_period_closed(p_property_id,p_open_date) then
  raise exception using errcode='22023',message='La fecha de ajustes debe pertenecer a un período abierto.';
 end if;
 -- All previously frozen source days: detect late corrections, not only yesterday.
 for v_day in select ledger_date from private.hl_night_audit_ledger_days
 where property_id=p_property_id and ledger_date<p_open_date order by ledger_date
 loop
  v_result:=private.hl_night_audit_record_ledger_state(p_property_id,v_day,p_open_date,private.hl_night_audit_source_lines(p_property_id,v_day));
  if v_result->>'status'='correction_recorded' then
   v_adjustments:=v_adjustments||jsonb_build_array(jsonb_build_object('original_date',v_day,'result',v_result));
  end if;
 end loop;
 if p_capture_date is not null then
  -- Repeated capture must not post adjustments into a historical date.
  if exists(select 1 from private.hl_night_audit_ledger_days where property_id=p_property_id and ledger_date=p_capture_date) then
   v_capture:=jsonb_build_object('status','already_captured');
  else
   v_capture:=private.hl_night_audit_record_ledger_state(p_property_id,p_capture_date,p_capture_date,private.hl_night_audit_source_lines(p_property_id,p_capture_date));
  end if;
 end if;
 return jsonb_build_object('adjustments',v_adjustments,'capture',v_capture,'open_date',p_open_date,'financial_day_closed',false);
end $fn$;
revoke all on function private.hl_night_audit_reconcile_ledger(uuid,date,date) from public,anon,authenticated;
