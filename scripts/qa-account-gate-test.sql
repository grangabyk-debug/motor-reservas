-- Isolated test only. All changes rolled back.
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000003');
insert into public.platform_admins(user_id,created_at) values('00000000-0000-4000-8000-000000000003',now());
insert into public.hotel_plan_catalog(plan_code,label,active,sort_order,metadata,created_at,updated_at) values('base','QA',true,1,'{}',now(),now());
insert into public.hotel_module_catalog(module_code,label,category,base_required,active,sort_order,metadata,created_at,updated_at)
select code,code,'optional',code='core_pms',true,1,'{}',now(),now() from unnest(array['core_pms','finance','housekeeping','ai']) code;
insert into public.hotel_plan_modules(plan_code,module_code,enabled) select 'base',code,true from unnest(array['core_pms','finance','housekeeping']) code;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
select public.hl_platform_admin_set_subscription(md5('qa-hotel-1')::uuid,'base','active','monthly','1-15',15,59900,'ARS',0,array['core_pms','finance','housekeeping'],null);
select public.hl_platform_admin_set_control(md5('qa-hotel-1')::uuid,false,false,'QA suspension');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ declare n integer; j jsonb; begin
 if (select count(*) from public.reservas)<>0 or (select count(*) from public.hotel_cash_movements)<>0 or (select count(*) from public.habitaciones)<>0 then raise exception 'Suspended tenant can read operations'; end if;
 update public.reservas set notas='blocked' where id=1; get diagnostics n=row_count; if n<>0 then raise exception 'Suspended tenant updated reservation'; end if;
 begin perform public.hl_extend_reservation_room_atomic(1,1,'2030-01-04'); raise exception 'Suspended tenant called reservation RPC'; exception when insufficient_privilege then null; end;
 begin perform public.hl_add_room_to_reservation_with_plan_atomic(1,'{}'::jsonb); raise exception 'Unauthorized RPC accepted: hl_add_room_to_reservation_with_plan_atomic'; exception when insufficient_privilege then null; end;
 begin perform public.hl_change_group_reservation_room_with_plan_atomic(1,1,2,false); raise exception 'Unauthorized RPC accepted: hl_change_group_reservation_room_with_plan_atomic'; exception when insufficient_privilege then null; end;
 begin perform public.hl_change_reservation_room_atomic(1,2,false); raise exception 'Unauthorized RPC accepted: hl_change_reservation_room_atomic'; exception when insufficient_privilege then null; end;
 begin perform public.hl_extend_group_rooms_with_custom_discount_atomic(1,array[1]::bigint[],'2030-01-04',null,0,null); raise exception 'Unauthorized RPC accepted: hl_extend_group_rooms_with_custom_discount_atomic'; exception when insufficient_privilege then null; end;
 begin perform public.hl_extend_group_rooms_with_plan_atomic(1,array[1]::bigint[],'2030-01-04'); raise exception 'Unauthorized RPC accepted: hl_extend_group_rooms_with_plan_atomic'; exception when insufficient_privilege then null; end;
 begin perform public.hl_merge_reservations_atomic(1,2); raise exception 'Unauthorized RPC accepted: hl_merge_reservations_atomic'; exception when insufficient_privilege then null; end;
 begin perform public.hl_move_inhouse_group_room_segment_atomic(1,1,2,'2030-01-02',false); raise exception 'Unauthorized RPC accepted: hl_move_inhouse_group_room_segment_atomic'; exception when insufficient_privilege then null; end;
 begin perform public.hl_planning_move_reservation_with_plan_atomic(1,2,'2030-01-01','2030-01-03',false); raise exception 'Unauthorized RPC accepted: hl_planning_move_reservation_with_plan_atomic'; exception when insufficient_privilege then null; end;
 j:=public.hl_property_subscription_snapshot(md5('qa-hotel-1')::uuid);
 if j#>>'{subscription,status}' is distinct from 'active' or (j#>>'{resolved_modules,core_pms}')::boolean is distinct from false then raise exception 'Suspension snapshot invalid'; end if;
 j:=public.hl_request_subscription_change(md5('qa-hotel-1')::uuid,'base','monthly','1-15',array['core_pms'],false,'QA renewal');
 if j->>'ok' is distinct from 'true' then raise exception 'Suspended owner cannot request renewal'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ begin if (select count(*) from public.reservas)<>87 then raise exception 'Other hotel affected'; end if; end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
