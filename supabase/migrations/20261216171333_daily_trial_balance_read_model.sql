-- Daily trial balance, read-only. Existing protected daily reports are not rewritten.
create function private.hl_daily_trial_balance(p_property_id uuid,p_date date)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
 v_first date;v_today date;v_status text;v_opening_known boolean:=false;
 v_prior jsonb:='[]'::jsonb;v_current jsonb:='[]'::jsonb;v_rows jsonb;v_journal jsonb;v_report jsonb;v_basis text;
begin
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then
 raise exception using errcode='42501',message='No tenés permiso para consultar el balance.';end if;
 v_today:=private.hl_night_audit_local_date(p_property_id);
 if p_date is null or p_date>v_today then raise exception using errcode='22023',message='Fecha inválida.';end if;
 select first_date into v_first from private.hl_night_audit_journal_start where property_id=p_property_id;
 if v_first is not null and p_date>=v_first then
   v_basis:='journal_local';
   v_journal:=private.hl_night_audit_day_journal(p_property_id,p_date);
   v_status:=case when exists(select 1 from private.hl_night_audit_journal_closures where property_id=p_property_id and ledger_date=p_date) and v_journal->>'source_frozen'='true' then 'closed' else 'provisional' end;
   v_current:=coalesce(v_journal->'source_lines','[]')||coalesce((select jsonb_agg(x) from jsonb_array_elements(v_journal->'corrections') c cross join lateral jsonb_array_elements(c->'lines') x),'[]');
   -- The opening balance is known only after every prior date since the verified zero opening was closed.
   v_opening_known:=(select count(*) from private.hl_night_audit_journal_closures c join private.hl_night_audit_ledger_days d on d.property_id=c.property_id and d.ledger_date=c.ledger_date where c.property_id=p_property_id and c.ledger_date>=v_first and c.ledger_date<p_date)=p_date-v_first;
   if v_opening_known then
     select coalesce(jsonb_agg(to_jsonb(t)),'[]') into v_prior from (
       select account_code,currency,sum(debit) debit,sum(credit) credit
       from (
         select x.* from private.hl_night_audit_ledger_days d cross join lateral jsonb_to_recordset(d.source_lines) x(account_code text,currency text,debit numeric,credit numeric)
         where d.property_id=p_property_id and d.ledger_date>=v_first and d.ledger_date<p_date
         union all
         select x.* from private.hl_night_audit_ledger_corrections c cross join lateral jsonb_to_recordset(c.lines) x(account_code text,currency text,debit numeric,credit numeric)
         where c.property_id=p_property_id and c.posting_date>=v_first and c.posting_date<p_date
       ) a group by account_code,currency
     ) t;
   end if;
 else
   v_basis:='legacy_utc';
   v_report:=private.hl_daily_finance_report(p_property_id,p_date);
   if v_report is not null then
     v_status:='protected_report';
     v_current:=coalesce(v_report->'original_lines','[]')||coalesce((select jsonb_agg(x) from jsonb_array_elements(v_report->'adjustments') c cross join lateral jsonb_array_elements(c->'lines') x),'[]');
   else
     v_status:='provisional';
     select coalesce(jsonb_agg(to_jsonb(t)),'[]') into v_current from (
       select account_code,account_name,currency,sum(debit) debit,sum(credit) credit from public.hotel_accounting_ledger
       where property_id=p_property_id and entry_date=p_date group by account_code,account_name,currency
     ) t;
   end if;
 end if;
 with prior as (select account_code,currency,sum(debit-credit) opening from jsonb_to_recordset(v_prior) x(account_code text,currency text,debit numeric,credit numeric) group by 1,2),
 current_rows as (select account_code,currency,max(account_name) account_name,sum(debit) debit,sum(credit) credit from jsonb_to_recordset(v_current) x(account_code text,account_name text,currency text,debit numeric,credit numeric) group by 1,2),
 rows as (select coalesce(c.account_code,p.account_code) account_code,coalesce(c.currency,p.currency) currency,coalesce(c.account_name,a.name,'Cuenta sin nombre') account_name,
 case when v_opening_known then coalesce(p.opening,0) end opening,coalesce(c.debit,0) debit,coalesce(c.credit,0) credit,
 case when v_opening_known then coalesce(p.opening,0)+coalesce(c.debit,0)-coalesce(c.credit,0) end closing
 from prior p full join current_rows c on c.account_code=p.account_code and c.currency=p.currency
 left join public.hotel_chart_accounts a on a.property_id=p_property_id and a.code=coalesce(c.account_code,p.account_code))
 select coalesce(jsonb_agg(to_jsonb(rows) order by currency,account_code),'[]') into v_rows from rows;
 return jsonb_build_object('property_id',p_property_id,'date',p_date,'today',v_today,'first_date',v_first,'basis',v_basis,'status',v_status,'opening_known',v_opening_known,'rows',v_rows,'full_financial_close_verified',false);
end $$;
revoke all on function private.hl_daily_trial_balance(uuid,date) from public,anon,authenticated;
grant execute on function private.hl_daily_trial_balance(uuid,date) to authenticated;
create function public.hl_daily_trial_balance(p_property_id uuid,p_date date)
returns jsonb language sql stable security invoker set search_path to '' as $$
 select private.hl_daily_trial_balance(p_property_id,p_date)
$$;
revoke all on function public.hl_daily_trial_balance(uuid,date) from public,anon,authenticated;
grant execute on function public.hl_daily_trial_balance(uuid,date) to authenticated;
