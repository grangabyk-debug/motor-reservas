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
