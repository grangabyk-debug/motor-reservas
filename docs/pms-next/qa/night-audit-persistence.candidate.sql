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
