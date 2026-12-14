-- Release scope: manual preliminary reviews and advisory results only.
-- Additive audit tables/RPCs. No existing financial data changes, cron, or financial close.
-- date
-- Candidate: civil/business date for nightly audit, independent of reception's check-out cutoff.
-- No writes, no automatic advancement of the accounting day.
create or replace function private.hl_night_audit_local_date(p_property_id uuid,p_at timestamptz default now())
returns date language plpgsql stable set search_path='' as $fn$
declare v_zone text;
begin
 if p_at is null then raise exception using errcode='22023',message='Instante inválido.';end if;
 select coalesce(nullif(settings->'preferences'->>'timezone',''),'America/Argentina/Buenos_Aires')
 into v_zone from public.property_settings where property_id=p_property_id;
 if not found then v_zone:='America/Argentina/Buenos_Aires';end if;
 if not exists(select 1 from pg_catalog.pg_timezone_names where name=v_zone) then
  raise exception using errcode='22023',message='Revisá la zona horaria del hotel antes de cerrar.';
 end if;
 return (p_at at time zone v_zone)::date;
end $fn$;
revoke all on function private.hl_night_audit_local_date(uuid,timestamptz) from public,anon,authenticated;


-- preview
-- Candidate: read-only night audit preview. No posting or date advancement.
create or replace function public.hl_night_audit_preview(p_property_id uuid,p_date date)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare v_now date; v_result jsonb;
begin
 if auth.uid() is null or not private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']::text[]) or not private.property_has_module(p_property_id,'finance') then
  raise exception using errcode='42501',message='No tenés permisos para consultar la auditoría nocturna.';
 end if;
 v_now:=private.hl_night_audit_local_date(p_property_id);
 if p_date is null or p_date>v_now then raise exception using errcode='22023',message='Seleccioná una fecha operativa válida.';end if;
 with active_res as (
 select r.* from public.reservas r where r.property_id=p_property_id and r.estado in ('alojado','confirmada','pendiente') and not coalesce(r.no_show,false)
 ), room_segments as (
 select r.id,r.numero_reserva,r.estado,u.room_id,coalesce(d.start_date,r.fecha_entrada) as arrival,coalesce(d.end_date,r.fecha_salida) as departure,
   r.estado='alojado' and private.hl_room_is_checked_in(r.habitaciones_detalle,u.room_id) as in_house,
   coalesce(r.room_checkout_dates,'{}'::jsonb) ? u.room_id::text as released
 from active_res r
 cross join lateral (select distinct x as room_id from unnest(case when cardinality(r.habitaciones_ids)>0 then r.habitaciones_ids else array[r.habitacion_id] end) x where x is not null) u
 left join lateral (
 select min((e->>'fecha_entrada')::date) filter(where e->>'fecha_entrada' ~ '^\d{4}-\d{2}-\d{2}$') as start_date,
 max((e->>'fecha_salida')::date) filter(where e->>'fecha_salida' ~ '^\d{4}-\d{2}-\d{2}$') as end_date,
 count(*) as active_count
 from jsonb_array_elements(coalesce(r.habitaciones_detalle,'[]'::jsonb)) e
 where e->>'habitacion_id'=u.room_id::text and lower(coalesce(e->>'segment_role','active_room')) not in ('previous_room','transient_room')
 ) d on true
 where d.active_count>0 or not exists(select 1 from jsonb_array_elements(coalesce(r.habitaciones_detalle,'[]'::jsonb)) e where e->>'habitacion_id'=u.room_id::text)
 ), issues as (
 select 'arrival_pending' as kind,id,numero_reserva,room_id,arrival as due from room_segments where not released and not in_house and arrival<=p_date
 union all
 select 'departure_pending',id,numero_reserva,room_id,departure from room_segments where not released and in_house and departure<=p_date
 ), issue_counts as (select kind,count(*) as count from issues group by kind),
 issue_rows as (select * from issues order by due,id,room_id limit 250),
 cash_sessions as (
 select id,status,opened_at,closed_at,closing_amount,expected_amount,closing_amount_usd,expected_amount_usd from public.hotel_cash_sessions
 where property_id=p_property_id and (status='open' or public.hl_operational_date(p_property_id,closed_at)=p_date)
 ), charges as (
 select currency, count(*) as items, sum(total) as gross, sum(tax) as tax, sum(subtotal) as subtotal from public.hotel_folio_items
 where property_id=p_property_id and status='active' and service_date=p_date group by currency
 ), ledger as (
 select currency,sum(debit) as debit,sum(credit) as credit from public.hotel_accounting_ledger where property_id=p_property_id and entry_date=p_date group by currency
 )
 select jsonb_build_object('date',p_date,'local_calendar_date',v_now,'operational_date',public.hl_operational_date(p_property_id),'generated_at',now(),'review_only',true,
 'issues',coalesce((select jsonb_agg(to_jsonb(i) order by due,id,room_id) from issue_rows i),'[]'::jsonb),
 'issue_counts',coalesce((select jsonb_object_agg(kind,count) from issue_counts),'{}'::jsonb),
 'unassigned_reservations',(select count(*) from active_res where habitacion_id is null and coalesce(cardinality(habitaciones_ids),0)=0 and fecha_entrada<=p_date),
 'open_cash_sessions',(select count(*) from cash_sessions where status='open'),
 'cash_sessions',coalesce((select jsonb_agg(to_jsonb(c) order by opened_at) from cash_sessions c),'[]'::jsonb),
 'dated_charges',coalesce((select jsonb_agg(to_jsonb(c) order by currency) from charges c),'[]'::jsonb),
 'ledger',coalesce((select jsonb_agg(to_jsonb(l) order by currency) from ledger l),'[]'::jsonb))
 into v_result;
 return v_result;
end $fn$;
revoke all on function public.hl_night_audit_preview(uuid,date) from public,anon;
grant execute on function public.hl_night_audit_preview(uuid,date) to authenticated;


