-- Run only as a single transaction in isolated staging. No provider requests.
begin;
do $qa$
declare
 pid uuid; first_hub uuid; ext text:=gen_random_uuid()::text; hid uuid; tid uuid; unit bigint;
 lease_id uuid:=gen_random_uuid(); rev uuid:=gen_random_uuid(); link uuid:=gen_random_uuid();
 room text:=gen_random_uuid()::text; plan text:=gen_random_uuid()::text; code text:='EXP-'||gen_random_uuid()::text;
 stay date:=current_date+30; item jsonb; e jsonb; rid bigint; result jsonb; bad boolean; snap jsonb;
begin
 if not exists(select from cron.job where jobname='hl-staging-channex-auto' and active
    and command like '%hl_channel_dispatch(%' and command like '%/hl-channel-sync-staging%')
   or exists(select from public.hotel_channel_hubs where mode<>'staging')
   then raise exception 'staging_only'; end if;
 select h.id into strict first_hub from public.hotel_channel_hubs h where private.hl_channel_ready(h.id,h.external_property_id) limit 1;
 select p.id into strict pid from public.properties p where not private.hl_catalog_access(p.id,'channel_manager')
 and exists(select from public.hotel_subscriptions s where s.property_id=p.id and status='active')
 and not exists(select from public.hotel_channel_hubs h where h.property_id=p.id)
 and not exists(select from public.hotel_room_types t where t.property_id=p.id and t.active and t.online_bookable)
 order by (select count(*) from public.habitaciones u where u.property_id=p.id) limit 1;
 insert into public.property_settings(property_id,settings) values(pid,'{}') on conflict(property_id) do nothing;
 insert into public.hotel_room_types(property_id,name,capacity,adults) values(pid,'Prueba Automática',3,3) returning id into tid;
 insert into public.habitaciones(id,property_id,nombre,tipo,room_type_id,activa,online_bookable)
 values((select max(id)+200 from public.habitaciones),pid,'QA 001','Prueba Automática',tid,true,true) returning id into unit;
 insert into public.hotel_channel_hubs(property_id,provider,mode,status,external_property_id)
 values(pid,'channex','staging','staging',ext) returning id into hid;
 insert into public.hotel_channel_hub_mappings(property_id,hub_id,entity_type,local_key,external_id,metadata)
 values(pid,hid,'room_type',tid::text,room,'{}'),(pid,hid,'rate_plan',tid::text,plan,'{"currency":"ARS"}');
 if private.hl_channel_ready(hid,ext) then raise exception 'base_access'; end if;
 insert into public.hotel_feature_entitlements(property_id,feature_code,enabled) values(pid,'channel_manager',true)
 on conflict(property_id,feature_code) do update set enabled=true;
 if not exists(select from private.hl_channel_dirty where hub=hid) then raise exception 'outbox'; end if;
 if not private.hl_channel_ready(hid,ext) then raise exception 'add_on'; end if;
 update public.hotel_channel_hubs set status='paused' where id=hid;
 if private.hl_channel_ready(hid,ext) then raise exception 'paused'; end if;
 update public.hotel_channel_hubs set status='staging',external_property_id=(select external_property_id from public.hotel_channel_hubs where id=first_hub) where id=hid;
 if exists(select from public.hotel_channel_hubs h where h.id in (hid,first_hub) and private.hl_channel_ready(h.id,h.external_property_id)) then raise exception 'shared'; end if;
 update public.hotel_channel_hubs set external_property_id=ext where id=hid;
 insert into private.hl_channel_runs(hub,external_id,lease,expires) values(hid,ext,lease_id,now()+interval '2 minutes');
 snap:=public.hl_worker_inventory(lease_id);
 if jsonb_array_length(snap->'rooms') is distinct from 1 or jsonb_array_length(snap#>'{rooms,0,days}') is distinct from 500 then raise exception 'calendar'; end if;
 item:=jsonb_build_object('room',room,'plan',plan,'arrival',stay,'departure',stay+2,'amount',270,'adults',2,'children',0,'infants',0,'nights',jsonb_build_object(stay::text,120,(stay+1)::text,150));
 e:=jsonb_build_object('property',ext,'channel',link,'source','EXP','code',code,'booking',gen_random_uuid(),'revision',rev,
 'status','new','time',now(),'currency','ARS','amount',270,'guest','Prueba Automatizada','rooms',jsonb_build_array(item));
 bad:=false;
 begin perform public.hl_worker_import(lease_id,e||jsonb_build_object('property',gen_random_uuid())); exception when no_data_found then bad:=true; end;
 if not bad then raise exception 'cross_hotel'; end if;
 bad:=false;
 begin perform public.hl_worker_import(lease_id,jsonb_set(e,'{rooms,0,plan}',to_jsonb(gen_random_uuid()))); exception when no_data_found then bad:=true; end;
 if not bad then raise exception 'cross_rate'; end if;
 result:=public.hl_worker_import(lease_id,e);
 rid:=(result->>'id')::bigint;
 if rid is null or not exists(select from public.reservas where id=rid and property_id=pid and precio_total=270 and fecha_salida=stay+2 and habitacion_id=unit) then raise exception 'create'; end if;
 if (public.hl_worker_import(lease_id,e)->>'duplicate') is distinct from 'true' then raise exception 'duplicate'; end if;
 if (select available from public.hl_channel_inventory_snapshot(pid,stay,stay) where room_type='Prueba Automática') is distinct from 0 then raise exception 'stock'; end if;
 item:=item||jsonb_build_object('departure',stay+1,'amount',120,'nights',jsonb_build_object(stay::text,120));
 e:=e||jsonb_build_object('revision',gen_random_uuid(),'time',now()+interval '1 minute','status','modified','amount',120,'rooms',jsonb_build_array(item));
 perform public.hl_worker_import(lease_id,e);
 if not exists(select from public.reservas where id=rid and property_id=pid and precio_total=120 and fecha_salida=stay+1) then raise exception 'update'; end if;
 if (select available from public.hl_channel_inventory_snapshot(pid,stay+1,stay+1) where room_type='Prueba Automática') is distinct from 1 then raise exception 'freed'; end if;
 e:=e||jsonb_build_object('revision',gen_random_uuid(),'time',now()+interval '2 minutes','status','cancelled');
 perform public.hl_worker_import(lease_id,e);
 if not exists(select from public.reservas where id=rid and property_id=pid and estado='cancelada') or
    (select count(*) from public.hotel_channel_inbox where reservation_id=rid and property_id=pid)<>3 then raise exception 'cancel'; end if;
 if (select available from public.hl_channel_inventory_snapshot(pid,stay,stay) where room_type='Prueba Automática') is distinct from 1 then raise exception 'released'; end if;
 if exists(select from public.hotel_channel_inbox where reservation_id=rid and (payload ?| array['guest','mail','phone','guarantee'])) then raise exception 'sensitive'; end if;
 if (public.hl_worker_batch(lease_id)->>'scan') is distinct from 'true' then raise exception 'scan'; end if;
 snap:=public.hl_worker_batch(lease_id);
 update public.hotel_channel_hub_mappings set metadata=metadata where hub_id=hid;
 perform public.hl_worker_finish(lease_id,jsonb_build_object('phase','verified','pending',0,'generation',snap->'generation'));
 if not exists(select from private.hl_channel_dirty where hub=hid) then raise exception 'race'; end if;
 update private.hl_channel_runs set lease=lease_id,expires=now()+interval '1 minute' where hub=hid;
 perform public.hl_worker_finish(lease_id,jsonb_build_object('phase','verified','pending',0,'generation',public.hl_worker_batch(lease_id)->'generation'));
 if exists(select from private.hl_channel_dirty where hub=hid) then raise exception 'not_clean'; end if;
 update private.hl_channel_runs set lease=lease_id,expires=now()+interval '1 minute' where hub=hid;
 if (public.hl_worker_batch(lease_id)->>'scan') is distinct from 'false' then raise exception 'idle'; end if;
 perform public.hl_worker_finish(lease_id,'{"error":"http_429"}'::jsonb);
 if not exists(select from private.hl_channel_runs where hub=hid and retry_at>=now()+interval '2 minutes') then raise exception 'backoff'; end if;
 update public.hotel_feature_entitlements set enabled=false where feature_code='channel_manager' and property_id=pid;
 if private.hl_channel_ready(hid,ext) then raise exception 'revocation'; end if;
end
$qa$;
select 'ok' as test, count(*) as simulated_hubs from public.hotel_channel_hubs;
rollback;
