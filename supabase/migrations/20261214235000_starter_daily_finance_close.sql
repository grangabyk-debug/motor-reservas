-- Starter: immutable operational finance reports of the existing journal, not a new fiscal ledger.
-- UTC entry_date matches the existing accounting view. No source writes or triggers on PMS operations.
create or replace function private.hl_daily_finance_delta(p_accounted jsonb,p_current jsonb)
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
revoke all on function private.hl_daily_finance_delta(jsonb,jsonb) from public,anon,authenticated,service_role;


create table private.hl_daily_finance_closes(
 property_id uuid not null references public.properties(id),
 report_date date not null,
 closed_at timestamptz not null default clock_timestamp(),
 closed_by uuid not null,
 original_lines jsonb not null check(jsonb_typeof(original_lines)='array'),
 primary key(property_id,report_date)
);
create table private.hl_daily_finance_adjustments(
 property_id uuid not null,
 original_date date not null,
 sequence_no bigint not null,
 posting_date date not null check(posting_date>original_date),
 recorded_at timestamptz not null default clock_timestamp(),
 recorded_by uuid not null,
 lines jsonb not null check(jsonb_typeof(lines)='array' and jsonb_array_length(lines)>0),
 primary key(property_id,original_date,sequence_no),
 foreign key(property_id,original_date) references private.hl_daily_finance_closes(property_id,report_date)
);
alter table private.hl_daily_finance_closes enable row level security;
alter table private.hl_daily_finance_adjustments enable row level security;
revoke all on private.hl_daily_finance_closes,private.hl_daily_finance_adjustments from public,anon,authenticated,service_role;
create function private.hl_daily_finance_immutable() returns trigger language plpgsql set search_path='' as $fn$
begin raise exception using errcode='55000',message='Los cierres y sus ajustes no se pueden modificar.';end $fn$;
create trigger hl_daily_finance_close_immutable before update or delete on private.hl_daily_finance_closes for each row execute function private.hl_daily_finance_immutable();
create trigger hl_daily_finance_close_no_truncate before truncate on private.hl_daily_finance_closes for each statement execute function private.hl_daily_finance_immutable();
create trigger hl_daily_finance_adjustment_immutable before update or delete on private.hl_daily_finance_adjustments for each row execute function private.hl_daily_finance_immutable();
create trigger hl_daily_finance_adjustment_no_truncate before truncate on private.hl_daily_finance_adjustments for each statement execute function private.hl_daily_finance_immutable();

create function private.hl_daily_finance_access(p_property uuid) returns boolean language sql stable set search_path='' as $fn$
 select auth.uid() is not null and coalesce(private.hl_operational_property_role(p_property,array['owner','admin','manager','night_audit']),false) and coalesce(private.property_has_module(p_property,'finance'),false) and coalesce(private.hl_night_audit_system_allowed(p_property),false)
$fn$;

-- One stable query of the established finance view. No additional valuation or balance inference.
create function private.hl_daily_finance_source(p_property uuid,p_date date) returns jsonb
language plpgsql stable set search_path='' set timezone='UTC' as $fn$
declare v_lines jsonb;
begin
 if exists(select 1 from public.hotel_accounting_expenses e join public.hotel_chart_accounts a on a.id=e.account_id where e.property_id=p_property and e.occurred_on=p_date and a.property_id<>p_property) then raise exception using errcode='22023',message='Hay un gasto con cuenta de otra propiedad.';end if;
 select coalesce(jsonb_agg(jsonb_build_object('entry_key',l.entry_key,'source_type',l.source_type,'source_id',l.source_id,'account_code',l.account_code,'account_name',l.account_name,'currency',l.currency,'debit',l.debit,'credit',l.credit,'reference',l.reference,'description',l.description,'reservation_id',l.reservation_id) order by l.entry_key,l.source_type,l.source_id,l.account_code,l.currency,l.debit,l.credit),'[]') into v_lines from public.hotel_accounting_ledger l where l.property_id=p_property and l.entry_date=p_date;
 perform private.hl_daily_finance_delta(v_lines,v_lines);
 return v_lines;
end $fn$;

