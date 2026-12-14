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