-- preventive
-- Candidate only. Advisory current-state review, never changes reservations or payments.
-- An internal receipt is not proof of a bank transfer; absence is informational, not a financial block.
-- No confirmed net payment is not a missed deposit: do not infer a required deposit from a positive price.
create or replace function public.hl_night_audit_preventive_preview(p_property_id uuid,p_date date)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare p_timezone text; v_result jsonb;
begin
 if auth.uid() is null or not private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']::text[]) or not private.property_has_module(p_property_id,'finance') then
  raise exception using errcode='42501',message='No tenés permisos para consultar la revisión preventiva.';
 end if;
 if p_date is null or p_date<>private.hl_night_audit_local_date(p_property_id) then
  raise exception using errcode='22023',message='La revisión preventiva consulta el estado actual, no reconstruye fechas históricas.';
 end if;
 select coalesce(nullif(settings->'preferences'->>'timezone',''),'America/Argentina/Buenos_Aires') into p_timezone from public.property_settings where property_id=p_property_id;
 p_timezone:=coalesce(p_timezone,'America/Argentina/Buenos_Aires');
 with eligible as (
 select r.id,r.numero_reserva,r.fecha_entrada,r.fecha_salida,r.estado,r.moneda,r.precio_total,r.habitacion_id,r.habitaciones_ids,r.habitaciones_detalle,r.room_checkout_dates
 from public.reservas r where r.property_id=p_property_id and r.estado in ('confirmada','alojado')
 and not coalesce(r.no_show,false) and r.merged_into_id is null
), active as (
 select * from eligible where fecha_entrada<=p_date and (fecha_salida>=p_date or estado='alojado')
), payment_state as (
 select a.id,count(p.id) filter(where lower(trim(p.estado)) in ('confirmado','approved') and p.monto>coalesce(p.refunded_amount,0)) as positive_count,
 count(p.id) filter(where p.estado is null or lower(trim(p.estado)) not in ('confirmado','approved','void','anulado','anulada','cancelado','cancelada','cancelled','rejected','rechazado','rechazada','pending','pendiente','refunded','reembolsado')) as unknown_count
 from active a left join public.pagos p on p.property_id=p_property_id and p.reserva_id=a.id
 group by a.id
), due_rooms as (
 select a.id,a.numero_reserva,a.fecha_entrada,a.fecha_salida,a.moneda,x.room_id,
 private.hl_room_folio_balance(a.id,x.room_id) as balance,
 public.hl_reservation_room_effective_end_date(a.habitaciones_detalle,a.room_checkout_dates,x.room_id,a.fecha_salida) as room_due,
 exists(select 1 from public.hotel_folios f where f.property_id=p_property_id and f.reservation_id=a.id and f.room_id=x.room_id and (f.currency is distinct from a.moneda or f.currency is null)) as currency_mismatch
 from eligible a
 cross join lateral (select distinct u as room_id from unnest(case when cardinality(a.habitaciones_ids)>0 then a.habitaciones_ids else array[a.habitacion_id] end) u where u is not null) x
 where a.estado='alojado' and (not exists(select 1 from jsonb_array_elements(coalesce(a.habitaciones_detalle,'[]'::jsonb)) e where e->>'habitacion_id'=x.room_id::text) or exists(select 1 from jsonb_array_elements(coalesce(a.habitaciones_detalle,'[]'::jsonb)) e where e->>'habitacion_id'=x.room_id::text and lower(coalesce(e->>'segment_role','active_room')) not in ('previous_room','transient_room'))) and not(coalesce(a.room_checkout_dates,'{}'::jsonb) ? x.room_id::text)
 and private.hl_room_is_checked_in(a.habitaciones_detalle,x.room_id)
 and public.hl_reservation_room_effective_end_date(a.habitaciones_detalle,a.room_checkout_dates,x.room_id,a.fecha_salida)<=p_date
), issues as (
 select 'no_confirmed_net_payment'::text kind,a.id reservation_id,a.numero_reserva,a.fecha_entrada,a.fecha_salida,null::bigint payment_id,null::bigint room_id,null::numeric folio_balance,null::text currency
 from active a join payment_state s on s.id=a.id
 where a.precio_total>0 and s.positive_count=0 and s.unknown_count=0
 and not exists(select 1 from public.hotel_deposits d where d.property_id=p_property_id and d.reserva_id=a.id and d.status='held' and d.amount>0)
 union all
 select 'payment_status_needs_review',a.id,a.numero_reserva,a.fecha_entrada,a.fecha_salida,null::bigint,null::bigint,null::numeric,null::text
 from active a join payment_state s on s.id=a.id where s.unknown_count>0
 union all
 select 'no_linked_issued_internal_receipt',a.id,a.numero_reserva,a.fecha_entrada,a.fecha_salida,p.id,null::bigint,null::numeric,null::text
 from active a join public.pagos p on p.property_id=p_property_id and p.reserva_id=a.id
 where lower(trim(p.estado)) in ('confirmado','approved') and p.monto>coalesce(p.refunded_amount,0)
 and (p.created_at at time zone p_timezone)::date=p_date
 and not exists(select 1 from public.hotel_finance_documents d where d.property_id=p_property_id and d.reservation_id=a.id and d.payment_id=p.id and d.document_type='receipt' and d.status in ('issued','paid','partial'))
 union all
 select 'checkout_room_folio_balance',d.id,d.numero_reserva,d.fecha_entrada,d.room_due,null::bigint,d.room_id,d.balance,d.moneda
 from due_rooms d where d.balance>0.01 and not d.currency_mismatch
 union all
 select 'checkout_folio_currency_review',d.id,d.numero_reserva,d.fecha_entrada,d.room_due,null::bigint,d.room_id,null::numeric,null::text
 from due_rooms d where d.currency_mismatch
 union all
 select 'payment_status_checkout_discrepancy',a.id,a.numero_reserva,a.fecha_entrada,a.fecha_salida,p.id,null::bigint,null::numeric,null::text
 from active a join public.pagos p on p.property_id=p_property_id and p.reserva_id=a.id
 where p.monto>coalesce(p.refunded_amount,0)
 and lower(coalesce(p.estado,'')) not in ('void','anulado','anulada','cancelado','cancelada','cancelled','rejected','rechazado','rechazada')
 and coalesce(lower(trim(p.estado)),'') not in ('confirmado','approved')
), counts as (select kind,count(*) n from issues group by kind)
select jsonb_build_object('review_date',p_date,'source','current_state','counts',coalesce((select jsonb_object_agg(kind,n) from counts),'{}'::jsonb),'issues',coalesce((select jsonb_agg(to_jsonb(i) order by i.kind,i.reservation_id,i.payment_id,i.room_id) from (select * from issues order by kind,reservation_id,payment_id,room_id limit 250) i),'[]'::jsonb),'truncated',(select count(*)>250 from issues),'financial_day_closed',false,'advisory_only',true) into v_result;
 return v_result;
end $fn$;
revoke all on function public.hl_night_audit_preventive_preview(uuid,date) from public,anon,authenticated;
grant execute on function public.hl_night_audit_preventive_preview(uuid,date) to authenticated;


-- persistence
-- Candidate only: immutable audit snapshot, NOT a financial posting lock or business-date advancement.
-- Depends on hl_night_audit_preview. Not registered or deployed.
create table public.hotel_night_audit_runs (
 property_id uuid not null references public.properties(id),
 audit_date date not null,
 captured_at timestamptz not null default clock_timestamp(),
 actor_id uuid not null,
 mode text not null check(mode in ('manual','assisted')),
 snapshot jsonb not null check(jsonb_typeof(snapshot)='object'),
 schema_version integer not null default 1,
 primary key(property_id,audit_date)
);
alter table public.hotel_night_audit_runs enable row level security;
revoke all on public.hotel_night_audit_runs from public,anon,authenticated;
grant select on public.hotel_night_audit_runs to authenticated;
create policy night_audit_read on public.hotel_night_audit_runs for select to authenticated
 using(auth.uid() is not null and private.hl_operational_property_role(property_id,array['owner','admin','manager','night_audit']::text[]) and private.property_has_module(property_id,'finance'));
