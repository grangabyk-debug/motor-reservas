-- Candidate scheduling primitive. Does not enable cron, close dates or write financial records.
-- Business date for night audit is independent of the reservation/check-out cutoff.
-- The first review date must be explicitly selected; never backfill existing history silently.
create or replace function private.hl_night_audit_due_date(
 p_start_date date,p_last_closed_date date,p_timezone text,p_run_at time without time zone,p_at timestamptz
) returns date language plpgsql stable set search_path='' as $fn$
declare v_local timestamp; v_candidate date;
begin
 if p_start_date is null or p_timezone is null or p_run_at is null or p_at is null then return null; end if;
 if p_run_at<time '00:00' or p_run_at>=time '06:00' then
  raise exception using errcode='22023',message='El horario automático debe estar entre las 00:00 y las 05:59.';
 end if;
 if not exists(select 1 from pg_catalog.pg_timezone_names where name=p_timezone) then
  raise exception using errcode='22023',message='Zona horaria inválida.';
 end if;
 v_local:=p_at at time zone p_timezone;
 v_candidate:=greatest(p_start_date,coalesce(p_last_closed_date+1,p_start_date));
 if v_candidate+1+p_run_at<=v_local then return v_candidate; end if;
 return null;
end $fn$;
revoke all on function private.hl_night_audit_due_date(date,date,text,time without time zone,timestamptz) from public,anon,authenticated;
