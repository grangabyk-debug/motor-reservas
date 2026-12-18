-- Read only the calendar fields needed for setup. Preserve property RLS.
create or replace function public.hl_setup_calendar(p_property uuid, p_start date)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  with nights as (
    select habitacion_id, price, stop_sell, stay_date - p_start as n,
      md5(jsonb_build_array(id,season_name,min_stay,max_stay,closed_to_arrival,closed_to_departure,notes)::text) as revision
    from public.hotel_rate_calendar
    where property_id = p_property and stay_date >= p_start and stay_date < p_start + 365
  ), batches as (
    select habitacion_id,price,stop_sell,array_agg(n order by n) as offsets,
      md5(string_agg(revision,'' order by n)) as revision
    from nights group by habitacion_id,price,stop_sell
  )
  select coalesce(jsonb_agg(jsonb_build_array(habitacion_id,price,stop_sell,offsets,revision)
    order by habitacion_id,price,stop_sell),'[]'::jsonb) from batches;
$$;
revoke all on function public.hl_setup_calendar(uuid,date) from public,anon;
grant execute on function public.hl_setup_calendar(uuid,date) to authenticated;