create or replace function public.hl_night_audit_record_review(p_property_id uuid,p_date date,p_mode text default 'manual')
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare v_snapshot jsonb; v_row public.hotel_night_audit_runs%rowtype;
begin
 if auth.uid() is null or not private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']::text[]) or not private.property_has_module(p_property_id,'finance') then
  raise exception using errcode='42501',message='No tenés permisos para registrar la auditoría.';
 end if;
 if p_mode is null or p_mode not in ('manual','assisted') or p_date is null or p_date>=private.hl_night_audit_local_date(p_property_id) then
  raise exception using errcode='22023',message='Sólo se puede registrar la revisión de un día calendario local anterior.';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_night_audit:'||p_property_id::text||':'||p_date::text,0));
 select * into v_row from public.hotel_night_audit_runs where property_id=p_property_id and audit_date=p_date;
 if found then return jsonb_build_object('status','review_recorded','already_recorded',true,'financial_day_closed',false,'review',to_jsonb(v_row));end if;
 v_snapshot:=public.hl_night_audit_preview(p_property_id,p_date);
 if coalesce((v_snapshot->'issue_counts'->>'arrival_pending')::bigint,0)>0
 or coalesce((v_snapshot->'issue_counts'->>'departure_pending')::bigint,0)>0
 or coalesce((v_snapshot->>'open_cash_sessions')::bigint,0)>0
 or coalesce((v_snapshot->>'unassigned_reservations')::bigint,0)>0 then
 return jsonb_build_object('status','review_pending','financial_day_closed',false,'preview',v_snapshot);
 end if;
 insert into public.hotel_night_audit_runs(property_id,audit_date,actor_id,mode,snapshot)
 values(p_property_id,p_date,auth.uid(),p_mode,v_snapshot) returning * into v_row;
 return jsonb_build_object('status','review_recorded','already_recorded',false,'financial_day_closed',false,'review',to_jsonb(v_row));
end $fn$;
revoke all on function public.hl_night_audit_record_review(uuid,date,text) from public,anon,authenticated;
grant execute on function public.hl_night_audit_record_review(uuid,date,text) to authenticated;


-- phase-window
-- Candidate only: eligibility for preventive and summary phases. Does not enqueue or run jobs.
-- Preventive is current-state only; never reconstruct a missed preventive as if it ran on time.
-- Summary reads persisted results for the previous local day; missing results must be reported as missing.
create or replace function private.hl_night_audit_phase_window(
 p_phase text,p_enabled boolean,p_start_date date,p_timezone text,
 p_run_at time without time zone,p_at timestamptz
) returns date language plpgsql stable set search_path='' as $fn$
declare v_local timestamp; v_date date;
begin
 if p_enabled is not true then return null;end if;
 if p_phase is null or p_phase not in ('preventive','summary') or p_start_date is null or p_timezone is null or p_run_at is null or p_at is null then
  raise exception using errcode='22023',message='Configuración de auditoría incompleta o inválida.';
 end if;
 if not exists(select 1 from pg_catalog.pg_timezone_names where name=p_timezone) then
  raise exception using errcode='22023',message='Zona horaria inválida.';
 end if;
 if (p_phase='preventive' and (p_run_at<time '12:00' or p_run_at>=time '24:00')) or (p_phase='summary' and (p_run_at<time '06:00' or p_run_at>=time '24:00')) then
  raise exception using errcode='22023',message='Horario incompatible con la fase.';
 end if;
 v_local:=p_at at time zone p_timezone;
 if v_local::time<p_run_at then return null;end if;
 v_date:=v_local::date-case when p_phase='summary' then 1 else 0 end;
 if v_date<p_start_date then return null;end if;
 return v_date;
end $fn$;
revoke all on function private.hl_night_audit_phase_window(text,boolean,date,text,time without time zone,timestamptz) from public,anon,authenticated;


-- phase-runner
-- Candidate only: integrate manual preventive, preliminary review and deterministic management summary.
-- Not a scheduler, not a financial closing engine, not an AI provider integration.
-- Depends on date, preventive preview, review preview and review persistence candidates.
create table private.hl_night_audit_phase_attempts (
 property_id uuid not null references public.properties(id),
 audit_date date not null,
 phase text not null check(phase in ('preventive','review','summary')),
 attempt_no integer not null check(attempt_no>0),
 actor_id uuid not null,
 captured_at timestamptz not null default clock_timestamp(),
 status text not null check(status in ('recorded','pending','failed')),
 payload jsonb not null check(jsonb_typeof(payload)='object'),
 primary key(property_id,audit_date,phase,attempt_no)
);
alter table private.hl_night_audit_phase_attempts enable row level security;
revoke all on private.hl_night_audit_phase_attempts from public,anon,authenticated;
create or replace function public.hl_night_audit_run_phase(p_property_id uuid,p_phase text,p_date date)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare v_local date; v_row private.hl_night_audit_phase_attempts%rowtype; v_pre private.hl_night_audit_phase_attempts%rowtype; v_review private.hl_night_audit_phase_attempts%rowtype; v_payload jsonb; v_status text; v_attempt integer; v_has_previous boolean;
begin
 if p_property_id is null or auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']::text[]),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then
  raise exception using errcode='42501',message='No tenés permisos para ejecutar la auditoría.';
 end if;
 v_local:=private.hl_night_audit_local_date(p_property_id);
 if p_phase is null or p_date is null or p_phase not in ('preventive','review','summary') or (p_phase='preventive' and p_date<>v_local) or (p_phase<>'preventive' and p_date>=v_local) then
  raise exception using errcode='22023',message='Fase o fecha de auditoría inválida.';
 end if;
 -- All phases of one hotel/day serialize, including summary source reads.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_audit_phase:'||p_property_id::text||':'||p_date::text,0));
 select * into v_row from private.hl_night_audit_phase_attempts where property_id=p_property_id and audit_date=p_date and phase=p_phase order by attempt_no desc limit 1;
 v_has_previous:=found; v_attempt:=coalesce(v_row.attempt_no,0)+1;
 if p_phase='preventive' and v_has_previous and v_row.status='recorded' then
  return jsonb_build_object('attempt',to_jsonb(v_row),'already_recorded',true,'financial_day_closed',false);
 end if;
 begin
  if p_phase='preventive' then
   v_payload:=public.hl_night_audit_preventive_preview(p_property_id,p_date);
   v_status:='recorded';
  elsif p_phase='review' then
   v_payload:=public.hl_night_audit_record_review(p_property_id,p_date,'manual');
   v_status:=case v_payload->>'status' when 'review_recorded' then 'recorded' when 'review_pending' then 'pending' else 'failed' end;
  else
   select * into v_pre from private.hl_night_audit_phase_attempts where property_id=p_property_id and audit_date=p_date and phase='preventive' order by attempt_no desc limit 1;
   select * into v_review from private.hl_night_audit_phase_attempts where property_id=p_property_id and audit_date=p_date and phase='review' order by attempt_no desc limit 1;
   v_payload:=jsonb_build_object('report_date',p_date,'preventive_status',coalesce(v_pre.status,'not_recorded'),'preventive_attempt',v_pre.attempt_no,'preventive_counts',case when v_pre.status='recorded' then v_pre.payload->'counts' end,
    'review_status',coalesce(v_review.status,'not_recorded'),'review_attempt',v_review.attempt_no,
    'review_counts',case when v_review.status='pending' then v_review.payload->'preview'->'issue_counts' when v_review.status='recorded' then v_review.payload->'review'->'snapshot'->'issue_counts' end,
    'financial_day_closed',false,'financial_closure_status','not_verified','source','persisted_phase_attempts');
   v_status:=case when v_pre.status='recorded' and v_review.status='recorded' then 'recorded' else 'pending' end;
  end if;
  if v_payload is null or jsonb_typeof(v_payload)<>'object' then raise exception using errcode='22023',message='Resultado de auditoría inválido.';end if;
 exception when others then
  -- Roll back work of this subtransaction; never expose raw SQL messages or sensitive data.
  v_payload:=jsonb_build_object('error_code',sqlstate,'financial_day_closed',false); v_status:='failed';
 end;
 -- Identical summaries return their prior attempt. Review pending may be retried after resolving issues.
 if v_has_previous and v_status<>'failed' and v_row.status=v_status and
 (v_row.payload=v_payload or (p_phase='review' and v_status='recorded' and v_row.payload->'review'=v_payload->'review')) then
  return jsonb_build_object('attempt',to_jsonb(v_row),'already_recorded',true,'financial_day_closed',false);
 end if;
 insert into private.hl_night_audit_phase_attempts(property_id,audit_date,phase,attempt_no,actor_id,status,payload)
 values(p_property_id,p_date,p_phase,v_attempt,auth.uid(),v_status,v_payload) returning * into v_row;
 return jsonb_build_object('attempt',to_jsonb(v_row),'already_recorded',false,'financial_day_closed',false);
