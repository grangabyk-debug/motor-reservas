-- Staging only. Installing the migration does not start a scheduler or connect a hotel.
alter table private.hl_channel_runs add column if not exists attempted_at timestamptz;
alter table private.hl_channel_runs enable row level security;

create or replace function private.hl_channel_ready(p_hub uuid,p_external text)
returns boolean language sql stable security definer set search_path=pg_catalog,pg_temp as $$
 select exists(select from public.hotel_channel_hubs h
 where h.id=p_hub and h.external_property_id=p_external and h.provider='channex'
 and p_external ~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 and h.mode='staging' and h.status='staging'
 and exists(select from public.hotel_subscriptions s where s.property_id=h.property_id)
 and private.hl_catalog_access(h.property_id,'core_pms')
 and private.hl_catalog_access(h.property_id,'channel_manager')
 and not exists(select from public.hotel_channel_hubs h2 where h2.id<>h.id and h2.mode=h.mode
   and h2.provider=h.provider and lower(h2.external_property_id)=lower(h.external_property_id))
 and exists(select from public.hotel_channel_hub_mappings rm join public.hotel_channel_hub_mappings rp
   on rp.hub_id=rm.hub_id and rp.property_id=rm.property_id and rp.local_key=rm.local_key
   where rm.property_id=h.property_id and rm.hub_id=h.id and rm.entity_type='room_type' and rp.entity_type='rate_plan')
 and not exists(select from public.hotel_channel_connections c
   where c.property_id=h.property_id and (c.status in ('connected','active') or
     (c.mode='production' and c.status<>'not_connected'))))
$$;
revoke all on function private.hl_channel_ready(uuid,text) from public,anon,authenticated,service_role;

-- Select a fair bounded batch per minute. A slow or paused hotel cannot block the rest.
create or replace function private.hl_channel_dispatch(p_endpoint text)
returns integer language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare item record; n int:=0;
begin
 if p_endpoint is null or p_endpoint !~ '^https://[a-z0-9]+[.]supabase[.]co/functions/v1/hl-channel-sync-staging$'
 then raise exception 'bad_destination'; end if;
 if not pg_try_advisory_xact_lock(hashtextextended('hl-staging-dispatch',0)) then return 0; end if;
 for item in
  select h.id from public.hotel_channel_hubs h left join private.hl_channel_runs j on j.hub=h.id
  where h.mode='staging' and h.status='staging' and (j.expires is null or j.expires<now())
    and (j.attempted_at is null or j.attempted_at<now()-interval '45 seconds')
    and (j.report->>'error' is distinct from 'http_429' or j.finished<now()-interval '2 minutes')
    and private.hl_channel_ready(h.id,h.external_property_id)
  order by j.attempted_at nulls first,h.id limit 10
 loop
  begin
   perform private.hl_channel_tick(item.id,p_endpoint);
   update private.hl_channel_runs set attempted_at=now() where hub=item.id and ticket is not null;
   if found then n:=n+1; end if;
  exception when others then
   raise warning 'Channex staging dispatch failed: %',sqlstate;
  end;
 end loop;
 return n;
end $$;
revoke all on function private.hl_channel_dispatch(text) from public,anon,authenticated,service_role;

-- Keep only task identifiers, no credential, booking or guest information.
create table if not exists private.hl_channel_tasks (
 hub uuid not null references public.hotel_channel_hubs(id) on delete cascade,
 external_id text not null, task_id uuid not null, operation text not null check(operation in ('availability','restrictions')),
 sent_at timestamptz not null default now(), primary key(hub,task_id)
);
alter table private.hl_channel_tasks enable row level security;
revoke all on private.hl_channel_tasks from public,anon,authenticated,service_role;

