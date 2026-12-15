-- QA only: empty isolated staging. Execute with the candidate migration inside
-- one transaction: BEGIN; <migration 20261215180000>; <this file>; ROLLBACK;
-- Never execute in production. No external payments or email calls.
do $qa$
declare p uuid:='75000000-0000-0000-0000-000000000001';p2 uuid:='75000000-0000-0000-0000-000000000002';u uuid:='75100000-0000-0000-0000-000000000001';u2 uuid:='75100000-0000-0000-0000-000000000002';a bigint;h bigint;d date:=current_date+10;offer jsonb;payload jsonb;r jsonb;replay jsonb;rid bigint;expected numeric;v jsonb;
begin
 if exists(select 1 from public.properties) or exists(select 1 from auth.users) then raise exception 'Empty staging required';end if;
 insert into auth.users(id,email,aud,role) values(u,'booking-qa-a@example.invalid','authenticated','authenticated'),(u2,'booking-qa-b@example.invalid','authenticated','authenticated');
 insert into public.hotel_module_catalog(module_code,label,category,base_required,active) values('core_pms','PMS QA','base',true,true),('finance','Finance QA','base',true,true),('housekeeping','Housekeeping QA','base',true,true) on conflict do nothing;
 insert into public.properties(id,name,owner_id) values(p,'QA Motor A',u),(p2,'QA Motor B',u2);
 insert into public.property_members(property_id,user_id,role) values(p,u,'owner'),(p2,u2,'owner') on conflict do nothing;
 perform set_config('request.jwt.claim.sub',u::text,true);
 insert into public.alojamientos(property_id,nombre,user_id) values(p,'QA',u) returning id into a;
 insert into public.habitaciones(property_id,alojamiento_id,nombre,tipo,capacidad,precio,user_id,activa,estado,bed_configuration) values(p,a,'101','Doble QA',2,1000,u,true,'inspeccionada','1 matrimonial') returning id into h;
 insert into public.property_settings(property_id,settings) values(p,'{"pricing":{"rate_currency":"ARS"},"taxes":{"enabled":true,"vat_rate":21}}') on conflict(property_id) do update set settings=excluded.settings;
 insert into public.hotel_booking_engines(property_id,slug,enabled,payment_mode) values(p,'qa-integral-motor',true,'at_property') on conflict(property_id) do update set slug=excluded.slug,enabled=true,payment_mode='at_property';
 insert into public.hotel_cancellation_policies(property_id,code,name,active,is_default,visible_in_booking_engine) values(p,'qa-integral','QA flexible',true,false,true);
 insert into public.hotel_rate_calendar(property_id,habitacion_id,stay_date,price) values(p,h,d,100.005),(p,h,d+1,100.005),(p,h,d+2,100.005);
 v:=public.hl_public_booking_availability('qa-integral-motor',d,d+2,2);
 offer:=v->'rooms'->0;
 if offer is null then raise exception 'Missing offer: %',v;end if;
 expected:=(offer->>'total')::numeric;
 payload:=jsonb_build_object('name','Persona QA','email','motor-qa@example.invalid','phone','0000000000','accepted_terms',true,'guests',2,'check_in',d,'check_out',d+2,'room_type',offer->>'type','rooming',coalesce(offer->'rooming','{}'::jsonb),'request_id','qa-integral-1','expected_total',expected,'expected_currency','ARS');
 begin perform public.hl_public_booking_create_checked('qa-integral-motor',jsonb_set(payload,'{expected_total}',to_jsonb(expected-1)));raise exception 'mismatched price allowed';exception when raise_exception then if sqlerrm<>'HL_BOOKING_PRICE_CHANGED' then raise;end if;end;
 if exists(select 1 from public.reservas where property_id=p) then raise exception 'mismatch persisted';end if;
 r:=public.hl_public_booking_create_checked('qa-integral-motor',payload);
 rid:=(r->>'id')::bigint;
 if (r->>'total')::numeric is distinct from expected or r->>'currency'<>'ARS' then raise exception 'total mismatch';end if;
 if not exists(select 1 from public.reservas where id=rid and property_id=p and precio_total=expected and cancellation_policy_snapshot->>'accepted_terms'='true') then raise exception 'reservation snapshot mismatch';end if;
 replay:=public.hl_public_booking_create_checked('qa-integral-motor',payload);
 if replay->>'idempotent_replay' is distinct from 'true' or replay->>'id' is distinct from r->>'id' then raise exception 'replay mismatch';end if;
 if (select count(*) from public.reservas where property_id=p)<>1 then raise exception 'duplicate';end if;
 if jsonb_array_length(public.hl_public_booking_availability('qa-integral-motor',d,d+2,2)->'rooms')<>0 then raise exception 'inventory not consumed';end if;
 if exists(select 1 from public.pagos where property_id=p) then raise exception 'unexpected payment';end if;
 perform set_config('hl.qa_motor_result',jsonb_build_object('accepted_total',expected,'price_mismatch_rolled_back',true,'reservation_created',true,'idempotent',true,'inventory_consumed',true,'no_payment',true,'consent_saved',true)::text,true);
end $qa$;
select current_setting('hl.qa_motor_result',true)::jsonb as result;
