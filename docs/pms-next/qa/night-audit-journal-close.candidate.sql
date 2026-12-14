-- Candidate: prospective, sequential close of the verified document/payment journal.
-- Not a complete hotel accrual close. Do not publish until lodging, refunds and all financial consumers are integrated.
-- No public RPC or cron grants. The setup and close use the same lock as all financial source writers.
create table private.hl_night_audit_journal_start(
 property_id uuid primary key references public.properties(id),
 first_date date not null,
 authorized_by uuid not null,
 configured_at timestamptz not null default clock_timestamp()
);
alter table private.hl_night_audit_journal_start enable row level security;
revoke all on private.hl_night_audit_journal_start from public,anon,authenticated,service_role;
create trigger hl_audit_journal_start_immutable before update or delete on private.hl_night_audit_journal_start for each row execute function private.hl_night_audit_immutable_rows();

create table private.hl_night_audit_journal_closures(
 property_id uuid not null,
 ledger_date date not null,
 closed_by uuid not null,
 closed_at timestamptz not null default clock_timestamp(),
 totals jsonb not null,
 primary key(property_id,ledger_date),
 foreign key(property_id,ledger_date) references private.hl_night_audit_ledger_days(property_id,ledger_date)
);
alter table private.hl_night_audit_journal_closures enable row level security;
revoke all on private.hl_night_audit_journal_closures from public,anon,authenticated,service_role;
create trigger hl_audit_journal_closure_immutable before update or delete on private.hl_night_audit_journal_closures for each row execute function private.hl_night_audit_immutable_rows();
create trigger hl_audit_journal_closure_no_truncate before truncate on private.hl_night_audit_journal_closures for each statement execute function private.hl_night_audit_immutable_rows();

-- Deliberately fail closed when the canonical document/payment journal cannot represent a source.
-- This is a conservative eligibility check, NOT proof of complete coverage.
create function private.hl_night_audit_journal_blockers(p_property_id uuid,p_date date) returns jsonb
language sql stable set search_path='' as $fn$
 select jsonb_build_object(
 'active_folio_items_without_daily_posting',(
  select count(*) from public.hotel_folio_items f where f.property_id=p_property_id and f.status='active'
  and (f.service_date is null or f.service_date<=p_date)
 ),
 'deposit_refund_or_release_requires_evidence',(
  select count(*) from public.hotel_deposits d where d.property_id=p_property_id and d.status in ('refunded','released')
 ),
 'deposit_missing_receipt',(
  select count(*) from public.hotel_deposits d where d.property_id=p_property_id and d.status in ('held','applied')
  and (d.held_at is null or not exists(select 1 from private.hl_night_audit_canonical_source l where l.property_id=d.property_id and l.entry_key='deposit-hold:'||d.id::text))
 ),
 'confirmed_payment_missing_journal',(
  select count(*) from public.pagos p where p.property_id=p_property_id and lower(trim(coalesce(p.estado,''))) in ('confirmado','approved') and p.monto>coalesce(p.refunded_amount,0)
  and (p.created_at at time zone coalesce((select nullif(ps.settings->'preferences'->>'timezone','') from public.property_settings ps where ps.property_id=p_property_id),'America/Argentina/Buenos_Aires'))::date<=p_date
  and not exists(select 1 from private.hl_night_audit_canonical_source l where l.property_id=p.property_id and l.entry_key='pay:'||p.id::text)
 ))
$fn$;

create function private.hl_night_audit_close_journal(p_property_id uuid,p_date date) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare v_today date;v_first date;v_next date;v_actor uuid:=auth.uid();v_existing private.hl_night_audit_journal_closures%rowtype;v_blockers jsonb;v_review jsonb;v_journal jsonb;v_lines jsonb;v_totals jsonb;
begin
 if p_property_id is null or v_actor is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']::text[]),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then
  raise exception using errcode='42501',message='No tenés permisos para cerrar el diario.';
 end if;
 if current_setting('transaction_isolation')<>'read committed' then raise exception using errcode='25001',message='El cierre requiere read committed.';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_night_audit_ledger:'||p_property_id::text,0));
 v_today:=private.hl_night_audit_local_date(p_property_id);
 if p_date is null or p_date>=v_today then raise exception using errcode='22023',message='Sólo se puede cerrar un día anterior.';end if;
 select * into v_existing from private.hl_night_audit_journal_closures where property_id=p_property_id and ledger_date=p_date;
 if found then return jsonb_build_object('journal_closed',true,'already_closed',true,'date',p_date,'totals',v_existing.totals,'financial_day_closed',false);end if;
 select first_date into v_first from private.hl_night_audit_journal_start where property_id=p_property_id;
 if not found then raise exception using errcode='55000',message='Falta configurar la fecha inicial del diario.';end if;
 select coalesce(max(ledger_date)+1,v_first) into v_next from private.hl_night_audit_journal_closures where property_id=p_property_id;
 if p_date<>v_next then raise exception using errcode='22023',message='Se debe cerrar la siguiente fecha pendiente, sin saltar días.';end if;
 if public.hl_accounting_period_closed(p_property_id,p_date) or public.hl_accounting_period_closed(p_property_id,v_today) then raise exception using errcode='55000',message='El período contable no está abierto.';end if;
 v_review:=private.hl_night_audit_review_core(p_property_id,p_date);
 if coalesce((v_review->>'open_cash_sessions')::int,-1)<>0 or coalesce((v_review->>'unassigned_reservations')::int,-1)<>0 or v_review->'issue_counts' is distinct from '{}'::jsonb then
 return jsonb_build_object('journal_closed',false,'financial_day_closed',false,'status','operational_pending','review',v_review);
 end if;
 v_blockers:=private.hl_night_audit_journal_blockers(p_property_id,p_date);
 if exists(select 1 from jsonb_each_text(v_blockers) b where b.value::bigint<>0) then return jsonb_build_object('journal_closed',false,'financial_day_closed',false,'status','source_incomplete','blockers',v_blockers);end if;
 -- Reject an unexplained capture, rather than silently adopting a snapshot without a close receipt.
 if exists(select 1 from private.hl_night_audit_ledger_days where property_id=p_property_id and ledger_date=p_date) then raise exception using errcode='55000',message='Existe una captura previa no vinculada al cierre.';end if;
 perform private.hl_night_audit_reconcile_ledger(p_property_id,v_today,p_date);
 v_journal:=private.hl_night_audit_day_journal(p_property_id,p_date);
 v_lines:=v_journal->'source_lines'||coalesce((select jsonb_agg(x) from jsonb_array_elements(v_journal->'corrections') c cross join lateral jsonb_array_elements(c->'lines') x),'[]'::jsonb);
 perform private.hl_night_audit_ledger_delta(v_lines,v_lines);
 select coalesce(jsonb_agg(to_jsonb(t) order by currency),'[]'::jsonb) into v_totals from(select currency,sum(debit) debit,sum(credit) credit,count(*) lines from jsonb_to_recordset(v_lines) as l(currency text,debit numeric,credit numeric) group by currency)t;
 insert into private.hl_night_audit_journal_closures(property_id,ledger_date,closed_by,totals) values(p_property_id,p_date,v_actor,v_totals);
 return jsonb_build_object('journal_closed',true,'already_closed',false,'date',p_date,'next_date',p_date+1,'totals',v_totals,'financial_day_closed',false);
end $fn$;
revoke all on function private.hl_night_audit_journal_blockers(uuid,date),private.hl_night_audit_close_journal(uuid,date) from public,anon,authenticated,service_role;
