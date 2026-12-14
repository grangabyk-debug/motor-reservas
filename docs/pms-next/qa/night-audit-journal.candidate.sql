-- Candidate only: server-controlled read model and financial source capture.
-- The existing ledger is a dynamic source, not the final immutable financial ledger.
-- Caller must hold the property lock before reading/writing any relevant source data.
create or replace function private.hl_night_audit_source_lines(p_property_id uuid,p_date date)
returns jsonb language sql stable set search_path='' as $fn$
 select coalesce(jsonb_agg(jsonb_build_object(
 'entry_key',l.entry_key,'source_type',l.source_type,'source_id',l.source_id,
 'account_code',l.account_code,'account_name',l.account_name,'currency',l.currency,
 'debit',l.debit,'credit',l.credit,'reservation_id',l.reservation_id,
 'reference',l.reference,'description',l.description)
 order by l.entry_key,l.source_type,l.source_id,l.account_code,l.currency,l.debit,l.credit),'[]'::jsonb)
 from public.hotel_accounting_ledger l
 where l.property_id=p_property_id and l.entry_date=p_date
$fn$;
revoke all on function private.hl_night_audit_source_lines(uuid,date) from public,anon,authenticated;

-- Source lines for the requested date plus posted corrections from OTHER dates.
-- Closed day uses its captured source lines; live source must never replace those.
-- Corrections are kept separately in the output, with their actual posting date.
create or replace function private.hl_night_audit_day_journal(p_property_id uuid,p_date date)
returns jsonb language plpgsql stable set search_path='' as $fn$
declare v_source jsonb; v_frozen boolean; v_corrections jsonb;
begin
 select source_lines into v_source from private.hl_night_audit_ledger_days
 where property_id=p_property_id and ledger_date=p_date;
 v_frozen:=found;
 if not v_frozen then v_source:=private.hl_night_audit_source_lines(p_property_id,p_date);end if;
 select coalesce(jsonb_agg(jsonb_build_object('original_date',c.original_date,'posting_date',c.posting_date,
 'sequence_no',c.sequence_no,'lines',c.lines) order by c.original_date,c.sequence_no),'[]'::jsonb)
 into v_corrections from private.hl_night_audit_ledger_corrections c
 where c.property_id=p_property_id and c.posting_date=p_date;
 return jsonb_build_object('date',p_date,'source_frozen',v_frozen,'source_lines',v_source,'corrections',v_corrections,
 'source_model','legacy_accounting_ledger','full_financial_close_verified',false);
end $fn$;
revoke all on function private.hl_night_audit_day_journal(uuid,date) from public,anon,authenticated;
