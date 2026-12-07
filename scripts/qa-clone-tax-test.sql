-- Disposable SQL fixture; no external effects.
begin;
insert into public.property_settings(property_id,settings,updated_at)
values(md5('qa-hotel-1')::uuid,'{"taxes":{"enabled":true,"vat_rate":21,"price_tax_mode":"tax_included"}}',now())
on conflict(property_id) do update set settings=excluded.settings;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$
declare a public.reservas%rowtype; b public.reservas%rowtype; c public.reservas%rowtype; x jsonb; h public.habitaciones%rowtype; dest public.habitaciones%rowtype;
begin
 select * into strict h from public.habitaciones where id=1;
 select * into strict dest from public.habitaciones where id=2;
 x:=jsonb_build_object('property_id',h.property_id,'user_id',auth.uid(),'alojamiento_id',h.alojamiento_id,'habitacion_id',h.id,'habitaciones_ids',jsonb_build_array(h.id),'fecha_entrada','2031-03-01','fecha_salida','2031-03-03','nombre_huesped','Synthetic clone QA','cantidad_huespedes',1,'tarifa_noche',100000,'noches',2,'subtotal',200000,'precio_sin_impuestos_nacionales',200000,'estado','confirmada','moneda','ARS');
 a:=public.hl_create_reservation_atomic(x,'[]');
 b:=public.hl_clone_reservation_atomic(a.id,dest.id,'2031-03-04',false,false,true);
 if a.precio_total<>242000 or b.precio_total<>242000 or b.precio_sin_impuestos_nacionales<>200000 or b.iva_importe<>42000 or b.subtotal<>200000 then raise exception 'Clone lodging/tax mismatch: % vs %',a.precio_total,b.precio_total;end if;
 a:=public.hl_create_reservation_atomic(x||jsonb_build_object('fecha_entrada','2031-03-08','fecha_salida','2031-03-10','precio_sin_impuestos_nacionales',215000,'cochera_total',3000,'mascotas_total',2000,'servicios',jsonb_build_array(jsonb_build_object('nombre','Synthetic extra','total',10000))),'[]');
 b:=public.hl_clone_reservation_atomic(a.id,dest.id,'2031-03-11',false,true,true);
 if a.precio_total<>260150 or b.precio_total<>260150 or b.precio_sin_impuestos_nacionales<>215000 or b.iva_importe<>45150 then raise exception 'Clone extras/tax mismatch: % vs %',a.precio_total,b.precio_total;end if;
 c:=public.hl_clone_reservation_atomic(a.id,dest.id,'2031-03-15',false,false,true);
 if c.precio_total<>242000 or c.cochera_total<>0 or c.mascotas_total<>0 or jsonb_array_length(c.servicios)<>0 then raise exception 'Excluded extras changed lodging amount';end if;
 c:=public.hl_clone_reservation_atomic(a.id,dest.id,'2031-03-19',true,false,true);
 if c.precio_total<>round(dest.precio*2*1.21,2) then raise exception 'Reprice clone mismatch';end if;
 if exists(select 1 from public.pagos where reserva_id in (b.id,c.id)) then raise exception 'Clone carried payment';end if;
 raise notice 'PASS: original and cloned lodging, VAT, copied/excluded extras, reprice, no payments';
end $$;
reset role;
rollback;
