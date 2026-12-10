-- Convert only room-only, valid quotes via the canonical reservation RPC in one transaction.
create or replace function public.hl_convert_starter_quote_atomic(p_quote_id uuid,p_reservation jsonb)
returns public.reservas language plpgsql security invoker set search_path=public,private,pg_temp as $$
declare q public.hotel_group_quotes%rowtype; g public.hotel_groups%rowtype; r public.reservas%rowtype;
 pid uuid; d jsonb; lines jsonb:='[]'::jsonb; total_rate numeric:=0; nightly numeric; n integer; net numeric; expected_count integer; actual_count integer;
begin
 pid:=nullif(p_reservation->>'property_id','')::uuid;
 if auth.uid() is null or not private.user_has_property_role(pid,array['owner','manager','reception','admin','revenue','night_audit']) then raise exception 'No tenés permisos para convertir este presupuesto.' using errcode='42501'; end if;
 select * into q from public.hotel_group_quotes where id=p_quote_id and property_id=pid for update;
 if not found then raise exception 'Presupuesto no encontrado.'; end if;
 select * into g from public.hotel_groups where id=q.group_id and property_id=pid for update;
 if not found then raise exception 'Grupo no encontrado.'; end if;
 if q.status not in ('draft','sent') or (q.valid_until is not null and q.valid_until<current_date) then raise exception 'El presupuesto ya no está vigente o fue procesado.'; end if;
 if exists(select 1 from public.reservas where property_id=pid and group_id=q.group_id and estado<>'cancelada') then raise exception 'El presupuesto ya fue convertido en reserva.'; end if;
 if (p_reservation->>'fecha_entrada')::date is distinct from g.arrival_date or (p_reservation->>'fecha_salida')::date is distinct from g.departure_date or p_reservation->>'moneda' is distinct from q.currency or (p_reservation->>'cantidad_huespedes')::int is distinct from g.estimated_pax then raise exception 'Las fechas, moneda y huéspedes deben coincidir con el presupuesto. Si cambiaron, generá uno nuevo.'; end if;
 n:=g.departure_date-g.arrival_date;if n<1 then raise exception 'Estadía inválida.'; end if;
 if exists(select 1 from public.hotel_group_quote_lines where quote_id=q.id and property_id=pid and category<>'room') then raise exception 'Este presupuesto contiene conceptos adicionales. Generá una cotización de alojamiento para convertirlo.'; end if;
 if coalesce((p_reservation->>'descuento_importe')::numeric,0)>0 then raise exception 'Para cambiar el precio del presupuesto, generá uno nuevo.'; end if;
 select coalesce(sum(quantity),0)::int into expected_count from public.hotel_group_quote_lines where quote_id=q.id and property_id=pid and category='room';
 actual_count:=jsonb_array_length(coalesce(p_reservation->'habitaciones_detalle','[]'::jsonb));
 if expected_count<1 or expected_count<>actual_count then raise exception 'La cantidad de habitaciones no coincide con el presupuesto.'; end if;
 if exists(select 1 from (select coalesce(nullif(metadata->>'room_type',''),description) as typ,sum(quantity) as qty from public.hotel_group_quote_lines where quote_id=q.id and property_id=pid and category='room' group by 1) a full join (select x->>'categoria_vendida' as typ,count(*) as qty from jsonb_array_elements(p_reservation->'habitaciones_detalle') x group by 1) b using(typ) where a.qty is distinct from b.qty) then raise exception 'Las categorías de habitación no coinciden con el presupuesto.'; end if;
 for d in select value from jsonb_array_elements(p_reservation->'habitaciones_detalle') loop
  select sum((metadata->>'nightly_rate')::numeric*quantity)/nullif(sum(quantity),0) into nightly from public.hotel_group_quote_lines where quote_id=q.id and property_id=pid and category='room' and coalesce(nullif(metadata->>'room_type',''),description)=d->>'categoria_vendida';
  if nightly is null or nightly<0 then raise exception 'El precio original no puede verificarse. Generá un presupuesto nuevo.'; end if;
  total_rate:=total_rate+nightly;
  lines:=lines||jsonb_build_array(d||jsonb_build_object('tarifa_noche',nightly,'tarifa_fuente','manual','tarifa_manual',true));
 end loop;
 net:=total_rate*n;
 select * into r from public.hl_create_reservation_atomic(p_reservation||jsonb_build_object('group_id',q.group_id,'habitaciones_detalle',lines,'tarifa_noche',total_rate,'subtotal',net,'precio_sin_impuestos_nacionales',net,'precio_total',q.total,'codigo_canal',q.quote_number,'canal_reserva','Directa · Presupuesto'),'[]'::jsonb);
 if abs(r.precio_total-q.total)>.01 or r.moneda is distinct from q.currency then raise exception 'El precio final ya no coincide con el presupuesto. No se creó la reserva; revisá los impuestos o generá un presupuesto nuevo.'; end if;
 update public.hotel_group_quotes set status='accepted',accepted_at=now(),updated_at=now() where id=q.id and property_id=pid;
 update public.hotel_groups set status='confirmed',sales_stage='confirmed',updated_at=now() where id=q.group_id and property_id=pid;
 update public.hotel_group_inventory_blocks set status='released',updated_at=now() where group_id=q.group_id and property_id=pid and status<>'released';
 return r;
end;$$;
revoke all on function public.hl_convert_starter_quote_atomic(uuid,jsonb) from public,anon;
grant execute on function public.hl_convert_starter_quote_atomic(uuid,jsonb) to authenticated;
