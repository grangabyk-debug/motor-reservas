-- Disposable fixture only. A day use occupies an hourly interval, not an overnight night.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $qa$
declare r public.reservas%rowtype; probe public.reservas%rowtype; pid uuid:=md5('qa-hotel-1')::uuid;
begin
 select * into strict r from public.reservas where id=1 and property_id=pid;
 r.id:=900001;r.nombre_huesped:='Synthetic day use';r.fecha_entrada:='2035-01-10';r.fecha_salida:=r.fecha_entrada;r.tipo_estadia:='day_use';r.hora_llegada_estimada:='10:00';r.hora_salida_estimada:='17:00';r.noches:=0;
 r.habitaciones_detalle:=jsonb_build_array(jsonb_build_object('habitacion_id',r.habitacion_id,'fecha_entrada',r.fecha_entrada,'fecha_salida',r.fecha_salida));
 insert into public.reservas select r.* returning * into r;
 if r.noches<>0 or r.ocupacion_desde_local<>timestamp '2035-01-10 10:00' or r.ocupacion_hasta_local<>timestamp '2035-01-10 17:00' then raise exception 'Invalid day use interval';end if;
 probe:=r;probe.id:=900002;probe.hora_llegada_estimada:='16:00';probe.hora_salida_estimada:='18:00';
 begin insert into public.reservas select probe.*;raise exception 'Overlap accepted';exception when exclusion_violation then null;end;
 probe.hora_llegada_estimada:='17:00';probe.hora_salida_estimada:='19:00';
 insert into public.reservas select probe.*;
 probe.id:=900003;probe.hora_llegada_estimada:='09:00';probe.hora_salida_estimada:='08:00';
 begin insert into public.reservas select probe.*;raise exception 'Reversed hours accepted';exception when sqlstate '22007' then null;end;
 probe.hora_llegada_estimada:='07:00';probe.hora_salida_estimada:='09:00';probe.tipo_estadia:='overnight';
 begin insert into public.reservas select probe.*;raise exception 'Same day overnight accepted';exception when sqlstate '22007' then null;end;
 begin insert into public.bloqueos(property_id,user_id,habitacion_id,fecha_desde,fecha_hasta,motivo,detalle) values(pid,auth.uid(),r.habitacion_id,r.fecha_entrada,r.fecha_entrada+1,'QA','Synthetic day use');raise exception 'Block over day use accepted';exception when exclusion_violation then null;end;
 insert into public.bloqueos(property_id,user_id,habitacion_id,fecha_desde,fecha_hasta,motivo,detalle) values(pid,auth.uid(),r.habitacion_id,'2035-01-12','2035-01-13','QA','Synthetic day use');
 probe.tipo_estadia:='day_use';probe.fecha_entrada:='2035-01-12';probe.fecha_salida:=probe.fecha_entrada;probe.habitaciones_detalle:='[]';
 begin insert into public.reservas select probe.*;raise exception 'Day use over block accepted';exception when exclusion_violation then null;end;
 raise notice 'PASS: same-day timed interval, overlap rejection, adjacent times, reversed hours, overnight rejection and both block directions';
end $qa$;
rollback;
