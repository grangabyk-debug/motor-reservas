-- Generated synthetic QA data; not a copy of operational records.
-- Only run after qa-table-skeleton.sql and qa-relational-keys.sql in disposable DB.
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into public.properties(id,name,city,owner_id,created_at)
select md5('qa-hotel-'||i)::uuid,'Hotel QA '||i,'Ciudad ficticia',('00000000-0000-4000-8000-00000000000'||i)::uuid,now() from generate_series(1,2) i;
insert into public.property_members(property_id,user_id,role,created_at)
select id,owner_id,'owner',now() from public.properties;
insert into public.alojamientos(id,nombre,property_id,user_id,created_at)
select i,'Alojamiento QA '||i,p.id,p.owner_id,now() from generate_series(1,2) i join public.properties p on p.id=md5('qa-hotel-'||i)::uuid;
insert into public.habitaciones(id,alojamiento_id,nombre,tipo,capacidad,precio,activa,created_at,user_id,estado,property_id,cochera_precio,early_checkin_tipo,early_checkin_valor,late_checkout_tipo,late_checkout_valor,sort_order,online_bookable)
select i,a.id,'QA-'||i,'Doble',2,70000,true,now(),a.user_id,'limpia',a.property_id,0,'none',0,'none',0,i,true from generate_series(1,41) i join public.alojamientos a on a.id=case when i<=20 then 1 else 2 end;
insert into public.reservas(id,alojamiento_id,habitacion_id,nombre_huesped,fecha_entrada,fecha_salida,cantidad_huespedes,estado,created_at,user_id,tarifa_noche,noches,precio_total,es_menor,pasajeros,early_checkin,late_checkout,no_show,early_checkin_importe,late_checkout_importe,descuento_tipo,descuento_valor,descuento_importe,subtotal,moneda,tipo_cambio,precio_total_usd,property_id,servicios,habitaciones_ids,habitaciones_detalle,canal_reserva,mascotas,mascotas_total,web_checkin_status,tipo_estadia,package_snapshot,no_show_penalty_amount,no_show_penalty_status,cancellation_policy_snapshot,cancellation_penalty_amount,cancellation_penalty_status,iva_porcentaje,iva_importe,impuestos_desglosados,room_checkout_dates,descuento_scope)
select i,h.alojamiento_id,h.id,'Huésped ficticio '||i,date '2030-01-01'+((i-1)/41)*3,date '2030-01-03'+((i-1)/41)*3,2,'confirmada',now(),h.user_id,70000,2,140000,false,'[]',false,false,false,0,0,'none',0,0,140000,'ARS',1,0,h.property_id,'[]',array[h.id],'[]','pms','[]',0,'not_sent','overnight','{}',0,'none','{}',0,'none',21,round(140000-140000/1.21,2),true,'{}','{}'
from generate_series(1,187) i join public.habitaciones h on h.id=1+((i-1)%41);
insert into public.hotel_cash_sessions(id,property_id,opened_by,closed_by,opened_at,closed_at,opening_amount,closing_amount,expected_amount,status,opening_amount_usd)
select md5('qa-session-'||i)::uuid,p.id,p.owner_id,case when i<=3 then p.owner_id end,now()-((6-i)*interval '1 day'),case when i<=3 then now()-((5-i)*interval '1 day') end,0,case when i<=3 then (select coalesce(sum(j*100),0) from generate_series(1,34) j where 1+((j-1)%5)=i) end,case when i<=3 then (select coalesce(sum(j*100),0) from generate_series(1,34) j where 1+((j-1)%5)=i) end,case when i<=3 then 'closed' else 'open' end,0
from generate_series(1,5) i join public.properties p on p.id=md5('qa-hotel-'||(1+((i-1)%2)))::uuid;
insert into public.hotel_cash_movements(id,property_id,session_id,movement_type,method,amount,currency,concept,created_by,created_at)
select md5('qa-movement-'||i)::uuid,s.property_id,s.id,'income','cash',i*100,'ARS','Movimiento ficticio '||i,s.opened_by,now() from generate_series(1,34) i join public.hotel_cash_sessions s on s.id=md5('qa-session-'||(1+((i-1)%5)))::uuid;
do $$
begin
 if (select count(*) from public.properties)<>2 or (select count(*) from public.habitaciones)<>41 or (select count(*) from public.reservas)<>187 or (select count(*) from public.hotel_cash_sessions)<>5 or (select count(*) from public.hotel_cash_movements)<>34 then raise exception 'QA fixture counts wrong'; end if;
 if exists(select 1 from public.reservas r join public.habitaciones h on h.id=r.habitacion_id where r.property_id<>h.property_id) then raise exception 'Fixture crosses hotel boundary'; end if;
 if exists(select 1 from public.hotel_cash_movements m join public.hotel_cash_sessions s on s.id=m.session_id where m.property_id<>s.property_id) then raise exception 'Cash fixture crosses hotel boundary'; end if;
 if (select sum(amount) from public.hotel_cash_movements)<>59500 then raise exception 'QA fixture balance wrong'; end if;
 begin
 insert into public.hotel_cash_movements(id,property_id,session_id,movement_type,amount,currency,concept,created_at)
 values(gen_random_uuid(),md5('qa-hotel-2')::uuid,md5('qa-session-1')::uuid,'income',1,'ARS','Invalid fixture',now());
 raise exception 'Cross-hotel cash entry accepted';
 exception when foreign_key_violation then null; end;
end $$;
commit;
