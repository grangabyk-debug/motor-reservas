-- Preview candidate only. Generate tracked migration before approved production release.
create or replace function public.hl_create_reservation_with_products_v2(
 p_reservation jsonb,p_batch_id uuid,p_lines jsonb,p_expected_extra_total numeric
) returns public.reservas
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp
as $$
declare r public.reservas; f uuid; v_before numeric; v_property uuid;
begin
 if auth.uid() is null or p_reservation is null or jsonb_typeof(p_reservation) is distinct from 'object' then raise exception 'Solicitud inválida'; end if;
 v_property:=(p_reservation->>'property_id')::uuid;
 if v_property is null or (p_reservation->>'user_id')::uuid is distinct from auth.uid() then raise exception 'No autorizado'; end if;
 if jsonb_typeof(p_reservation->'habitaciones_ids') is distinct from 'array' or jsonb_array_length(p_reservation->'habitaciones_ids')<>1 or coalesce(p_reservation->>'estado','') not in ('confirmada','pendiente') then raise exception 'Los extras iniciales requieren una reserva individual confirmada o pendiente'; end if;
 if coalesce(p_reservation->'servicios','[]'::jsonb)<>'[]'::jsonb or p_batch_id is null or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 30 or p_expected_extra_total is null or p_expected_extra_total<=0 then raise exception 'Selección de extras inválida';end if;
 -- Existing atomic creation and product routine share this transaction and RLS context.
 r:=public.hl_create_reservation_atomic(p_reservation,'[]'::jsonb);
 v_before:=r.precio_total;
 select id into f from public.hotel_folios where property_id=v_property and reservation_id=r.id and folio_type='room' and room_id=r.habitacion_id and status='open' order by sort_order,id limit 1;
 if f is null then raise exception 'No se encontró el folio de la habitación'; end if;
 perform public.hl_add_folio_products_v2(f,p_batch_id,p_lines,p_expected_extra_total,'Agregado al crear la reserva');
 select * into strict r from public.reservas where id=r.id and property_id=v_property;
 if abs(r.precio_total-v_before-p_expected_extra_total)>.009 then raise exception 'El total de la reserva y los extras no concilia';end if;
 return r;
end $$;
revoke all on function public.hl_create_reservation_with_products_v2(jsonb,uuid,jsonb,numeric) from public,anon,authenticated;
grant execute on function public.hl_create_reservation_with_products_v2(jsonb,uuid,jsonb,numeric) to authenticated;
notify pgrst,'reload schema';
