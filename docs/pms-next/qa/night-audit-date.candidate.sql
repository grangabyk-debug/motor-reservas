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
