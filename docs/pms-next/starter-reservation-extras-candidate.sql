-- Candidate only: requires full staging validation with real triggers before migration.
create function public.hl_create_starter_reservation_with_extras(p_reservation jsonb,p_extras jsonb)
returns public.reservas language plpgsql security invoker set search_path='' as $$
declare pid uuid; r public.reservas%rowtype; c public.hotel_charge_catalog%rowtype; x jsonb; qty integer; nights integer; n integer; amount numeric; net numeric:=0; vat numeric; items jsonb:='[]'::jsonb; seen uuid[]:='{}'; folio uuid; cfg jsonb; expected numeric; unit_price numeric;
begin
 pid:=(p_reservation->>'property_id')::uuid;
 if auth.uid() is null or not private.user_has_property_role(pid,array['owner','manager','reception','admin','revenue','night_audit']) then raise exception 'No autorizado.' using errcode='42501'; end if;
 if jsonb_typeof(p_extras) is distinct from 'array' or jsonb_array_length(p_extras) not between 1 and 30 then raise exception 'Selección de extras inválida.';end if;
 if jsonb_array_length(coalesce(p_reservation->'habitaciones_ids','[]'::jsonb))<>1 or jsonb_array_length(coalesce(p_reservation->'servicios','[]'::jsonb))<>0 then raise exception 'Agregá los extras grupales desde el folio después de crear la reserva.';end if;
 nights:=(p_reservation->>'fecha_salida')::date-(p_reservation->>'fecha_entrada')::date;if nights<1 then raise exception 'Estadía inválida.';end if;
 select settings into cfg from public.property_settings where property_id=pid;
 if coalesce(cfg->'preferences'->>'currency','ARS') is distinct from p_reservation->>'moneda' then raise exception 'La moneda del catálogo y la reserva no coincide. Revisá antes de aplicar extras.';end if;
 for x in select value from jsonb_array_elements(p_extras) loop
 select * into c from public.hotel_charge_catalog where id=(x->>'id')::uuid and property_id=pid and active=true;
 if not found or c.id=any(seen) or c.charge_mode is distinct from x->>'mode' or c.amount is distinct from (x->>'unit_price')::numeric or c.amount<0 or c.amount>100000000 then raise exception 'Cambió un servicio o su precio. Volvé a revisar la selección.';end if;
 if (x->>'quantity') is null or (x->>'quantity') !~ '^[0-9]{1,2}$' then raise exception 'Cantidad inválida.';end if;
 qty:=(x->>'quantity')::int;if qty not between 1 and 99 then raise exception 'Cantidad inválida.';end if;
 if c.charge_mode not in ('per_stay','per_night','per_unit','per_person','per_person_night') then raise exception 'Modo inválido.';end if;
 n:=case when c.charge_mode in ('per_night','per_person_night') then nights else 1 end;
 amount:=round(c.amount*qty*n,2);net:=net+amount;seen:=array_append(seen,c.id);
 items:=items||jsonb_build_array(jsonb_build_object('id','charge-'||gen_random_uuid()::text,'catalog_id',c.id,'nombre',c.name,'categoria',c.category,'modo_cobro',c.charge_mode,'precio',c.amount,'cantidad',qty,'noches',case when n=nights and c.charge_mode in ('per_night','per_person_night') then n else null end,'total',amount,'desde',case when c.charge_mode in ('per_night','per_person_night') then p_reservation->>'fecha_entrada' else null end,'hasta',case when c.charge_mode in ('per_night','per_person_night') then p_reservation->>'fecha_salida' else null end,'toda_estadia',c.charge_mode in ('per_night','per_person_night'),'created_at',now()));
 end loop;
 select * into r from public.hl_create_reservation_atomic(p_reservation,'[]'::jsonb);
 select id into folio from public.hl_ensure_reservation_folios(r.id) where property_id=pid and room_id=r.habitacion_id and status='open' order by sort_order limit 1;
 if folio is null then raise exception 'No se pudo preparar el folio de los servicios.';end if;
 vat:=case when r.impuestos_desglosados then round(net*coalesce(r.iva_porcentaje,0)/100,2) else 0 end;
 expected:=round(r.precio_total+net+vat,2);
 select jsonb_agg(value||jsonb_build_object('folio_id',folio,'habitacion_id',r.habitacion_id,'total_final',round((value->>'total')::numeric*(1+case when r.impuestos_desglosados then coalesce(r.iva_porcentaje,0)/100 else 0 end),2))) into items from jsonb_array_elements(items);
 update public.reservas set servicios=items,subtotal=round(coalesce(subtotal,0)+net,2),precio_sin_impuestos_nacionales=round(coalesce(precio_sin_impuestos_nacionales,0)+net,2),iva_importe=round(coalesce(iva_importe,0)+vat,2),precio_total=expected where id=r.id and property_id=pid returning * into r;
 if not found or abs(r.precio_total-expected)>.01 then raise exception 'Los importes no coinciden; no se creó la reserva.';end if;
 perform public.hl_ensure_reservation_folios(r.id);
 return r;
end $$;
revoke all on function public.hl_create_starter_reservation_with_extras(jsonb,jsonb) from public,anon;
grant execute on function public.hl_create_starter_reservation_with_extras(jsonb,jsonb) to authenticated;
