begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $qa$
declare pid uuid:=md5('qa-hotel-1')::uuid;sid uuid:=md5('qa-session-5')::uuid;cid uuid:=md5('qa-session-1')::uuid;mid uuid;oldid uuid;amt numeric;
begin
 insert into public.hotel_cash_movements(property_id,session_id,movement_type,method,amount,currency,concept,created_by) values(pid,sid,'expense','cash',100,'ARS','Synthetic cash guard',auth.uid()) returning id into mid;
 update public.hotel_cash_movements set amount=150 where id=mid;
 if (select amount from public.hotel_cash_movements where id=mid)<>150 then raise exception 'Open cash edit failed';end if;
 delete from public.hotel_cash_movements where id=mid;
 if exists(select 1 from public.hotel_cash_movements where id=mid) then raise exception 'Open cash delete failed';end if;
 foreach amt in array array[-100,0]::numeric[] loop
 begin insert into public.hotel_cash_movements(property_id,session_id,movement_type,method,amount,currency,concept,created_by) values(pid,sid,'expense','cash',amt,'ARS','Synthetic cash guard',auth.uid());raise exception 'Invalid amount accepted';exception when check_violation then null;end;
 end loop;
 -- Signed adjustments remain available, if authorized by the existing policies.
 insert into public.hotel_cash_movements(property_id,session_id,movement_type,method,amount,currency,concept,created_by) values(pid,sid,'adjustment','cash',-50,'USD','Synthetic cash guard',auth.uid());
 begin insert into public.hotel_cash_movements(property_id,session_id,movement_type,method,amount,currency,concept,created_by) values(pid,cid,'expense','cash',100,'ARS','Synthetic cash guard',auth.uid());raise exception 'Closed cash insert accepted';exception when check_violation then null;end;
 select id into strict oldid from public.hotel_cash_movements where property_id=pid and session_id=cid order by id limit 1;
 begin update public.hotel_cash_movements set amount=amount+1 where id=oldid;raise exception 'Closed cash edit accepted';exception when check_violation then null;end;
 begin delete from public.hotel_cash_movements where id=oldid;raise exception 'Closed cash delete accepted';exception when check_violation then null;end;
 raise notice 'PASS: open cash CRUD, signed adjustment, invalid amounts and closed cash immutable';
end $qa$;
rollback;
