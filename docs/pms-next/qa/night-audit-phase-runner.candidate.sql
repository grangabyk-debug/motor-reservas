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