create function private.hl_daily_finance_totals(p_lines jsonb) returns jsonb language sql immutable set search_path='' as $fn$
 select coalesce(jsonb_agg(to_jsonb(t) order by currency),'[]') from(select currency,sum(debit) debit,sum(credit) credit,count(*) lines from jsonb_to_recordset(p_lines) l(currency text,debit numeric,credit numeric) group by currency)t
$fn$;
create function private.hl_daily_finance_report(p_property uuid,p_date date) returns jsonb
language sql stable set search_path='' as $fn$
 select jsonb_build_object('date',c.report_date,'closed_at',c.closed_at,'closed_by',c.closed_by,'original_lines',c.original_lines,
 'adjustments',coalesce((select jsonb_agg(jsonb_build_object('original_date',a.original_date,'sequence_no',a.sequence_no,'posting_date',a.posting_date,'recorded_at',a.recorded_at,'lines',a.lines) order by a.original_date,a.sequence_no) from private.hl_daily_finance_adjustments a where a.property_id=p_property and a.posting_date=p_date),'[]'),
 'totals',private.hl_daily_finance_totals(c.original_lines||coalesce((select jsonb_agg(x) from private.hl_daily_finance_adjustments a cross join lateral jsonb_array_elements(a.lines)x where a.property_id=p_property and a.posting_date=p_date),'[]')))
 from private.hl_daily_finance_closes c where c.property_id=p_property and c.report_date=p_date
$fn$;

-- Explicit reconciliation detects differences in the existing journal; date is detection date,
-- not an invented timestamp for the original refund. Never rewrites prior reports.
create function private.hl_daily_finance_reconcile(p_property uuid,p_today date) returns int
language plpgsql set search_path='' as $fn$
declare r record;v_delta jsonb;v_n int:=0;
begin
 if exists(select 1 from private.hl_daily_finance_closes where property_id=p_property and report_date>=p_today) then raise exception using errcode='55000',message='La fecha de registro de ajustes no está abierta.';end if;
 for r in
 select c.report_date,c.original_lines||coalesce((select jsonb_agg(x) from private.hl_daily_finance_adjustments a cross join lateral jsonb_array_elements(a.lines)x where a.property_id=c.property_id and a.original_date=c.report_date),'[]') accounted,
 private.hl_daily_finance_source(c.property_id,c.report_date) current_lines,
 coalesce((select max(sequence_no) from private.hl_daily_finance_adjustments a where a.property_id=c.property_id and a.original_date=c.report_date),0)+1 next_seq
 from private.hl_daily_finance_closes c where c.property_id=p_property and c.report_date<p_today order by c.report_date
 loop
  v_delta:=private.hl_daily_finance_delta(r.accounted,r.current_lines);
  if v_delta<>'[]' then
   insert into private.hl_daily_finance_adjustments(property_id,original_date,sequence_no,posting_date,recorded_by,lines) values(p_property,r.report_date,r.next_seq,p_today,auth.uid(),v_delta);
   v_n:=v_n+1;
  end if;
 end loop;
 return v_n;
end $fn$;

create function public.hl_daily_finance_state(p_property_id uuid,p_date date) returns jsonb
language plpgsql stable security definer set search_path='' set timezone='UTC' as $fn$
declare v_today date:=least((now() at time zone 'UTC')::date,private.hl_night_audit_local_date(p_property_id));v_latest date;v_next date;v_report jsonb;v_status text;v_open int;v_posting date:=(now() at time zone 'UTC')::date;v_adjustments jsonb;
begin
 if not private.hl_daily_finance_access(p_property_id) then raise exception using errcode='42501',message='No tenés acceso al cierre diario.';end if;
 if p_date is null or p_date>v_posting then raise exception using errcode='22023',message='Fecha inválida.';end if;
 select max(report_date) into v_latest from private.hl_daily_finance_closes where property_id=p_property_id;
 v_next:=coalesce(v_latest+1,v_today-1);
 v_report:=private.hl_daily_finance_report(p_property_id,p_date);
 select count(*) into v_open from public.hotel_cash_sessions where property_id=p_property_id and status='open' and (opened_at at time zone 'UTC')::date<=p_date;
 if v_report is not null then v_status:='closed';
 elsif p_date>=v_today then v_status:='open';
 elsif p_date<>v_next then v_status:='not_due';
 elsif v_open>0 then v_status:='cash_open';
 else v_status:='ready';end if;
 select coalesce(jsonb_agg(jsonb_build_object('original_date',a.original_date,'sequence_no',a.sequence_no,'posting_date',a.posting_date,'recorded_at',a.recorded_at,'lines',a.lines) order by a.original_date,a.sequence_no),'[]') into v_adjustments from private.hl_daily_finance_adjustments a where a.property_id=p_property_id and a.posting_date=p_date;
 return jsonb_build_object('property_id',p_property_id,'date',p_date,'status',v_status,'next_date',v_next,'latest_date',v_latest,'posting_date',v_posting,'report',v_report,'adjustments',v_adjustments,'open_cash_sessions',v_open,'financial_day_closed',false);