select public.hl_platform_admin_set_control(md5('qa-hotel-1')::uuid,true,false,'QA reactivation');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ declare n integer; begin
 if (select count(*) from public.reservas)<>100 then raise exception 'Reactivated tenant cannot read operations'; end if;
 update public.reservas set notas='reactivated' where id=1; get diagnostics n=row_count; if n<>1 then raise exception 'Reactivated tenant cannot update'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
select public.hl_platform_admin_set_control(md5('qa-hotel-1')::uuid,true,true,'QA maintenance');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ begin
 if (select count(*) from public.reservas)<>0 then raise exception 'Maintenance permits operations'; end if;
 begin perform public.hl_add_room_to_reservation_with_plan_atomic(1,'{}'::jsonb); raise exception 'Unauthorized RPC accepted: hl_add_room_to_reservation_with_plan_atomic'; exception when insufficient_privilege then null; end;
 begin perform public.hl_change_group_reservation_room_with_plan_atomic(1,1,2,false); raise exception 'Unauthorized RPC accepted: hl_change_group_reservation_room_with_plan_atomic'; exception when insufficient_privilege then null; end;
 begin perform public.hl_change_reservation_room_atomic(1,2,false); raise exception 'Unauthorized RPC accepted: hl_change_reservation_room_atomic'; exception when insufficient_privilege then null; end;
 begin perform public.hl_extend_group_rooms_with_custom_discount_atomic(1,array[1]::bigint[],'2030-01-04',null,0,null); raise exception 'Unauthorized RPC accepted: hl_extend_group_rooms_with_custom_discount_atomic'; exception when insufficient_privilege then null; end;
 begin perform public.hl_extend_group_rooms_with_plan_atomic(1,array[1]::bigint[],'2030-01-04'); raise exception 'Unauthorized RPC accepted: hl_extend_group_rooms_with_plan_atomic'; exception when insufficient_privilege then null; end;
 begin perform public.hl_merge_reservations_atomic(1,2); raise exception 'Unauthorized RPC accepted: hl_merge_reservations_atomic'; exception when insufficient_privilege then null; end;
 begin perform public.hl_move_inhouse_group_room_segment_atomic(1,1,2,'2030-01-02',false); raise exception 'Unauthorized RPC accepted: hl_move_inhouse_group_room_segment_atomic'; exception when insufficient_privilege then null; end;
 begin perform public.hl_planning_move_reservation_with_plan_atomic(1,2,'2030-01-01','2030-01-03',false); raise exception 'Unauthorized RPC accepted: hl_planning_move_reservation_with_plan_atomic'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
select public.hl_platform_admin_set_control(md5('qa-hotel-1')::uuid,true,false,'QA maintenance ended');
select public.hl_platform_admin_set_subscription(md5('qa-hotel-1')::uuid,'base','trialing','monthly','1-15',15,59900,'ARS',14,array['core_pms','finance','housekeeping'],null);
reset role;
update public.hotel_subscriptions set trial_ends_at=now()-interval '1 day' where property_id=md5('qa-hotel-1')::uuid;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ begin
 if (select count(*) from public.reservas)<>0 then raise exception 'Expired tenant can read reservations'; end if;
 if public.hl_property_subscription_snapshot(md5('qa-hotel-1')::uuid)#>>'{subscription,status}' is distinct from 'trialing' then raise exception 'Expired tenant lost subscription view'; end if;
end $$;
reset role;
rollback;
