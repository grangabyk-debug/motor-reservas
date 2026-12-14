-- Candidate: authoritative closed-day report, no fallback to dynamic ledger.
-- No public grants until the complete financial close is released.
create function private.hl_night_audit_closed_report(p_property_id uuid,p_start date,p_end date)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare v_days jsonb;v_totals jsonb;v_missing jsonb;
begin
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']::text[]),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then raise exception using errcode='42501',message='No tenés permisos para consultar el diario cerrado.';end if;
 if p_start is null or p_end is null or p_end<p_start or p_end-p_start>366 then raise exception using errcode='22023',message='Rango contable inválido.';end if;
 select coalesce(jsonb_agg(d::date order by d),'[]'::jsonb) into v_missing from generate_series(p_start::timestamp,p_end::timestamp,interval '1 day') d where not exists(select 1 from private.hl_night_audit_journal_closures c where c.property_id=p_property_id and c.ledger_date=d::date);
 if v_missing<>'[]'::jsonb then return jsonb_build_object('status','incomplete','missing_dates',v_missing,'totals',null,'days',null,'financial_day_closed',false);end if;
 select coalesce(jsonb_agg(jsonb_build_object('date',c.ledger_date,'closed_at',c.closed_at,'totals',c.totals,'journal',private.hl_night_audit_day_journal(p_property_id,c.ledger_date)) order by c.ledger_date),'[]'::jsonb)
 into v_days from private.hl_night_audit_journal_closures c where c.property_id=p_property_id and c.ledger_date between p_start and p_end;
 select coalesce(jsonb_agg(to_jsonb(t) order by currency),'[]'::jsonb) into v_totals from(
 select l.currency,sum(l.debit) debit,sum(l.credit) credit,sum(l.lines) lines
 from private.hl_night_audit_journal_closures c cross join lateral jsonb_to_recordset(c.totals) l(currency text,debit numeric,credit numeric,lines bigint)
 where c.property_id=p_property_id and c.ledger_date between p_start and p_end group by l.currency)t;
 return jsonb_build_object('status','journal_closed','start_date',p_start,'end_date',p_end,'days',v_days,'totals',v_totals,'financial_day_closed',false);
end $fn$;
revoke all on function private.hl_night_audit_closed_report(uuid,date,date) from public,anon,authenticated,service_role;
