-- Operational regression on synthetic data only. Always rollback.
begin;
insert into public.hotel_accounting_periods(property_id,period_year,period_month,status)
values(md5('qa-hotel-1')::uuid,2031,1,'closed');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$
declare r public.reservas%rowtype; old_count bigint; n integer; p public.pagos%rowtype;
begin
 select * into strict r from public.reservas where id=1;
 r.id:=9999;
 begin
   insert into public.reservas select r.*;
   raise exception 'Overlapping reservation unexpectedly accepted';
 exception when exclusion_violation then null; end;
 begin
   update public.reservas set habitaciones_ids=array[1,41]::bigint[] where id=1;
   raise exception 'Foreign room unexpectedly accepted';
 exception when raise_exception then
   if sqlerrm not like '%no pertenecen a la misma propiedad%' then raise; end if;
 end;
 update public.reservas set estado='alojado' where id=1;
 if (select estado from public.habitaciones where id=1)<>'sucia' then raise exception 'Check-in did not update housekeeping'; end if;
 update public.habitaciones set estado='libre' where id=1;
 if (select estado from public.habitaciones where id=1)<>'inspeccionada' then raise exception 'Room state normalization failed'; end if;
 update public.reservas set estado='finalizada' where id=1;
 if (select estado from public.habitaciones where id=1)<>'sucia' then raise exception 'Checkout did not mark room dirty'; end if;
 if (select count(*) from public.hotel_housekeeping_history where reservation_id=1 and source in ('checkin','checkout'))<>2 then raise exception 'Missing housekeeping history'; end if;
 select count(*) into old_count from public.hotel_cash_movements;
 insert into public.pagos(id,user_id,reserva_id,monto,metodo,property_id,moneda,payment_currency,payment_amount,fx_rate)
 values(9991,auth.uid(),1,1,'Efectivo',md5('qa-hotel-1')::uuid,'ARS','USD',10,1000)
 returning * into p;
 if p.monto<>10000 or p.payment_amount<>10 or p.payment_currency<>'USD' or p.moneda<>'ARS' then raise exception 'Foreign currency accounting conversion incorrect'; end if;
 if not exists(select 1 from public.hotel_cash_movements where reference='pago:9991' and amount=10 and currency='USD' and session_id=md5('qa-session-5')::uuid) then raise exception 'Cash payment not posted to correct session'; end if;
 insert into public.pagos(id,user_id,reserva_id,monto,metodo,property_id,moneda,payment_currency,payment_amount,fx_rate)
 values(9992,auth.uid(),1,2500,'Transferencia',md5('qa-hotel-1')::uuid,'ARS','ARS',2500,1);
 if (select count(*) from public.hotel_cash_movements)<>old_count+1 then raise exception 'Non-cash payment posted to cash or cash duplicated'; end if;
 begin
   insert into public.hotel_cash_movements(property_id,session_id,movement_type,method,amount,currency,concept,created_at)
   values(md5('qa-hotel-1')::uuid,md5('qa-session-5')::uuid,'income','cash',1,'ARS','Closed period probe','2031-01-05');
   raise exception 'Closed accounting period accepted write';
 exception when raise_exception then
   if sqlerrm not like '%está cerrado%' then raise; end if;
 end;
 raise notice 'PASS: overlap, foreign room, check-in/out housekeeping, payment FX, cash posting, and closed period';
end $$;
reset role;
rollback;