end $fn$;
create or replace function public.hl_night_audit_phase_history(p_property_id uuid,p_date date)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if p_property_id is null or auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']::text[]),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then
  raise exception using errcode='42501',message='No tenés permisos para consultar el historial.';
 end if;
 if p_date is null or p_date>private.hl_night_audit_local_date(p_property_id) then raise exception using errcode='22023',message='Fecha inválida.';end if;
 return coalesce((select jsonb_agg(to_jsonb(a) order by a.phase,a.attempt_no desc) from (select * from private.hl_night_audit_phase_attempts where property_id=p_property_id and audit_date=p_date order by captured_at desc,phase,attempt_no desc limit 100) a),'[]'::jsonb);
end $fn$;

revoke all on function public.hl_night_audit_run_phase(uuid,text,date),public.hl_night_audit_phase_history(uuid,date) from public,anon,authenticated;
grant execute on function public.hl_night_audit_run_phase(uuid,text,date),public.hl_night_audit_phase_history(uuid,date) to authenticated;

-- Capability handshake: hide the tab if the server contract is unavailable or the user is unauthorized.
create or replace function public.hl_night_audit_context(p_property_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if p_property_id is null or auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']::text[]),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then
  raise exception using errcode='42501',message='No tenés permisos para acceder a la auditoría.';
 end if;
 return jsonb_build_object('property_id',p_property_id,'local_date',private.hl_night_audit_local_date(p_property_id),'capability','manual_review_v1','automatic_enabled',false,'financial_closure_enabled',false);
end $fn$;
revoke all on function public.hl_night_audit_context(uuid) from public,anon,authenticated;
grant execute on function public.hl_night_audit_context(uuid) to authenticated;


-- scheduler
-- Candidate overlay after date, preview, preventive, persistence, phase-window and phase-runner candidates.
-- Automated preliminary reviews ONLY; no cron registration or financial close.
alter table public.hotel_night_audit_runs alter column actor_id drop not null;
alter table public.hotel_night_audit_runs drop constraint hotel_night_audit_runs_mode_check;
alter table public.hotel_night_audit_runs add constraint night_review_mode_actor check((mode='automatic' and actor_id is null) or (mode in ('manual','assisted') and actor_id is not null));
alter table private.hl_night_audit_phase_attempts alter column actor_id drop not null;
alter table private.hl_night_audit_phase_attempts add column execution_mode text not null default 'manual';
alter table private.hl_night_audit_phase_attempts add constraint night_phase_mode_actor check((execution_mode='automatic' and actor_id is null) or (execution_mode='manual' and actor_id is not null));
create table private.hl_night_audit_schedule (
 property_id uuid primary key references public.properties(id), enabled boolean not null default false,start_date date not null,
 preventive_at time not null default '22:00' check(preventive_at>='12:00' and preventive_at<'24:00'),
 review_at time not null default '02:00' check(review_at>='00:00' and review_at<'06:00'),
 summary_at time not null default '08:00' check(summary_at>='06:00' and summary_at<'24:00'),
 changed_by uuid not null,changed_at timestamptz not null default clock_timestamp(),last_tick_at timestamptz,last_error_code text
);
alter table private.hl_night_audit_schedule enable row level security;
revoke all on private.hl_night_audit_schedule from public,anon,authenticated;
create or replace function private.hl_night_audit_review_core(p_property_id uuid,p_date date)
returns jsonb language plpgsql stable set search_path='' as $fn$
declare v_now date; v_result jsonb;
begin
 v_now:=private.hl_night_audit_local_date(p_property_id);
 if p_date is null or p_date>v_now then raise exception using errcode='22023',message='Seleccioná una fecha operativa válida.';end if;
 with active_res as (
 select r.* from public.reservas r where r.property_id=p_property_id and r.estado in ('alojado','confirmada','pendiente') and not coalesce(r.no_show,false) and r.merged_into_id is null
 ), room_segments as (
 select r.id,r.numero_reserva,r.estado,u.room_id,coalesce(d.start_date,r.fecha_entrada) as arrival,coalesce(d.end_date,r.fecha_salida) as departure,
   r.estado='alojado' and private.hl_room_is_checked_in(r.habitaciones_detalle,u.room_id) as in_house,
   coalesce(r.room_checkout_dates,'{}'::jsonb) ? u.room_id::text as released
 from active_res r
 cross join lateral (select distinct x as room_id from unnest(case when cardinality(r.habitaciones_ids)>0 then r.habitaciones_ids else array[r.habitacion_id] end) x where x is not null) u
 left join lateral (
 select min((e->>'fecha_entrada')::date) filter(where e->>'fecha_entrada' ~ '^\d{4}-\d{2}-\d{2}$') as start_date,
 max((e->>'fecha_salida')::date) filter(where e->>'fecha_salida' ~ '^\d{4}-\d{2}-\d{2}$') as end_date,
 count(*) as active_count
 from jsonb_array_elements(coalesce(r.habitaciones_detalle,'[]'::jsonb)) e
 where e->>'habitacion_id'=u.room_id::text and lower(coalesce(e->>'segment_role','active_room')) not in ('previous_room','transient_room')
 ) d on true
 where d.active_count>0 or not exists(select 1 from jsonb_array_elements(coalesce(r.habitaciones_detalle,'[]'::jsonb)) e where e->>'habitacion_id'=u.room_id::text)
 ), issues as (
 select 'arrival_pending' as kind,id,numero_reserva,room_id,arrival as due from room_segments where not released and not in_house and arrival<=p_date
 union all
 select 'departure_pending',id,numero_reserva,room_id,departure from room_segments where not released and in_house and departure<=p_date
 ), issue_counts as (select kind,count(*) as count from issues group by kind),
 issue_rows as (select * from issues order by due,id,room_id limit 250),
 cash_sessions as (
 select id,status,opened_at,closed_at,closing_amount,expected_amount,closing_amount_usd,expected_amount_usd from public.hotel_cash_sessions
 where property_id=p_property_id and (status='open' or public.hl_operational_date(p_property_id,closed_at)=p_date)
 ), charges as (
 select currency, count(*) as items, sum(total) as gross, sum(tax) as tax, sum(subtotal) as subtotal from public.hotel_folio_items
 where property_id=p_property_id and status='active' and service_date=p_date group by currency
 ), ledger as (
 select currency,sum(debit) as debit,sum(credit) as credit from public.hotel_accounting_ledger where property_id=p_property_id and entry_date=p_date group by currency
 )
 select jsonb_build_object('date',p_date,'local_calendar_date',v_now,'operational_date',public.hl_operational_date(p_property_id),'generated_at',now(),'review_only',true,
 'issues',coalesce((select jsonb_agg(to_jsonb(i) order by due,id,room_id) from issue_rows i),'[]'::jsonb),
 'issue_counts',coalesce((select jsonb_object_agg(kind,count) from issue_counts),'{}'::jsonb),
 'unassigned_reservations',(select count(*) from active_res where habitacion_id is null and coalesce(cardinality(habitaciones_ids),0)=0 and fecha_entrada<=p_date),
 'open_cash_sessions',(select count(*) from cash_sessions where status='open'),
 'cash_sessions',coalesce((select jsonb_agg(to_jsonb(c) order by opened_at) from cash_sessions c),'[]'::jsonb),
 'dated_charges',coalesce((select jsonb_agg(to_jsonb(c) order by currency) from charges c),'[]'::jsonb),
 'ledger',coalesce((select jsonb_agg(to_jsonb(l) order by currency) from ledger l),'[]'::jsonb))
 into v_result;
 return v_result;
end $fn$;
create or replace function private.hl_night_audit_preventive_core(p_property_id uuid,p_date date)
returns jsonb language plpgsql stable set search_path='' as $fn$
declare p_timezone text; v_result jsonb;
begin
 if p_date is null or p_date<>private.hl_night_audit_local_date(p_property_id) then
  raise exception using errcode='22023',message='La revisión preventiva consulta el estado actual, no reconstruye fechas históricas.';
 end if;
 select coalesce(nullif(settings->'preferences'->>'timezone',''),'America/Argentina/Buenos_Aires') into p_timezone from public.property_settings where property_id=p_property_id;
 p_timezone:=coalesce(p_timezone,'America/Argentina/Buenos_Aires');
 with eligible as (
 select r.id,r.numero_reserva,r.fecha_entrada,r.fecha_salida,r.estado,r.moneda,r.precio_total,r.habitacion_id,r.habitaciones_ids,r.habitaciones_detalle,r.room_checkout_dates
 from public.reservas r where r.property_id=p_property_id and r.estado in ('confirmada','alojado')
 and not coalesce(r.no_show,false) and r.merged_into_id is null
), active as (
 select * from eligible where fecha_entrada<=p_date and (fecha_salida>=p_date or estado='alojado')
), payment_state as (
 select a.id,count(p.id) filter(where lower(trim(p.estado)) in ('confirmado','approved') and p.monto>coalesce(p.refunded_amount,0)) as positive_count,
 count(p.id) filter(where p.estado is null or lower(trim(p.estado)) not in ('confirmado','approved','void','anulado','anulada','cancelado','cancelada','cancelled','rejected','rechazado','rechazada','pending','pendiente','refunded','reembolsado')) as unknown_count
 from active a left join public.pagos p on p.property_id=p_property_id and p.reserva_id=a.id
 group by a.id
), due_rooms as (
 select a.id,a.numero_reserva,a.fecha_entrada,a.fecha_salida,a.moneda,x.room_id,
 private.hl_room_folio_balance(a.id,x.room_id) as balance,
 public.hl_reservation_room_effective_end_date(a.habitaciones_detalle,a.room_checkout_dates,x.room_id,a.fecha_salida) as room_due,
 exists(select 1 from public.hotel_folios f where f.property_id=p_property_id and f.reservation_id=a.id and f.room_id=x.room_id and (f.currency is distinct from a.moneda or f.currency is null)) as currency_mismatch
 from eligible a
 cross join lateral (select distinct u as room_id from unnest(case when cardinality(a.habitaciones_ids)>0 then a.habitaciones_ids else array[a.habitacion_id] end) u where u is not null) x
 where a.estado='alojado' and (not exists(select 1 from jsonb_array_elements(coalesce(a.habitaciones_detalle,'[]'::jsonb)) e where e->>'habitacion_id'=x.room_id::text) or exists(select 1 from jsonb_array_elements(coalesce(a.habitaciones_detalle,'[]'::jsonb)) e where e->>'habitacion_id'=x.room_id::text and lower(coalesce(e->>'segment_role','active_room')) not in ('previous_room','transient_room'))) and not(coalesce(a.room_checkout_dates,'{}'::jsonb) ? x.room_id::text)
 and private.hl_room_is_checked_in(a.habitaciones_detalle,x.room_id)
 and public.hl_reservation_room_effective_end_date(a.habitaciones_detalle,a.room_checkout_dates,x.room_id,a.fecha_salida)<=p_date
), issues as (
 select 'no_confirmed_net_payment'::text kind,a.id reservation_id,a.numero_reserva,a.fecha_entrada,a.fecha_salida,null::bigint payment_id,null::bigint room_id,null::numeric folio_balance,null::text currency
 from active a join payment_state s on s.id=a.id
 where a.precio_total>0 and s.positive_count=0 and s.unknown_count=0
 and not exists(select 1 from public.hotel_deposits d where d.property_id=p_property_id and d.reserva_id=a.id and d.status='held' and d.amount>0)
 union all
 select 'payment_status_needs_review',a.id,a.numero_reserva,a.fecha_entrada,a.fecha_salida,null::bigint,null::bigint,null::numeric,null::text
 from active a join payment_state s on s.id=a.id where s.unknown_count>0
 union all
 select 'no_linked_issued_internal_receipt',a.id,a.numero_reserva,a.fecha_entrada,a.fecha_salida,p.id,null::bigint,null::numeric,null::text
 from active a join public.pagos p on p.property_id=p_property_id and p.reserva_id=a.id
 where lower(trim(p.estado)) in ('confirmado','approved') and p.monto>coalesce(p.refunded_amount,0)
 and (p.created_at at time zone p_timezone)::date=p_date
 and not exists(select 1 from public.hotel_finance_documents d where d.property_id=p_property_id and d.reservation_id=a.id and d.payment_id=p.id and d.document_type='receipt' and d.status in ('issued','paid','partial'))
 union all
 select 'checkout_room_folio_balance',d.id,d.numero_reserva,d.fecha_entrada,d.room_due,null::bigint,d.room_id,d.balance,d.moneda
 from due_rooms d where d.balance>0.01 and not d.currency_mismatch
 union all
 select 'checkout_folio_currency_review',d.id,d.numero_reserva,d.fecha_entrada,d.room_due,null::bigint,d.room_id,null::numeric,null::text
 from due_rooms d where d.currency_mismatch
 union all
 select 'payment_status_checkout_discrepancy',a.id,a.numero_reserva,a.fecha_entrada,a.fecha_salida,p.id,null::bigint,null::numeric,null::text
 from active a join public.pagos p on p.property_id=p_property_id and p.reserva_id=a.id
 where p.monto>coalesce(p.refunded_amount,0)
 and lower(coalesce(p.estado,'')) not in ('void','anulado','anulada','cancelado','cancelada','cancelled','rejected','rechazado','rechazada')
 and coalesce(lower(trim(p.estado)),'') not in ('confirmado','approved')
), counts as (select kind,count(*) n from issues group by kind)
select jsonb_build_object('review_date',p_date,'source','current_state','counts',coalesce((select jsonb_object_agg(kind,n) from counts),'{}'::jsonb),'issues',coalesce((select jsonb_agg(to_jsonb(i) order by i.kind,i.reservation_id,i.payment_id,i.room_id) from (select * from issues order by kind,reservation_id,payment_id,room_id limit 250) i),'[]'::jsonb),'truncated',(select count(*)>250 from issues),'financial_day_closed',false,'advisory_only',true) into v_result;
 return v_result;
end $fn$;
create or replace function private.hl_night_audit_record_core(p_property_id uuid,p_date date,p_mode text,p_actor uuid)
returns jsonb language plpgsql set search_path='' as $fn$
declare v_snapshot jsonb; v_row public.hotel_night_audit_runs%rowtype;
begin
 if p_mode is null or p_mode not in ('manual','assisted','automatic') or (p_mode='automatic') is distinct from (p_actor is null) or p_date is null or p_date>=private.hl_night_audit_local_date(p_property_id) then
  raise exception using errcode='22023',message='Sólo se puede registrar la revisión de un día calendario local anterior.';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_night_audit:'||p_property_id::text||':'||p_date::text,0));
 select * into v_row from public.hotel_night_audit_runs where property_id=p_property_id and audit_date=p_date;
 if found then return jsonb_build_object('status','review_recorded','already_recorded',true,'financial_day_closed',false,'review',to_jsonb(v_row));end if;
 v_snapshot:=private.hl_night_audit_review_core(p_property_id,p_date);
 if coalesce((v_snapshot->'issue_counts'->>'arrival_pending')::bigint,0)>0
 or coalesce((v_snapshot->'issue_counts'->>'departure_pending')::bigint,0)>0
 or coalesce((v_snapshot->>'open_cash_sessions')::bigint,0)>0
 or coalesce((v_snapshot->>'unassigned_reservations')::bigint,0)>0 then
 return jsonb_build_object('status','review_pending','financial_day_closed',false,'preview',v_snapshot);
 end if;
 insert into public.hotel_night_audit_runs(property_id,audit_date,actor_id,mode,snapshot)
 values(p_property_id,p_date,p_actor,p_mode,v_snapshot) returning * into v_row;
 return jsonb_build_object('status','review_recorded','already_recorded',false,'financial_day_closed',false,'review',to_jsonb(v_row));
end $fn$;
create or replace function private.hl_night_audit_phase_core(p_property_id uuid,p_phase text,p_date date,p_mode text,p_actor uuid)
returns jsonb language plpgsql set search_path='' as $fn$
declare v_local date; v_row private.hl_night_audit_phase_attempts%rowtype; v_pre private.hl_night_audit_phase_attempts%rowtype; v_review private.hl_night_audit_phase_attempts%rowtype; v_payload jsonb; v_status text; v_attempt integer; v_has_previous boolean;
begin
 if p_mode is null or p_mode not in ('manual','automatic') or (p_mode='automatic') is distinct from (p_actor is null) then raise exception using errcode='22023',message='Actor de ejecución inválido.';end if;
 v_local:=private.hl_night_audit_local_date(p_property_id);
 if p_phase is null or p_date is null or p_phase not in ('preventive','review','summary') or (p_phase='preventive' and p_date<>v_local) or (p_phase<>'preventive' and p_date>=v_local) then
  raise exception using errcode='22023',message='Fase o fecha de auditoría inválida.';
 end if;
 -- All phases of one hotel/day serialize, including summary source reads.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_audit_phase:'||p_property_id::text||':'||p_date::text,0));
 select * into v_row from private.hl_night_audit_phase_attempts where property_id=p_property_id and audit_date=p_date and phase=p_phase order by attempt_no desc limit 1;
 v_has_previous:=found; v_attempt:=coalesce(v_row.attempt_no,0)+1;
 if p_phase='preventive' and v_has_previous and v_row.status='recorded' then
  return jsonb_build_object('attempt',to_jsonb(v_row),'already_recorded',true,'financial_day_closed',false);
 end if;
 begin
  if p_phase='preventive' then
   v_payload:=private.hl_night_audit_preventive_core(p_property_id,p_date);
   v_status:='recorded';
  elsif p_phase='review' then
   v_payload:=private.hl_night_audit_record_core(p_property_id,p_date,p_mode,p_actor);
   v_status:=case v_payload->>'status' when 'review_recorded' then 'recorded' when 'review_pending' then 'pending' else 'failed' end;
  else
   select * into v_pre from private.hl_night_audit_phase_attempts where property_id=p_property_id and audit_date=p_date and phase='preventive' order by attempt_no desc limit 1;
   select * into v_review from private.hl_night_audit_phase_attempts where property_id=p_property_id and audit_date=p_date and phase='review' order by attempt_no desc limit 1;
   v_payload:=jsonb_build_object('report_date',p_date,'preventive_status',coalesce(v_pre.status,'not_recorded'),'preventive_attempt',v_pre.attempt_no,'preventive_counts',case when v_pre.status='recorded' then v_pre.payload->'counts' end,
    'review_status',coalesce(v_review.status,'not_recorded'),'review_attempt',v_review.attempt_no,
    'review_counts',case when v_review.status='pending' then v_review.payload->'preview'->'issue_counts' when v_review.status='recorded' then v_review.payload->'review'->'snapshot'->'issue_counts' end,
    'financial_day_closed',false,'financial_closure_status','not_verified','source','persisted_phase_attempts');
   v_status:=case when v_pre.status='recorded' and v_review.status='recorded' then 'recorded' else 'pending' end;
  end if;
  if v_payload is null or jsonb_typeof(v_payload)<>'object' then raise exception using errcode='22023',message='Resultado de auditoría inválido.';end if;
 exception when others then
  -- Roll back work of this subtransaction; never expose raw SQL messages or sensitive data.
  v_payload:=jsonb_build_object('error_code',sqlstate,'financial_day_closed',false); v_status:='failed';
 end;
 -- Identical summaries return their prior attempt. Review pending may be retried after resolving issues.
 if v_has_previous and v_status<>'failed' and v_row.status=v_status and
 (v_row.payload=v_payload or (p_phase='review' and v_status='recorded' and v_row.payload->'review'=v_payload->'review')) then
  return jsonb_build_object('attempt',to_jsonb(v_row),'already_recorded',true,'financial_day_closed',false);
 end if;
 insert into private.hl_night_audit_phase_attempts(property_id,audit_date,phase,attempt_no,actor_id,execution_mode,status,payload)
 values(p_property_id,p_date,p_phase,v_attempt,p_actor,p_mode,v_status,v_payload) returning * into v_row;
 return jsonb_build_object('attempt',to_jsonb(v_row),'already_recorded',false,'financial_day_closed',false);
end $fn$;
create or replace function public.hl_night_audit_preview(p_property_id uuid,p_date date) returns jsonb language plpgsql stable security definer set search_path='' as $fn$ begin if p_property_id is null or auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']::text[]),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then raise exception using errcode='42501',message='No tenés permisos para acceder a la auditoría.';end if; return private.hl_night_audit_review_core(p_property_id,p_date); end $fn$;
create or replace function public.hl_night_audit_preventive_preview(p_property_id uuid,p_date date) returns jsonb language plpgsql stable security definer set search_path='' as $fn$ begin if p_property_id is null or auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']::text[]),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then raise exception using errcode='42501',message='No tenés permisos para acceder a la auditoría.';end if; return private.hl_night_audit_preventive_core(p_property_id,p_date); end $fn$;
create or replace function public.hl_night_audit_record_review(p_property_id uuid,p_date date,p_mode text default 'manual') returns jsonb language plpgsql  security definer set search_path='' as $fn$ begin if p_property_id is null or auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']::text[]),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then raise exception using errcode='42501',message='No tenés permisos para acceder a la auditoría.';end if; if p_mode is null or p_mode not in ('manual','assisted') then raise exception using errcode='22023',message='Modo inválido.';end if;return private.hl_night_audit_record_core(p_property_id,p_date,p_mode,auth.uid()); end $fn$;
create or replace function public.hl_night_audit_run_phase(p_property_id uuid,p_phase text,p_date date) returns jsonb language plpgsql  security definer set search_path='' as $fn$ begin if p_property_id is null or auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']::text[]),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then raise exception using errcode='42501',message='No tenés permisos para acceder a la auditoría.';end if; return private.hl_night_audit_phase_core(p_property_id,p_phase,p_date,'manual',auth.uid()); end $fn$;
create or replace function private.hl_night_audit_scheduled_date(p_phase text,p_start date,p_zone text,p_run_at time,p_at timestamptz) returns date language plpgsql stable set search_path='' as $fn$
declare v_local timestamp;
begin
 if p_phase in ('preventive','summary') then return private.hl_night_audit_phase_window(p_phase,true,p_start,p_zone,p_run_at,p_at);end if;
 if p_phase is distinct from 'review' or p_start is null or p_zone is null or p_run_at is null or p_at is null or p_run_at<time '00:00' or p_run_at>=time '06:00' or not exists(select 1 from pg_catalog.pg_timezone_names where name=p_zone) then raise exception using errcode='22023',message='Configuración de revisión inválida.';end if;
 v_local:=p_at at time zone p_zone;
 if v_local::time>=p_run_at and v_local::date-1>=p_start then return v_local::date-1;end if;
 return null;
end $fn$;
-- Service-only commercial eligibility: same current Base contract, without requiring a user session.
-- Unsupported historical plan codes fail closed until their contract is validated.
create or replace function private.hl_night_audit_system_allowed(p_property_id uuid)
returns boolean language plpgsql stable set search_path='' as $fn$
declare v_subscription public.hotel_subscriptions%rowtype;
begin
 if p_property_id is null or not exists(select 1 from public.properties where id=p_property_id) or not exists(select 1 from public.hotel_module_catalog where module_code='finance' and active) then return false;end if;
 select * into v_subscription from public.hotel_subscriptions where property_id=p_property_id order by created_at desc,id desc limit 1;
 if not found then return true;end if;
 return coalesce(v_subscription.plan_code='base' and (v_subscription.status='active' or (v_subscription.status='trialing' and v_subscription.trial_ends_at>now()) or (v_subscription.status='grace' and v_subscription.grace_ends_at>now())),false);
end $fn$;
create or replace function private.hl_night_audit_tick(p_at timestamptz default now()) returns jsonb language plpgsql set search_path='' as $fn$
declare s private.hl_night_audit_schedule%rowtype; v_zone text; v_phase text; v_date date; v_time time; v_last private.hl_night_audit_phase_attempts%rowtype; v_count integer; v_result jsonb; v_log jsonb:='[]'::jsonb; v_property_log jsonb;
begin
 if p_at is null then raise exception using errcode='22023',message='Instante inválido.';end if;
 for s in select * from private.hl_night_audit_schedule where enabled order by last_tick_at nulls first,property_id limit 20 for update skip locked loop
  update private.hl_night_audit_schedule set last_tick_at=p_at,last_error_code=null where property_id=s.property_id;
  v_property_log:='[]'::jsonb;
  begin
   if not private.hl_night_audit_system_allowed(s.property_id) then continue;end if;
   select coalesce(nullif(settings->'preferences'->>'timezone',''),'America/Argentina/Buenos_Aires') into v_zone from public.property_settings where property_id=s.property_id;
   v_zone:=coalesce(v_zone,'America/Argentina/Buenos_Aires');
   foreach v_phase in array array['preventive','review','summary'] loop
    v_time:=case v_phase when 'preventive' then s.preventive_at when 'review' then s.review_at else s.summary_at end;
    v_date:=private.hl_night_audit_scheduled_date(v_phase,s.start_date,v_zone,v_time,p_at);
    if v_date is null then continue;end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_audit_phase:'||s.property_id::text||':'||v_date::text,0));
    select * into v_last from private.hl_night_audit_phase_attempts where property_id=s.property_id and audit_date=v_date and phase=v_phase order by attempt_no desc limit 1;
    if found and v_last.status='recorded' then continue;end if;
    select count(*) into v_count from private.hl_night_audit_phase_attempts where property_id=s.property_id and audit_date=v_date and phase=v_phase and execution_mode='automatic';
    if v_count>=3 or (v_count>0 and v_last.status='pending') or (v_count>0 and v_last.captured_at>p_at-interval '15 minutes') then continue;end if;
    v_result:=private.hl_night_audit_phase_core(s.property_id,v_phase,v_date,'automatic',null);
    v_property_log:=v_property_log||jsonb_build_array(jsonb_build_object('property_id',s.property_id,'phase',v_phase,'date',v_date,'status',v_result->'attempt'->>'status','already_recorded',v_result->'already_recorded'));
   end loop;
   v_log:=v_log||v_property_log;
  exception when others then
   update private.hl_night_audit_schedule set last_error_code=sqlstate where property_id=s.property_id;
   v_log:=v_log||jsonb_build_array(jsonb_build_object('property_id',s.property_id,'status','failed','error_code',sqlstate));end;
 end loop;
 return jsonb_build_object('runs',v_log,'financial_day_closed',false);
end $fn$;
revoke all on function private.hl_night_audit_review_core(uuid,date),private.hl_night_audit_preventive_core(uuid,date),private.hl_night_audit_record_core(uuid,date,text,uuid),private.hl_night_audit_phase_core(uuid,text,date,text,uuid),private.hl_night_audit_scheduled_date(text,date,text,time,timestamptz),private.hl_night_audit_tick(timestamptz),private.hl_night_audit_system_allowed(uuid) from public,anon,authenticated,service_role;
revoke all on function public.hl_night_audit_preview(uuid,date),public.hl_night_audit_preventive_preview(uuid,date),public.hl_night_audit_record_review(uuid,date,text),public.hl_night_audit_run_phase(uuid,text,date) from public,anon,authenticated;
grant execute on function public.hl_night_audit_preview(uuid,date),public.hl_night_audit_preventive_preview(uuid,date),public.hl_night_audit_record_review(uuid,date,text),public.hl_night_audit_run_phase(uuid,text,date) to authenticated;


-- schedule-settings
-- Candidate after scheduler overlay. Persist configuration only; no cron registration.
-- No historical backfill: enabling starts with the property's current local calendar date.
create or replace function public.hl_night_audit_schedule_settings(p_property_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare v_config private.hl_night_audit_schedule%rowtype;
begin
 if p_property_id is null or auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager']::text[]),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then raise exception using errcode='42501',message='No tenés permisos para configurar la auditoría.';end if;
 select * into v_config from private.hl_night_audit_schedule where property_id=p_property_id;
 return jsonb_build_object('property_id',p_property_id,'configured',found,'enabled',coalesce(v_config.enabled,false),'start_date',v_config.start_date,'preventive_at',coalesce(v_config.preventive_at,time '22:00'),'review_at',coalesce(v_config.review_at,time '02:00'),'summary_at',coalesce(v_config.summary_at,time '08:00'),'last_tick_at',v_config.last_tick_at,'last_error_code',v_config.last_error_code,'scheduler_live_verified',false,'financial_closure_enabled',false);
end $fn$;
create or replace function public.hl_night_audit_save_schedule(p_property_id uuid,p_enabled boolean,p_preventive_at time,p_review_at time,p_summary_at time)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare v_day date;
begin
 if p_property_id is null or auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager']::text[]),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then raise exception using errcode='42501',message='No tenés permisos para configurar la auditoría.';end if;
 if p_enabled is null or p_preventive_at is null or p_review_at is null or p_summary_at is null or p_preventive_at<time '12:00' or p_preventive_at>=time '24:00' or p_review_at<time '00:00' or p_review_at>=time '06:00' or p_summary_at<time '06:00' or p_summary_at>=time '24:00' then raise exception using errcode='22023',message='Revisá los horarios de la auditoría.';end if;
 -- Activation stays unavailable until a release explicitly verifies the deployed scheduler.
 if p_enabled then raise exception using errcode='55000',message='La ejecución automática todavía no está habilitada.';end if;
 v_day:=private.hl_night_audit_local_date(p_property_id);
 insert into private.hl_night_audit_schedule as current_schedule(property_id,enabled,start_date,preventive_at,review_at,summary_at,changed_by)
 values(p_property_id,p_enabled,v_day,p_preventive_at,p_review_at,p_summary_at,auth.uid())
 on conflict(property_id) do update set enabled=excluded.enabled,preventive_at=excluded.preventive_at,review_at=excluded.review_at,summary_at=excluded.summary_at,changed_by=excluded.changed_by,changed_at=clock_timestamp();
 return public.hl_night_audit_schedule_settings(p_property_id);
end $fn$;
revoke all on function public.hl_night_audit_schedule_settings(uuid),public.hl_night_audit_save_schedule(uuid,boolean,time,time,time) from public,anon,authenticated;
grant execute on function public.hl_night_audit_schedule_settings(uuid),public.hl_night_audit_save_schedule(uuid,boolean,time,time,time) to authenticated;


-- digest
-- Candidate after scheduler; read-only, bounded, no guest identity or payment detail.
create or replace function public.hl_night_audit_digest(p_property_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare d date; v_rows jsonb;
begin
 if p_property_id is null or auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']::text[]),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then
  raise exception using errcode='42501',message='No tenés permisos para consultar la auditoría.';
 end if;
 d:=private.hl_night_audit_local_date(p_property_id);
 select coalesce(jsonb_agg(jsonb_build_object('audit_date',a.audit_date,'phase',a.phase,'status',a.status,'attempt_no',a.attempt_no,'captured_at',a.captured_at,'execution_mode',a.execution_mode,
 'counts',case when a.phase='preventive' and a.status='recorded' then a.payload->'counts' when a.phase='review' and a.status='pending' then a.payload->'preview'->'issue_counts' when a.phase='review' and a.status='recorded' then a.payload->'review'->'snapshot'->'issue_counts' else null end,
 'open_cash_sessions',case when a.phase='review' then coalesce(a.payload->'preview'->'open_cash_sessions',a.payload->'review'->'snapshot'->'open_cash_sessions') end,
 'unassigned_reservations',case when a.phase='review' then coalesce(a.payload->'preview'->'unassigned_reservations',a.payload->'review'->'snapshot'->'unassigned_reservations') end) order by a.audit_date desc,a.phase),'[]'::jsonb)
 into v_rows from (select distinct on(audit_date,phase) * from private.hl_night_audit_phase_attempts where property_id=p_property_id and audit_date in(d,d-1) order by audit_date,phase,attempt_no desc)a;
 return jsonb_build_object('property_id',p_property_id,'local_date',d,'rows',v_rows,'financial_closure_verified',false);
end $fn$;
revoke all on function public.hl_night_audit_digest(uuid) from public,anon,authenticated;
grant execute on function public.hl_night_audit_digest(uuid) to authenticated;

-- Hard release gate: schedules may be saved but cannot be enabled in this version.
alter table private.hl_night_audit_schedule add constraint night_audit_manual_release_only check (enabled = false);