end $fn$;

create function public.hl_daily_finance_run(p_property_id uuid,p_date date,p_action text,p_confirm boolean) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $fn$
declare v_today date:=least((now() at time zone 'UTC')::date,private.hl_night_audit_local_date(p_property_id));v_posting date:=(now() at time zone 'UTC')::date;v_next date;v_latest date;v_report jsonb;v_lines jsonb;v_n int;
begin
 if not private.hl_daily_finance_access(p_property_id) then raise exception using errcode='42501',message='No tenés acceso al cierre diario.';end if;
 if p_confirm is distinct from true or p_action is null or p_action not in ('close','adjust') then raise exception using errcode='22023',message='Confirmá la operación.';end if;
 if current_setting('transaction_isolation')<>'read committed' then raise exception using errcode='25001',message='El cierre requiere read committed.';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_daily_finance:'||p_property_id::text,0));
 select max(report_date) into v_latest from private.hl_daily_finance_closes where property_id=p_property_id;
 if p_action='adjust' then
  if v_latest is null then raise exception using errcode='22023',message='Todavía no existe un cierre.';end if;
  v_n:=private.hl_daily_finance_reconcile(p_property_id,v_posting);
  return jsonb_build_object('status','adjusted','adjustment_batches',v_n,'posting_date',v_posting);
 end if;
 if p_date is null or p_date>=v_today then raise exception using errcode='22023',message='Sólo se puede cerrar un día anterior.';end if;
 v_report:=private.hl_daily_finance_report(p_property_id,p_date);
 if v_report is not null then return jsonb_build_object('status','closed','already_closed',true,'report',v_report);end if;
 v_next:=coalesce(v_latest+1,v_today-1);
 if p_date<>v_next then raise exception using errcode='22023',message='Seleccioná la próxima fecha pendiente.';end if;
 if exists(select 1 from public.hotel_cash_sessions where property_id=p_property_id and status='open' and (opened_at at time zone 'UTC')::date<=p_date) then raise exception using errcode='55000',message='Cerrá los turnos de caja pendientes antes de cerrar el diario.';end if;
 v_n:=private.hl_daily_finance_reconcile(p_property_id,v_posting);
 v_lines:=private.hl_daily_finance_source(p_property_id,p_date);
 insert into private.hl_daily_finance_closes(property_id,report_date,closed_by,original_lines) values(p_property_id,p_date,auth.uid(),v_lines);
 return jsonb_build_object('status','closed','already_closed',false,'adjustment_batches',v_n,'report',private.hl_daily_finance_report(p_property_id,p_date));
end $fn$;
revoke all on function private.hl_daily_finance_immutable(),private.hl_daily_finance_access(uuid),private.hl_daily_finance_source(uuid,date),private.hl_daily_finance_totals(jsonb),private.hl_daily_finance_report(uuid,date),private.hl_daily_finance_reconcile(uuid,date) from public,anon,authenticated,service_role;
revoke all on function public.hl_daily_finance_state(uuid,date),public.hl_daily_finance_run(uuid,date,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.hl_daily_finance_state(uuid,date),public.hl_daily_finance_run(uuid,date,text,boolean) to authenticated;
