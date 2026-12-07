-- QA only: role and user identities are synthetic; no real JWT validation here.
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000003'),('00000000-0000-4000-8000-000000000004'),('00000000-0000-4000-8000-000000000005'),('00000000-0000-4000-8000-000000000006');
insert into public.property_members(property_id,user_id,role,created_at) values
(md5('qa-hotel-1')::uuid,'00000000-0000-4000-8000-000000000003','reception',now()),
(md5('qa-hotel-1')::uuid,'00000000-0000-4000-8000-000000000004','housekeeping',now());
insert into public.platform_admins(user_id,created_at) values('00000000-0000-4000-8000-000000000005',now());
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$
declare n integer;
begin
 if (select count(*) from public.properties)<>1 or (select count(*) from public.habitaciones)<>20 or (select count(*) from public.reservas)<>100 then raise exception 'Hotel A visibility mismatch'; end if;
 if exists(select 1 from public.hotel_cash_movements where property_id<>md5('qa-hotel-1')::uuid) then raise exception 'Hotel A can see foreign cash'; end if;
 update public.reservas set notas='unauthorized' where property_id=md5('qa-hotel-2')::uuid;
 get diagnostics n=row_count;
 if n<>0 then raise exception 'Hotel A changed foreign reservations'; end if;
 begin
 update public.reservas set property_id=md5('qa-hotel-2')::uuid where id=1;
 raise exception 'Hotel A moved a reservation to foreign property';
 exception when insufficient_privilege then null; end;
 if public.hl_is_platform_admin() then raise exception 'Hotel owner is a platform administrator'; end if;
 begin
 insert into public.platform_admins(user_id,created_at) values(auth.uid(),now());
 raise exception 'Hotel owner can become platform administrator';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ begin
 if (select count(*) from public.properties)<>1 or (select count(*) from public.habitaciones)<>21 or (select count(*) from public.reservas)<>87 then raise exception 'Hotel B visibility mismatch'; end if;
 if exists(select 1 from public.hotel_cash_movements where property_id<>md5('qa-hotel-2')::uuid) then raise exception 'Hotel B can see foreign cash'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
do $$ declare n integer; begin
 update public.reservas set notas='synthetic reception edit' where id=1;
 get diagnostics n=row_count;
 if n<>1 then raise exception 'Reception cannot edit own reservation'; end if;
 delete from public.reservas where id=1;
 get diagnostics n=row_count;
 if n<>0 then raise exception 'Reception deleted reservation'; end if;
 if public.hl_is_platform_admin() then raise exception 'Reception can access admin'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
do $$ declare n integer; begin
 update public.reservas set notas='unauthorized housekeeping edit' where id=1;
 get diagnostics n=row_count;
 if n<>0 then raise exception 'Housekeeping edited reservation'; end if;
 update public.habitaciones set estado='limpia' where id=1;
 get diagnostics n=row_count;
 if n<>1 then raise exception 'Housekeeping cannot update own room'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000005',true);
do $$ begin
 if not public.hl_is_platform_admin() then raise exception 'Synthetic platform admin not recognized'; end if;
 if (select count(*) from public.reservas)<>0 then raise exception 'Admin gained tenant membership implicitly'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000006',true);
do $$ begin
 if (select count(*) from public.properties)<>0 or (select count(*) from public.reservas)<>0 or public.hl_is_platform_admin() then raise exception 'Unassigned account has access'; end if;
end $$;
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
 if (select count(*) from public.properties)<>0 or (select count(*) from public.reservas)<>0 then raise exception 'Anonymous role can read tenant data'; end if;
 if has_function_privilege('anon','public.hl_is_platform_admin()','EXECUTE') then raise exception 'Anon can execute platform admin helper'; end if;
end $$;
reset role;
rollback;
