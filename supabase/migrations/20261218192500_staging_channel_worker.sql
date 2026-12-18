-- Sandbox only. Install the schedule separately, only on the staging project.
create table if not exists private.hl_channel_runs (
 hub uuid primary key references public.hotel_channel_hubs(id) on delete cascade,
 external_id text not null, ticket uuid unique, lease uuid unique, expires timestamptz,
 finished timestamptz, report jsonb
);
revoke all on private.hl_channel_runs from public,anon,authenticated;

create or replace function private.hl_channel_ready(p_hub uuid,p_external text)
returns boolean language sql stable security definer set search_path=pg_catalog,pg_temp as $$
 select exists(select 1 from public.hotel_channel_hubs h
 where h.id=p_hub and h.external_property_id=p_external and h.provider='channex'
 and h.mode='staging' and h.status='staging'
 and private.hl_catalog_access(h.property_id,'core_pms')
 and private.hl_catalog_access(h.property_id,'channel_manager')
 and not exists(select 1 from public.hotel_channel_connections c
 where c.property_id=h.property_id and c.status='active'))
$$;
revoke all on function private.hl_channel_ready(uuid,text) from public,anon,authenticated;

create or replace function private.hl_channel_tick(p_hub uuid,p_endpoint text)
returns void language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare j record;
begin
 if p_endpoint is null or p_endpoint !~ '^https://[a-z0-9]+[.]supabase[.]co/functions/v1/hl-channel-sync-staging$' then raise exception 'bad_destination'; end if;
 for j in
  insert into private.hl_channel_runs as r(hub,external_id,ticket,expires)
  select h.id,h.external_property_id,gen_random_uuid(),now()+interval '50 seconds'
    from public.hotel_channel_hubs h
   where h.id=p_hub and h.mode='staging' and h.provider='channex' and h.external_property_id is not null
     and private.hl_channel_ready(h.id,h.external_property_id)
  on conflict (hub) do update set external_id=excluded.external_id,ticket=excluded.ticket,
    lease=null,expires=excluded.expires where r.expires is null or r.expires<now()
  returning ticket
 loop
   perform net.http_post(url:=p_endpoint,body:=jsonb_build_object('ticket',j.ticket),timeout_milliseconds:=50000);
 end loop;
end $$;
revoke all on function private.hl_channel_tick(uuid,text) from public,anon,authenticated;

create or replace function public.hl_worker_claim(p_ticket uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare j private.hl_channel_runs%rowtype; pid uuid;
begin
 update private.hl_channel_runs set ticket=null,lease=gen_random_uuid(),expires=now()+interval '85 seconds'
 where ticket=p_ticket and expires>now() and private.hl_channel_ready(hub,external_id)
 returning * into j;
 if not found then return null; end if;
 select property_id into strict pid from public.hotel_channel_hubs where id=j.hub;
 return jsonb_build_object('lease',j.lease,'pid',pid,'property',j.external_id);
end $$;
revoke all on function public.hl_worker_claim(uuid) from public,anon,authenticated;
grant execute on function public.hl_worker_claim(uuid) to service_role;

create or replace function public.hl_worker_inventory(p_lease uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare pid uuid; hid uuid; v_currency text; first_day date:=current_date;
begin
 select h.property_id,h.id into strict pid,hid from private.hl_channel_runs j
 join public.hotel_channel_hubs h on h.id=j.hub
 where j.lease=p_lease and j.expires>now() and private.hl_channel_ready(j.hub,j.external_id);
 select coalesce(settings#>>'{pricing,rate_currency}','ARS') into strict v_currency from public.property_settings where property_id=pid;
 return (with mapped as (
  select t.name,t.id,m.external_id room,p.external_id plan
  from public.hotel_room_types t
  left join public.hotel_channel_hub_mappings m on m.property_id=t.property_id and m.hub_id=hid and m.local_key=t.id::text and m.entity_type='room_type'
  left join public.hotel_channel_hub_mappings p on p.property_id=t.property_id and p.hub_id=hid and p.local_key=t.id::text and p.entity_type='rate_plan' and p.metadata->>'currency'=v_currency
  where t.property_id=pid and t.active and t.online_bookable
 ), inventory as materialized (
  select * from public.hl_channel_inventory_snapshot(pid,first_day,first_day+364)
 )
 select jsonb_build_object('currency',v_currency,'start',first_day,'end',first_day+364,
  'rooms',jsonb_agg(jsonb_build_object('room',m.room,'plan',m.plan,
    'days',(select jsonb_agg(jsonb_build_array(i.stay_date,i.base_price,
      case when i.stop_sell or i.base_price is null then 0 else i.available end) order by i.stay_date)
      from inventory i where i.room_type=m.name),
    'valid',not exists(select 1 from public.habitaciones u where u.property_id=pid and u.activa is not false and
        ((u.room_type_id=m.id and (u.tipo is distinct from m.name or u.online_bookable is not true)) or
         (u.tipo=m.name and u.room_type_id is distinct from m.id))))))
  from mapped m);
end $$;
revoke all on function public.hl_worker_inventory(uuid) from public,anon,authenticated;
grant execute on function public.hl_worker_inventory(uuid) to service_role;

create or replace function public.hl_worker_finish(p_lease uuid,p_report jsonb)
returns boolean language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare j private.hl_channel_runs%rowtype;
begin
 update private.hl_channel_runs set expires=null,lease=null,finished=now(),report=p_report
 where lease=p_lease and expires>now() returning * into j;
 if not found then return false; end if;
 update public.hotel_channel_hubs set diagnostics=coalesce(diagnostics,'{}'::jsonb) ||
   jsonb_build_object('automatic',p_report||jsonb_build_object('at',now()))
 where id=j.hub and external_property_id=j.external_id and mode='staging' and status='staging';
 return true;
end $$;
revoke all on function public.hl_worker_finish(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.hl_worker_finish(uuid,jsonb) to service_role;
