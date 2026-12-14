-- Candidate only. Install after ledger-delta, persistence, journal and reconcile.
-- Coordinates financial writes with the SAME property advisory lock used by the ledger.
-- Source corrections are computed inside the writer transaction, not reconstructed later.
-- Must validate every actual writer and the canonical source before release.
create table private.hl_night_audit_source_events (
 property_id uuid not null references public.properties(id),
 transaction_id text not null,
 posting_date date not null,
 actor_id uuid,
 observed_at timestamptz not null default clock_timestamp(),
 source_tables text[] not null,
 primary key(property_id,transaction_id)
);
alter table private.hl_night_audit_source_events enable row level security;
revoke all on private.hl_night_audit_source_events from public,anon,authenticated,service_role;

alter table private.hl_night_audit_ledger_corrections add column transaction_id text;
alter table private.hl_night_audit_ledger_corrections add column actor_id uuid;
alter table private.hl_night_audit_ledger_corrections add column source_tables text[];

create function private.hl_night_audit_immutable_rows() returns trigger
language plpgsql set search_path='' as $fn$
begin
 raise exception using errcode='55000',message='El diario cerrado y sus ajustes no se pueden reescribir.';
end $fn$;
create trigger hl_audit_days_immutable before update or delete on private.hl_night_audit_ledger_days for each row execute function private.hl_night_audit_immutable_rows();
create trigger hl_audit_days_no_truncate before truncate on private.hl_night_audit_ledger_days for each statement execute function private.hl_night_audit_immutable_rows();
-- Correction provenance is populated at INSERT, never by editing an existing batch.
create function private.hl_night_audit_correction_provenance() returns trigger language plpgsql set search_path='' as $fn$
declare e private.hl_night_audit_source_events%rowtype;
begin
 select * into e from private.hl_night_audit_source_events where property_id=new.property_id and transaction_id=pg_catalog.pg_current_xact_id()::text;
 if found then
  if e.posting_date<>new.posting_date then raise exception using errcode='22023',message='Fecha del ajuste distinta de su operación original.';end if;
  new.transaction_id:=e.transaction_id;new.actor_id:=e.actor_id;new.source_tables:=e.source_tables;
 else
  -- Reconciliation initiated by an authorized close or explicit recovery.
  new.transaction_id:=pg_catalog.pg_current_xact_id()::text;new.actor_id:=auth.uid();new.source_tables:=array['reconciliation'];
 end if;
 return new;
end $fn$;
create trigger hl_audit_correction_provenance before insert on private.hl_night_audit_ledger_corrections for each row execute function private.hl_night_audit_correction_provenance();
create trigger hl_audit_corrections_immutable before update or delete on private.hl_night_audit_ledger_corrections for each row execute function private.hl_night_audit_immutable_rows();
create trigger hl_audit_corrections_no_truncate before truncate on private.hl_night_audit_ledger_corrections for each statement execute function private.hl_night_audit_immutable_rows();

create function private.hl_night_audit_lock_financial_write() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare v_old uuid;v_new uuid;v_property uuid;v_date date;
begin
 if tg_op<>'INSERT' then v_old:=old.property_id;end if;
 if tg_op<>'DELETE' then v_new:=new.property_id;end if;
 -- Sorted keys avoid a lock-order inversion for a single ownership-changing operation.
 for v_property in select distinct x from unnest(array[v_old,v_new]) x where x is not null order by x loop
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_night_audit_ledger:'||v_property::text,0));
  if current_setting('transaction_isolation')<>'read committed' then raise exception using errcode='25001',message='La operación financiera requiere aislamiento read committed.';end if;
  if not exists(select 1 from private.hl_night_audit_ledger_days where property_id=v_property) then continue;end if;
  v_date:=private.hl_night_audit_local_date(v_property);
  -- A source event is captured only for a property that already has a frozen day.
  -- Upsert also fires the deferred trigger if the caller makes constraints immediate.
  insert into private.hl_night_audit_source_events as e(property_id,transaction_id,posting_date,actor_id,source_tables)
  values(v_property,pg_catalog.pg_current_xact_id()::text,v_date,auth.uid(),array[tg_table_name])
  on conflict(property_id,transaction_id) do update
  set source_tables=(select array_agg(distinct k order by k) from unnest(e.source_tables||excluded.source_tables) k);
 end loop;
 if tg_op='DELETE' then return old;end if;
 return new;
end $fn$;
create function private.hl_night_audit_post_source_event() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare e private.hl_night_audit_source_events%rowtype;
begin
 -- Query the final event row, not the intermediate transition record.
 select * into strict e from private.hl_night_audit_source_events where property_id=new.property_id and transaction_id=new.transaction_id;
 perform private.hl_night_audit_reconcile_ledger(e.property_id,e.posting_date,null);
 return null;
end $fn$;
create constraint trigger hl_audit_post_source_event after insert or update on private.hl_night_audit_source_events deferrable initially deferred for each row execute function private.hl_night_audit_post_source_event();

-- Install on every source of the current ledger plus nightly/operational eligibility sources.
-- No identity-specific configuration. Any future source requires equivalent coordination.
do $install$
declare t text;
begin
 foreach t in array array['pagos','hotel_finance_documents','hotel_cash_movements','hotel_accounting_expenses','hotel_chart_accounts','property_settings','hotel_folio_items','hotel_deposits','hotel_folio_payment_allocations','reservas','hotel_cash_sessions'] loop
  execute format('create trigger hl_audit_financial_write before insert or update or delete on public.%I for each row execute function private.hl_night_audit_lock_financial_write()',t);
 end loop;
end $install$;
revoke all on function private.hl_night_audit_immutable_rows(),private.hl_night_audit_correction_provenance(),private.hl_night_audit_lock_financial_write(),private.hl_night_audit_post_source_event() from public,anon,authenticated,service_role;
