-- Two independent records and folios, committed in a single transaction.
create function public.hl_create_consecutive_stays(first_stay jsonb, second_stay jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a public.reservas; b public.reservas; ref text:=gen_random_uuid()::text; item jsonb; k text;
begin
 if auth.uid() is null or first_stay is null or second_stay is null then raise exception 'Sesión inválida';end if;
 foreach k in array array['property_id','user_id','moneda','nombre_huesped','cantidad_huespedes','canal_reserva','cancellation_policy_id','estado'] loop
  if nullif(first_stay->>k,'') is null or first_stay->>k is distinct from second_stay->>k then raise exception 'Revisá los datos comunes de los dos tramos.';end if;
 end loop;
 if (first_stay->>'user_id')::uuid is distinct from auth.uid() or (first_stay->>'fecha_salida')::date is distinct from (second_stay->>'fecha_entrada')::date or first_stay->>'habitacion_id' is not distinct from second_stay->>'habitacion_id' then raise exception 'Revisá la fecha de cambio y las habitaciones.';end if;
 foreach item in array array[first_stay,second_stay] loop
  if jsonb_array_length(item->'habitaciones_ids') is distinct from 1 or jsonb_array_length(item->'habitaciones_detalle') is distinct from 1 or item->>'habitacion_id' is distinct from item->'habitaciones_ids'->>0 or item->'habitaciones_detalle'->0->>'habitacion_id' is distinct from item->>'habitacion_id' or (item->>'fecha_salida')::date <= (item->>'fecha_entrada')::date then raise exception 'Cada tramo requiere una habitación y fechas válidas.';end if;
 end loop;
 a:=public.hl_create_reservation_atomic(first_stay||jsonb_build_object('notas',concat_ws(E'\n',first_stay->>'notas','Estadía '||ref||' · 1/2 · Cambio el '||(first_stay->>'fecha_salida')||' a '||(second_stay#>>'{habitaciones_detalle,0,nombre}'))),'[]'::jsonb);
 b:=public.hl_create_reservation_atomic(second_stay||jsonb_build_object('notas',concat_ws(E'\n',second_stay->>'notas','Estadía '||ref||' · 2/2 · Desde reserva '||a.id::text)),'[]'::jsonb);
 if a.id is null or b.id is null or a.id=b.id or a.property_id is distinct from b.property_id or a.fecha_salida is distinct from b.fecha_entrada then raise exception 'No se pudieron registrar ambos tramos.';end if;
 return jsonb_build_object('id',a.id,'second_id',b.id,'reference',ref);
end $$;
revoke all on function public.hl_create_consecutive_stays(jsonb,jsonb) from public,anon;
grant execute on function public.hl_create_consecutive_stays(jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';