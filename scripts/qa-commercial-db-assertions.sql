-- Sólo se ejecuta en el PostgreSQL descartable de CI.
do $$
declare
 a uuid:='00000000-0000-4000-8000-000000000001';
 b uuid:='00000000-0000-4000-8000-000000000002';
 c uuid:='00000000-0000-4000-8000-000000000003';
 inactive_id bigint;
 active_id bigint;
 r record;
begin
 perform set_config('hl.qa.property',a::text,true);
 insert into public.hotel_subscriptions(property_id,plan_code,status,room_limit,trial_ends_at) values
 (a,'base','trialing',15,now()+interval '14 days'),(b,'base','active',2,null);
 if not private.property_has_module(a,'core_pms') or not private.property_has_module(a,'finance') or not private.property_has_module(a,'housekeeping') then raise exception 'trial core failed'; end if;
 if private.property_has_module(a,'ai') or private.property_has_module(a,'channel_manager') then raise exception 'trial exposes future modules'; end if;
 if private.property_has_module(b,'core_pms') then raise exception 'wrong tenant'; end if;
 update public.hotel_subscriptions set trial_ends_at=now()-interval '1 second' where property_id=a;
 if private.property_has_module(a,'core_pms') then raise exception 'expired trial allowed'; end if;
 update public.hotel_subscriptions set status='active' where property_id=a;
 if not private.property_has_module(a,'core_pms') then raise exception 'active blocked'; end if;
 update public.hotel_subscriptions set status='canceled' where property_id=a;
 if private.property_has_module(a,'finance') then raise exception 'canceled allowed'; end if;
 update public.hotel_subscriptions set status='active' where property_id=a;

 insert into public.habitaciones(property_id) select a from generate_series(1,15);
 begin
   insert into public.habitaciones(property_id) values(a);
   raise exception 'room 16 accepted';
 exception when check_violation then null; end;
 insert into public.habitaciones(property_id,activa) values(a,false) returning id into inactive_id;
 begin
   update public.habitaciones set activa=true where id=inactive_id;
   raise exception 'reactivation bypassed limit';
 exception when check_violation then null; end;
 select min(id) into active_id from public.habitaciones where property_id=a and activa;
 update public.habitaciones set activa=false where id=active_id;
 update public.habitaciones set activa=true where id=inactive_id;
 if (select count(*) from public.habitaciones where property_id=a and activa)<>15 then raise exception 'wrong final room count'; end if;
 insert into public.habitaciones(property_id) select b from generate_series(1,2);
 begin
   update public.habitaciones set property_id=b where id=inactive_id;
   raise exception 'moving room bypassed limit';
 exception when check_violation then null; end;
 insert into public.habitaciones(property_id) select c from generate_series(1,16);
 if (select count(*) from public.habitaciones where property_id=c)<>16 then raise exception 'legacy affected'; end if;

 for r in select oid,proname from pg_proc where pronamespace='public'::regnamespace and proname like 'hl_%atomic' loop
   if has_function_privilege('anon',r.oid,'execute') or not has_function_privilege('authenticated',r.oid,'execute') or not has_function_privilege('service_role',r.oid,'execute') then raise exception 'incorrect RPC grants: %',r.proname; end if;
 end loop;
 raise notice 'PASS: subscription lifecycle, tenant isolation, capacity 15, lower limit, reactivation, move, legacy, nine RPC grants (synthetic fixture)';
end $$;