create or replace function public.hl_worker_finish(p_lease uuid,p_report jsonb)
returns boolean language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare j private.hl_channel_runs%rowtype;
begin
 update private.hl_channel_runs set expires=null,lease=null,finished=now(),report=p_report-'tasks'
 where lease=p_lease and expires>now() returning * into j;
 if not found then return false; end if;
 insert into private.hl_channel_tasks(hub,external_id,task_id,operation)
 select j.hub,j.external_id,(t->>'id')::uuid,t->>'operation' from jsonb_array_elements(p_report->'tasks') t
 on conflict do nothing;
 update public.hotel_channel_hubs set diagnostics=coalesce(diagnostics,'{}'::jsonb) ||
   jsonb_build_object('automatic',j.report||jsonb_build_object('at',now())),
   last_sync_at=case when j.report->>'phase'='verified' and not (j.report?'error') and j.report->>'pending'='0'
     then now() else last_sync_at end
 where id=j.hub and external_property_id=j.external_id and mode='staging' and status='staging';
 return true;
end $$;
revoke all on function public.hl_worker_finish(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.hl_worker_finish(uuid,jsonb) to service_role;

create or replace function public.hl_worker_inventory(p_lease uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare pid uuid; hid uuid; v_currency text; first_day date;
begin
 select h.property_id,h.id into strict pid,hid from private.hl_channel_runs j
 join public.hotel_channel_hubs h on h.id=j.hub
 where j.lease=p_lease and j.expires>now() and private.hl_channel_ready(j.hub,j.external_id);
 select coalesce(settings#>>'{pricing,rate_currency}','ARS') ,
        (now() at time zone coalesce(nullif(settings#>>'{preferences,timezone}',''),'America/Argentina/Buenos_Aires'))::date
 into strict v_currency,first_day from public.property_settings where property_id=pid;
 return (with mapped as (
  select t.name,t.id,m.external_id room,p.external_id plan
  from public.hotel_room_types t
  left join public.hotel_channel_hub_mappings m on m.property_id=t.property_id and m.hub_id=hid and m.local_key=t.id::text and m.entity_type='room_type'
  left join public.hotel_channel_hub_mappings p on p.property_id=t.property_id and p.hub_id=hid and p.local_key=t.id::text and p.entity_type='rate_plan' and p.metadata->>'currency'=v_currency
  where t.property_id=pid and t.active and t.online_bookable
 ), inventory as materialized (
  select * from public.hl_channel_inventory_snapshot(pid,first_day,first_day+364)
  union all
  select * from public.hl_channel_inventory_snapshot(pid,first_day+365,first_day+499)
 ), maximums as (
  select u.tipo,rc.stay_date,min(nullif(rc.max_stay,0)) as maximum
  from public.hotel_rate_calendar rc join public.habitaciones u on u.property_id=rc.property_id and u.id=rc.habitacion_id
  where rc.property_id=pid and rc.stay_date between first_day and first_day+499 and u.activa is not false
  group by u.tipo,rc.stay_date
 )
 select jsonb_build_object('currency',v_currency,'start',first_day,'end',first_day+499,
  'sandbox',coalesce((select jsonb_agg(jsonb_build_object('plan',q.external_id,'room',mt.room,
     'currency',q.metadata->>'currency','occupancy',(q.metadata->>'occupancy')::int))
    from public.hotel_channel_hub_mappings q join mapped mt on
      q.local_key=concat_ws(':',mt.id::text,'qa',q.metadata->>'currency',q.metadata->>'occupancy')
    where q.entity_type='rate_plan' and q.hub_id=hid and q.property_id=pid
      and q.metadata @> '{"sandbox":true,"stop_sell":true}'::jsonb
      and q.metadata->>'currency'<>v_currency),'[]'::jsonb),
  'rooms',jsonb_agg(jsonb_build_object('room',m.room,'plan',m.plan,
    'days',(select jsonb_agg(jsonb_build_array(i.stay_date,i.base_price,
      case when i.stop_sell or i.base_price is null then 0 else i.available end,
      greatest(1,i.min_stay),coalesce(nullif(i.max_stay,0),mx.maximum,0),i.closed_to_arrival,i.closed_to_departure) order by i.stay_date)
      from inventory i left join maximums mx on mx.tipo=i.room_type and mx.stay_date=i.stay_date where i.room_type=m.name),
    'valid',not exists(select 1 from public.habitaciones u where u.property_id=pid and u.activa is not false and
        ((u.room_type_id=m.id and (u.tipo is distinct from m.name or u.online_bookable is not true)) or
         (u.tipo=m.name and u.room_type_id is distinct from m.id))))))
  from mapped m);
end $$;
revoke all on function public.hl_worker_inventory(uuid) from public,anon,authenticated;
grant execute on function public.hl_worker_inventory(uuid) to service_role;

-- Only the authenticated, single-use worker can import a mapped OTA revision.
-- CRS and explicitly enrolled trials retain their own independent import rules.
create or replace function public.hl_worker_import(p_lease uuid,e jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
 h public.hotel_channel_hubs%rowtype; pid uuid; cid uuid; rid bigint; prev public.reservas%rowtype;
 source text:=e->>'source'; code text:=e->>'code'; action text:=e->>'status';
 booking uuid:=(e->>'booking')::uuid; revision uuid:=(e->>'revision')::uuid; link uuid:=(e->>'channel')::uuid;
 event_at timestamptz:=(e->>'time')::timestamptz; last_at timestamptz; origin text;
 arr date; dep date; first_day date; last_day date; guests integer:=0; pax integer;
 unit bigint; category uuid; label text; chosen bigint[]:='{}'; details jsonb:='[]'; part jsonb;
 total numeric:=(e->>'amount')::numeric; lodging numeric:=0; room_sum numeric; state_id uuid;
begin
 select x.* into strict h from public.hotel_channel_hubs x join private.hl_channel_runs j on j.hub=x.id
 where j.lease=p_lease and j.expires>now() and j.external_id=e->>'property' and
       private.hl_channel_ready(j.hub,j.external_id) for update of x;
 pid:=h.property_id;
 origin:=case source when 'BDC' then 'Booking.com' when 'ABB' then 'Airbnb' when 'EXP' then 'Expedia'
  when 'AGO' then 'Agoda' when 'CTP' then 'Trip.com (CTrip)' when 'HWL' then 'Hostelworld'
  when 'WEB' then 'WebBeds' when 'HOP' then 'Hopper' when 'TRK' then 'Traveloka'
  when 'HPC' then 'Hipcamp' when 'GHA' then 'Google Hotel Search' end;
 if origin is null or not coalesce(source=any(h.allowed_channels),h.allowed_channels is null)
    or coalesce(code,'') !~ ('^'||source||'-[A-Za-z0-9_.:-]{1,100}$')
    or coalesce(action,'') not in ('new','modified','cancelled')
    or booking is null or revision is null or link is null or event_at is null
 then raise exception 'invalid_revision'; end if;

 insert into public.hotel_channel_connections(property_id,provider,mode,status,adapter,external_property_id,account_ref)
 values(pid,'Channex QA '||link::text,'sandbox','sandbox','channex',h.external_property_id,link::text)
 on conflict(property_id,provider) do nothing;
 select id into strict cid from public.hotel_channel_connections where property_id=pid and provider='Channex QA '||link::text
   and account_ref=link::text and mode='sandbox' and status='sandbox' and adapter='channex'
   and external_property_id=h.external_property_id for update;

 select reservation_id into rid from public.hotel_channel_inbox where property_id=pid and connection_id=cid
   and provider_event_id=revision::text and status='processed' and external_reservation_id=code
   and payload->>'booking'=booking::text;
 if found then return jsonb_build_object('id',rid,'duplicate',true); end if;
 select reservation_id,(payload->>'time')::timestamptz into rid,last_at from public.hotel_channel_inbox
   where property_id=pid and connection_id=cid and external_reservation_id=code and status='processed'
     and payload->>'booking'=booking::text order by (payload->>'time')::timestamptz desc,processed_at desc limit 1;
 if rid is null then
   if action<>'new' or exists(select from public.reservas where property_id=pid and codigo_canal=code)
    or exists(select from public.hotel_channel_inbox where property_id=pid and payload->>'booking'=booking::text)
   then raise exception 'missing_or_duplicate'; end if;
 else
   select * into strict prev from public.reservas where property_id=pid and id=rid and codigo_canal=code
     and canal_reserva=origin and estado='confirmada' and checkout_real_at is null and no_show is not true for update;
   if action='new' or last_at>event_at or exists(select from public.pagos where reserva_id=rid and estado='confirmado')
    then raise exception 'manual_review'; end if;
 end if;

 perform set_config('app.hl_import_mode','on',true);
 if action='cancelled' then
  update public.reservas set estado='cancelada',cancelled_at=now(),cancellation_note='Cancelación desde Channex en pruebas'
    where property_id=pid and id=rid;
  update public.hotel_channel_booking_state set last_revision_id=revision::text,last_revision_status=action,updated_at=now()
    where property_id=pid and connection_id=cid and reservation_id=rid and booking_id=booking::text;
  if not found then raise exception 'missing_state'; end if;
 else
  if coalesce(jsonb_array_length(e->'rooms'),0) not between 1 and 100 or coalesce(total,0)<=0
    or nullif(trim(e->>'guest'),'') is null or (rid is not null and prev.moneda is distinct from e->>'currency')
    or not exists(select from public.property_settings s where s.property_id=pid
       and coalesce(s.settings#>>'{pricing,rate_currency}','ARS')=e->>'currency')
   then raise exception 'invalid_stay'; end if;
  for part in select value from jsonb_array_elements(e->'rooms') loop
   arr:=(part->>'arrival')::date; dep:=(part->>'departure')::date;
   pax:=(part->>'adults')::int+(part->>'children')::int+(part->>'infants')::int;
   select sum(v::numeric) into room_sum from jsonb_each_text(part->'nights') d(k,v)
     where k::date>=arr and k::date<dep and v::numeric>=0 having count(*)=dep-arr;
   if coalesce(dep-arr,0) not between 1 and 500 or coalesce(pax,0)<1 or room_sum is null or
      room_sum is distinct from (part->>'amount')::numeric then raise exception 'invalid_room'; end if;
   select t.id,t.name into strict category,label from public.hotel_channel_hub_mappings m
     join public.hotel_channel_hub_mappings r on r.hub_id=m.hub_id and r.property_id=m.property_id and r.local_key=m.local_key
     join public.hotel_room_types t on t.property_id=m.property_id and t.id::text=m.local_key
     where m.hub_id=h.id and m.property_id=pid and m.entity_type='room_type' and m.external_id=part->>'room'
       and r.entity_type='rate_plan' and r.external_id=part->>'plan' and r.metadata->>'currency'=e->>'currency'
       and t.active and t.online_bookable and t.capacity>=pax and coalesce(t.adults,t.capacity)>=(part->>'adults')::int;
   unit:=private.hl_channel_pick_free_room(pid,category,arr,dep,rid,chosen,prev.habitaciones_ids[cardinality(chosen)+1]);
   if unit is null or not exists(select from public.habitaciones u where u.id=unit and u.property_id=pid
     and u.room_type_id=category and u.online_bookable and u.activa for update) then raise exception 'no_capacity'; end if;
   chosen:=array_append(chosen,unit);
   guests:=guests+pax; first_day:=least(arr,first_day); last_day:=greatest(dep,last_day); lodging:=lodging+room_sum;
   details:=details||jsonb_build_array(jsonb_build_object('habitacion_id',unit,
     'nombre',(select nombre from public.habitaciones where id=unit and property_id=pid),
     'categoria_vendida',label,'categoria_asignada',label,'huespedes',pax,'adultos',part->'adults','menores',part->'children',
     'bebes',part->'infants','tarifa_noche',round(room_sum/(dep-arr),2),'fecha_entrada',arr,'fecha_salida',dep,
     'external_room_type_id',part->>'room','external_rate_plan_id',part->>'plan',
     'channel_manager',true,'assignment_status','assigned','channel_nights',part->'nights'));
  end loop;
  if rid is null then
   insert into public.reservas(property_id,habitacion_id,nombre_huesped,email_huesped,telefono_huesped,
      fecha_entrada,fecha_salida,cantidad_huespedes,estado,notas,tarifa_noche,noches,precio_total,subtotal,
      moneda,iva_porcentaje,iva_importe,impuestos_desglosados,habitaciones_ids,habitaciones_detalle,servicios,canal_reserva,codigo_canal)
   values(pid,chosen[1],e->>'guest',nullif(e->>'mail',''),nullif(e->>'phone',''),first_day,last_day,guests,'confirmada',
      '[QA] Channex · '||code,round(lodging/(last_day-first_day),2),last_day-first_day,total,total,
      e->>'currency',0,0,false,chosen,details,'[]',origin,code) returning id into rid;
  else
   update public.reservas set habitacion_id=chosen[1],habitaciones_ids=chosen,habitaciones_detalle=details,
     nombre_huesped=coalesce(nullif(e->>'guest','Huésped OTA'),nombre_huesped),
     email_huesped=coalesce(nullif(e->>'mail',''),email_huesped),telefono_huesped=coalesce(nullif(e->>'phone',''),telefono_huesped),
     fecha_entrada=first_day,fecha_salida=last_day,cantidad_huespedes=guests,tarifa_noche=round(lodging/(last_day-first_day),2),
     noches=last_day-first_day,precio_total=total,subtotal=total
     where id=rid and property_id=pid;
  end if;

  insert into public.hotel_channel_booking_state(property_id,connection_id,reservation_id,booking_id,ota_reservation_code,
    channel_code,ota_name,currency,room_count,assignment_status,last_revision_id,last_revision_status,
    payment_collect,ota_commission,safe_metadata)
  values(pid,cid,rid,booking::text,code,source,origin,e->>'currency',cardinality(chosen),'assigned',revision::text,action,
    e->>'collect',(e->>'commission')::numeric,jsonb_build_object('lodging',lodging,'difference',total-lodging,
    'review_extras',coalesce((e->>'hasExtras')::boolean,false) or total<>lodging))
  on conflict(connection_id,ota_reservation_code) do update set room_count=excluded.room_count,
    last_revision_id=excluded.last_revision_id,last_revision_status=excluded.last_revision_status,
    payment_collect=excluded.payment_collect,ota_commission=excluded.ota_commission,safe_metadata=excluded.safe_metadata,updated_at=now()
  where hotel_channel_booking_state.property_id=excluded.property_id and hotel_channel_booking_state.reservation_id=excluded.reservation_id
    and hotel_channel_booking_state.booking_id=excluded.booking_id returning id into strict state_id;
  delete from public.hotel_channel_booking_rooms where booking_state_id=state_id;
  insert into public.hotel_channel_booking_rooms(booking_state_id,room_index,external_room_type_id,external_rate_plan_id,
   local_room_type_id,local_room_type,local_room_id,arrival_date,departure_date,guests,nightly_rate,lodging_amount,assignment_status)
   select state_id,idx::int,d->>'external_room_type_id',d->>'external_rate_plan_id',u.room_type_id,u.tipo,u.id,
    (d->>'fecha_entrada')::date,(d->>'fecha_salida')::date,(d->>'huespedes')::int,(d->>'tarifa_noche')::numeric,
    (e->'rooms'->(idx::int-1)->>'amount')::numeric,'assigned'
   from jsonb_array_elements(details) with ordinality x(d,idx) join public.habitaciones u
   on u.id=(d->>'habitacion_id')::bigint and u.property_id=pid;
 end if;
 insert into public.hotel_channel_inbox(property_id,connection_id,provider_event_id,event_type,external_reservation_id,
      channel_code,payload,status,reservation_id,processed_at)
 values(pid,cid,revision::text,'booking_'||action,code,source,
      jsonb_build_object('booking',booking,'time',event_at,'channel',link,'status',action),'processed',rid,now());
 update public.hotel_channel_connections set last_sync_at=now() where id=cid and property_id=pid;
 return jsonb_build_object('id',rid,'duplicate',false);
end $$;
revoke all on function public.hl_worker_import(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.hl_worker_import(uuid,jsonb) to service_role;
