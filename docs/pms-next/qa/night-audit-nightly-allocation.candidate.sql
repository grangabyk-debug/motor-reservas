-- Candidate: allocate a folio's stored net, tax and gross to exact historical nightly rates.
-- Does not reprice, post accounting, or change existing folios. Reject unknown/ambiguous data.
create or replace function private.hl_night_audit_nightly_allocation(p_rates jsonb,p_start date,p_end date,p_net numeric,p_tax numeric,p_total numeric)
returns jsonb language plpgsql immutable set search_path='' as $fn$
declare n int; v_rate_total numeric; v_count int; v_days int; v_result jsonb;
begin
 if p_start is null or p_end is null or p_end<=p_start or p_end-p_start>3660 or p_net is null or p_tax is null or p_total is null
 or p_net<0 or p_tax<0 or p_total<0 or abs(p_total-p_net-p_tax)>0.005 or round(p_net,2)+round(p_tax,2)<>round(p_total,2) then
  raise exception using errcode='22023',message='Importes o fechas de alojamiento no conciliados.';
 end if;
 n:=p_end-p_start;
 if jsonb_typeof(p_rates) is distinct from 'array' or jsonb_array_length(p_rates)<>n then raise exception using errcode='22023',message='No hay un desglose por noche completo.';end if;
 if exists(select 1 from jsonb_array_elements(p_rates)x where jsonb_typeof(x)<>'object' or coalesce(x->>'fecha','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or jsonb_typeof(x->'tarifa_neta') is distinct from 'number' or coalesce(x->>'fuente','') not in ('manual','calendar_room','calendar_sold_category','base_room_fallback','single_night_folio') or (x->>'tarifa_neta')::numeric<0) then
  raise exception using errcode='22023',message='Tarifa histórica incompleta o estimada.';
 end if;
 select count(*),count(distinct fecha),sum(tarifa_neta) into v_count,v_days,v_rate_total from jsonb_to_recordset(p_rates) as x(fecha date,tarifa_neta numeric);
 if v_count<>n or v_days<>n or exists(select 1 from jsonb_to_recordset(p_rates) as x(fecha date) where fecha<p_start or fecha>=p_end) or abs(v_rate_total-p_net)>0.01 or (v_rate_total=0 and round(p_total,2)<>0) then
  raise exception using errcode='22023',message='Las noches registradas no concilian con el folio.';
 end if;
 with nights as(select fecha,tarifa_neta,sum(tarifa_neta) over(order by fecha) cum from jsonb_to_recordset(p_rates) as x(fecha date,tarifa_neta numeric)),amounts as(
 select fecha,case when v_rate_total=0 then 0 else round(round(p_net,2)*cum/v_rate_total,2)-round(round(p_net,2)*(cum-tarifa_neta)/v_rate_total,2) end net,
 case when v_rate_total=0 then 0 else round(round(p_tax,2)*cum/v_rate_total,2)-round(round(p_tax,2)*(cum-tarifa_neta)/v_rate_total,2) end tax from nights)
 select jsonb_agg(jsonb_build_object('service_date',fecha,'net',net,'tax',tax,'gross',net+tax) order by fecha) into v_result from amounts;
 return v_result;
end $fn$;
revoke all on function private.hl_night_audit_nightly_allocation(jsonb,date,date,numeric,numeric,numeric) from public,anon,authenticated,service_role;
