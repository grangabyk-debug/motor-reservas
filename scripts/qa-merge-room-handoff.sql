-- Guard-only regression. Simulates the existing merge RPC's room handoff;
-- does not claim to validate transfer of folios or payments.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $qa$
declare a public.reservas%rowtype;b public.reservas%rowtype;pid uuid:=md5('qa-hotel-1')::uuid;
begin
 select * into strict a from public.reservas where id=1 and property_id=pid;
 a.id:=900010;a.fecha_entrada:='2036-02-01';a.fecha_salida:='2036-02-03';a.habitaciones_detalle:='[]';a.habitacion_id:=1;a.habitaciones_ids:=array[1]::bigint[];
 insert into public.reservas select a.*;
 b:=a;b.id:=900011;b.habitacion_id:=2;b.habitaciones_ids:=array[2,3]::bigint[];
 insert into public.reservas select b.*;
 begin
  update public.reservas set habitaciones_ids=array[2]::bigint[] where id=b.id;
  raise exception 'Ordinary group reduction accepted';
 exception when exclusion_violation then null;end;
 perform set_config('app.hl_merge_secondary_id',b.id::text,true);
 begin
  update public.reservas set estado='fusionada',merged_into_id=a.id,habitacion_id=null,habitaciones_ids='{}',habitaciones_detalle='[]' where id=b.id;
  raise exception 'Premature archive accepted';
 exception when exclusion_violation then null;end;
 update public.reservas set habitaciones_ids=array[1,2,3]::bigint[] where id=a.id;
 perform set_config('app.hl_merge_secondary_id','',true);
 begin
  update public.reservas set estado='fusionada',merged_into_id=a.id,habitacion_id=null,habitaciones_ids='{}',habitaciones_detalle='[]' where id=b.id;
  raise exception 'Archive without merge context accepted';
 exception when exclusion_violation then null;end;
 perform set_config('app.hl_merge_secondary_id',b.id::text,true);
 update public.reservas set estado='fusionada',merged_into_id=a.id,habitacion_id=null,habitaciones_ids='{}',habitaciones_detalle='[]' where id=b.id;
 if not exists(select 1 from public.reservas where id=b.id and estado='fusionada' and merged_into_id=a.id and cardinality(habitaciones_ids)=0) then raise exception 'Archive handoff failed';end if;
 if not exists(select 1 from public.reservas where id=a.id and habitaciones_ids=array[1,2,3]::bigint[]) then raise exception 'Primary lost rooms';end if;
 perform set_config('app.hl_merge_secondary_id','',true);
 raise notice 'PASS: group reduction blocked; premature archive blocked; context required; valid merge inventory handoff';
end $qa$;
rollback;
