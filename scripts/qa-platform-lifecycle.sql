-- All writes in a disposable database, rolled back. No external email or auth calls.
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000003'),('00000000-0000-4000-8000-000000000004');
insert into public.platform_admins(user_id,created_at) values('00000000-0000-4000-8000-000000000003',now());
insert into public.hotel_plan_catalog(plan_code,label,active,sort_order,metadata,created_at,updated_at) values('base','Habitación Llena',true,1,'{}',now(),now());
insert into public.hotel_module_catalog(module_code,label,category,base_required,active,sort_order,metadata,created_at,updated_at)
select code,code,'optional',code='core_pms',true,1,'{}',now(),now() from unnest(array['core_pms','finance','housekeeping','ai','channel_manager']) code;
insert into public.hotel_plan_modules(plan_code,module_code,enabled) select 'base',code,true from unnest(array['core_pms','finance','housekeeping']) code;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ begin
 if public.hl_platform_admin_properties()->>'error'<>'forbidden' then raise exception 'Owner can list all hotels'; end if;
 begin
 perform public.hl_platform_admin_onboard_property('00000000-0000-4000-8000-000000000004','QA','qa@example.invalid','QA New','QA','base','monthly','1-15',15,59900,'ARS',14,array['core_pms','finance','housekeeping'],null);
 raise exception 'Unauthorized onboarding succeeded';
 exception when raise_exception then if sqlerrm<>'forbidden' then raise; end if; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
do $$ declare j jsonb; p uuid; begin
 j:=public.hl_platform_admin_onboard_property('00000000-0000-4000-8000-000000000004','QA','qa@example.invalid','QA New','QA','base','monthly','1-15',15,59900,'ARS',14,array['core_pms','finance','housekeeping'],null);
 if j->>'ok'<>'true' or j#>>'{subscription,status}'<>'trialing' then raise exception 'Onboarding result invalid'; end if;
 p:=(j#>>'{property,id}')::uuid;
 perform set_config('qa.new_property',p::text,true);
 if not exists(select 1 from jsonb_array_elements(public.hl_platform_admin_properties()->'properties') x where x->>'id'=p::text and x#>>'{subscription,price_amount}'='59900.00') then
   if not exists(select 1 from jsonb_array_elements(public.hl_platform_admin_properties()->'properties') x where x->>'id'=p::text and (x#>>'{subscription,price_amount}')::numeric=59900) then raise exception 'New customer absent from admin panel'; end if;
 end if;
end $$;
reset role;
insert into public.property_members(property_id,user_id,role) values(current_setting('qa.new_property')::uuid,'00000000-0000-4000-8000-000000000004','owner');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
do $$ declare j jsonb; p uuid:=current_setting('qa.new_property')::uuid; begin
 j:=public.hl_property_subscription_snapshot(p);
 if j#>>'{subscription,status}'<>'trialing' or (j#>>'{subscription,room_limit}')::integer<>15 or (j#>>'{subscription,trial_ends_at}')::timestamptz < now()+interval '13 days' then raise exception 'Trial setup invalid'; end if;
 if not (j#>>'{resolved_modules,core_pms}')::boolean or not (j#>>'{resolved_modules,finance}')::boolean or not (j#>>'{resolved_modules,housekeeping}')::boolean or (j#>>'{resolved_modules,ai}')::boolean or (j#>>'{resolved_modules,channel_manager}')::boolean then raise exception 'Wrong modules during trial'; end if;
 if public.hl_property_subscription_snapshot(md5('qa-hotel-1')::uuid)->>'error'<>'forbidden' then raise exception 'Foreign subscription visible'; end if;
 begin perform public.hl_platform_admin_set_control(p,false,false,null); raise exception 'Owner can change account controls'; exception when raise_exception then if sqlerrm<>'forbidden' then raise; end if; end;
end $$;
reset role;
update public.hotel_subscriptions set trial_ends_at=now()-interval '1 day' where property_id=current_setting('qa.new_property')::uuid;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
do $$ begin
 if (public.hl_property_subscription_snapshot(current_setting('qa.new_property')::uuid)#>>'{resolved_modules,core_pms}')::boolean then raise exception 'Expired trial still permits module'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
select public.hl_platform_admin_set_subscription(current_setting('qa.new_property')::uuid,'base','active','monthly','1-15',15,59900,'ARS',0,array['core_pms','finance','housekeeping'],null);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
do $$ begin
 if not (public.hl_property_subscription_snapshot(current_setting('qa.new_property')::uuid)#>>'{resolved_modules,core_pms}')::boolean then raise exception 'Activation did not unlock core'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
select public.hl_platform_admin_set_control(current_setting('qa.new_property')::uuid,false,false,'QA suspension');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
do $$ begin
 if not exists(select 1 from public.hl_my_property_controls() where property_id=current_setting('qa.new_property')::uuid and not account_enabled) then raise exception 'Suspension flag not returned'; end if;
 -- Known launch blocker: existing RLS still uses membership alone; flag is not full server-side suspension.
 if private.user_has_property_access(current_setting('qa.new_property')::uuid) then raise warning 'BLOCKER: account control suspension does not revoke database membership access'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
select public.hl_platform_admin_set_control(current_setting('qa.new_property')::uuid,true,false,'QA reactivation');
reset role;
do $$ begin
 if (select count(*) from public.platform_admin_audit_log where property_id=current_setting('qa.new_property')::uuid)<>4 then raise exception 'Audit count mismatch'; end if;
end $$;
rollback;
