-- Candidate only. Pure accounting difference, no writes and no production deployment.
-- Inputs are lines for ONE property and ONE original accounting day, from server-controlled sources.
-- p_accounted = immutable original snapshot PLUS already-posted corrections for that original day.
-- p_current = current validated canonical ledger for that original day.
-- Negative differences are represented as opposite debit/credit, never as negative money.
create or replace function private.hl_night_audit_ledger_delta(p_accounted jsonb,p_current jsonb)
returns jsonb language plpgsql immutable set search_path='' as $fn$
declare v_result jsonb; v_input jsonb;
begin
 foreach v_input in array array[p_accounted,p_current] loop
  if v_input is null or jsonb_typeof(v_input)<>'array' then
   raise exception using errcode='22023',message='El diario debe ser un conjunto de líneas.';
  end if;
  if exists(select 1 from jsonb_array_elements(v_input) x
   where jsonb_typeof(x)<>'object' or nullif(x->>'entry_key','') is null
    or nullif(x->>'source_type','') is null or nullif(x->>'source_id','') is null
    or nullif(x->>'account_code','') is null or coalesce(x->>'currency','') !~ '^[A-Z]{3}$'
    or jsonb_typeof(x->'debit') is distinct from 'number' or jsonb_typeof(x->'credit') is distinct from 'number'
    or (x->>'debit')::numeric<0 or (x->>'credit')::numeric<0
    or (x->>'debit')::numeric<>round((x->>'debit')::numeric,2) or (x->>'credit')::numeric<>round((x->>'credit')::numeric,2)) then
   raise exception using errcode='22023',message='Líneas contables inválidas o sin moneda.';
  end if;
  if exists(select 1 from jsonb_to_recordset(v_input) as l(entry_key text,source_type text,source_id text,account_code text,currency text,debit numeric,credit numeric)
    group by entry_key,source_type,source_id,currency having sum(debit-credit)<>0) then
   raise exception using errcode='22023',message='El diario no está balanceado por movimiento y moneda.';
  end if;
 end loop;
 with a as (
  select entry_key,source_type,source_id,account_code,currency,sum(debit-credit) net
  from jsonb_to_recordset(p_accounted) as l(entry_key text,source_type text,source_id text,account_code text,currency text,debit numeric,credit numeric)
  group by 1,2,3,4,5
 ), c as (
  select entry_key,source_type,source_id,account_code,currency,sum(debit-credit) net
  from jsonb_to_recordset(p_current) as l(entry_key text,source_type text,source_id text,account_code text,currency text,debit numeric,credit numeric)
  group by 1,2,3,4,5
 ), delta as (
  select coalesce(c.entry_key,a.entry_key) entry_key,coalesce(c.source_type,a.source_type) source_type,coalesce(c.source_id,a.source_id) source_id,
    coalesce(c.account_code,a.account_code) account_code,coalesce(c.currency,a.currency) currency,
    coalesce(c.net,0)-coalesce(a.net,0) net
  from a full join c using(entry_key,source_type,source_id,account_code,currency)
 )
 select coalesce(jsonb_agg(jsonb_build_object('entry_key',entry_key,'source_type',source_type,'source_id',source_id,'account_code',account_code,'currency',currency,
  'debit',greatest(net,0),'credit',greatest(-net,0)) order by entry_key,source_type,source_id,account_code,currency),'[]'::jsonb)
 into v_result from delta where net<>0;
 return v_result;
end $fn$;
revoke all on function private.hl_night_audit_ledger_delta(jsonb,jsonb) from public,anon,authenticated;
