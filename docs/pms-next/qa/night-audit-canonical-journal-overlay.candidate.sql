-- Candidate: switch only the private source to canonical posting rows; no change to legacy public ledger.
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
 from private.hl_night_audit_canonical_source l
 where l.property_id=p_property_id and l.entry_date=p_date
$fn$;
revoke all on function private.hl_night_audit_source_lines(uuid,date) from public,anon,authenticated,service_role;
