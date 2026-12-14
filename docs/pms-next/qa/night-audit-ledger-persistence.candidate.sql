-- Candidate only: private immutable source snapshots and correction batches.
-- No API grants, cron, financial consumer changes or migration installed.
-- Trusted orchestrator must serialize source reads/writes with this lock, derive the open
-- accounting date from server configuration, and validate authorization before calling.
create table private.hl_night_audit_ledger_days (
 property_id uuid not null references public.properties(id),
 ledger_date date not null,
 captured_at timestamptz not null default clock_timestamp(),
 source_lines jsonb not null check(jsonb_typeof(source_lines)='array'),
 primary key(property_id,ledger_date)
);
create table private.hl_night_audit_ledger_corrections (
 property_id uuid not null,
 original_date date not null,
 sequence_no bigint not null check(sequence_no>0),
 posting_date date not null check(posting_date>original_date),
 captured_at timestamptz not null default clock_timestamp(),
 lines jsonb not null check(jsonb_typeof(lines)='array' and jsonb_array_length(lines)>0),
 primary key(property_id,original_date,sequence_no),
 foreign key(property_id,original_date) references private.hl_night_audit_ledger_days(property_id,ledger_date)
);
alter table private.hl_night_audit_ledger_days enable row level security;
alter table private.hl_night_audit_ledger_corrections enable row level security;
revoke all on private.hl_night_audit_ledger_days,private.hl_night_audit_ledger_corrections from public,anon,authenticated;
create or replace function private.hl_night_audit_record_ledger_state(
 p_property_id uuid,p_original_date date,p_posting_date date,p_current jsonb
) returns jsonb language plpgsql set search_path='' as $fn$
declare v_base jsonb; v_accounted jsonb; v_delta jsonb; v_seq bigint; v_last_posting date;
begin
 if p_property_id is null or p_original_date is null or p_posting_date is null or p_posting_date<p_original_date then
  raise exception using errcode='22023',message='Fechas contables inválidas.';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_night_audit_ledger:'||p_property_id::text,0));
 select source_lines into v_base from private.hl_night_audit_ledger_days where property_id=p_property_id and ledger_date=p_original_date;
 if not found then
  if p_posting_date<>p_original_date then raise exception using errcode='22023',message='No existe una captura original para corregir.';end if;
  perform private.hl_night_audit_ledger_delta(p_current,p_current);
  insert into private.hl_night_audit_ledger_days(property_id,ledger_date,source_lines) values(p_property_id,p_original_date,p_current);
  return jsonb_build_object('status','source_snapshot_recorded','correction_count',0);
 end if;
 select coalesce(max(sequence_no),0),max(posting_date) into v_seq,v_last_posting
 from private.hl_night_audit_ledger_corrections where property_id=p_property_id and original_date=p_original_date;
 select v_base||coalesce(jsonb_agg(x.value order by c.sequence_no,x.ordinality),'[]'::jsonb) into v_accounted
 from private.hl_night_audit_ledger_corrections c cross join lateral jsonb_array_elements(c.lines) with ordinality x(value,ordinality)
 where c.property_id=p_property_id and c.original_date=p_original_date;
 v_delta:=private.hl_night_audit_ledger_delta(v_accounted,p_current);
 if v_delta='[]'::jsonb then return jsonb_build_object('status','unchanged','correction_count',v_seq);end if;
 if p_posting_date<=p_original_date or (v_last_posting is not null and p_posting_date<v_last_posting)
 or exists(select 1 from private.hl_night_audit_ledger_days where property_id=p_property_id and ledger_date=p_posting_date) then
  raise exception using errcode='22023',message='La corrección requiere una fecha posterior todavía abierta.';
 end if;
 insert into private.hl_night_audit_ledger_corrections(property_id,original_date,sequence_no,posting_date,lines)
 values(p_property_id,p_original_date,v_seq+1,p_posting_date,v_delta);
 return jsonb_build_object('status','correction_recorded','correction_count',v_seq+1,'posting_date',p_posting_date,'lines',v_delta);
end $fn$;
revoke all on function private.hl_night_audit_record_ledger_state(uuid,date,date,jsonb) from public,anon,authenticated;
