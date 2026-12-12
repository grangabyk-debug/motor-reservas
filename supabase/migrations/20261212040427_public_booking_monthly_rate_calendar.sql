CREATE OR REPLACE FUNCTION public.hl_public_booking_calendar(p_slug text, p_month date, p_guests integer DEFAULT 2, p_nights integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare cfg jsonb; result jsonb; day date; first_day date; last_day date; earliest date; latest date; length integer; availability jsonb; entries jsonb:='[]'::jsonb; options jsonb; currency text;
begin
 if p_month is null or p_guests is null or p_guests not between 1 and 20 or p_nights is null or p_nights not between 1 and 30 then raise exception 'Consulta de calendario inválida';end if;
 cfg:=public.hl_public_booking_config(p_slug);
 earliest:=current_date+coalesce((cfg->>'min_advance_days')::integer,0);
 latest:=current_date+coalesce((cfg->>'max_advance_days')::integer,365);
 length:=greatest(p_nights,coalesce((cfg->>'min_nights')::integer,1));
 if length>30 then raise exception 'La estadía mínima supera el alcance del calendario';end if;
 first_day:=date_trunc('month',p_month)::date;
 last_day:=(first_day+interval '1 month - 1 day')::date;
 if last_day<earliest or first_day>latest then return jsonb_build_object('days','[]'::jsonb,'earliest',earliest,'latest',latest,'nights',length,'currency',cfg->>'currency');end if;
 currency:=cfg->>'currency';
 for day in select d::date from generate_series(greatest(first_day,earliest)::timestamp,least(last_day,latest)::timestamp,interval '1 day') d loop
   availability:=public.hl_public_booking_availability(p_slug,day,day+length,p_guests);
   currency:=coalesce(availability->>'currency',currency);
   select coalesce(jsonb_agg(jsonb_build_object('type',x.type,'price',x.price,'total',x.total,'limited',x.upper_count<=2) order by x.price,x.type),'[]'::jsonb) into options
   from (select a->>'type' as type,min((a->>'final_price')::numeric) as price,min((a->>'total')::numeric) as total,sum((a->>'available_count')::integer) as upper_count from jsonb_array_elements(availability->'rooms') a group by a->>'type') x;
   entries:=entries||jsonb_build_array(jsonb_build_object('date',day,'options',options));
 end loop;
 return jsonb_build_object('days',entries,'earliest',earliest,'latest',latest,'nights',length,'currency',currency);
end;
$function$;
revoke all on function public.hl_public_booking_calendar(text,date,integer,integer) from public,anon,authenticated;
grant execute on function public.hl_public_booking_calendar(text,date,integer,integer) to anon,authenticated;
notify pgrst,'reload schema';
