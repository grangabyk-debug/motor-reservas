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
  'sandbox',coalesce((select jsonb_agg(jsonb_build_object('plan',q.external_id,'room',mt.room,
     'currency',q.metadata->>'currency','occupancy',(q.metadata->>'occupancy')::int))
    from public.hotel_channel_hub_mappings q join mapped mt on
      q.local_key=concat_ws(':',mt.id::text,'qa',q.metadata->>'currency',q.metadata->>'occupancy')
    where q.entity_type='rate_plan' and q.hub_id=hid and q.property_id=pid
      and q.metadata @> '{"sandbox":true,"stop_sell":true}'::jsonb
      and q.metadata->>'currency'<>v_currency),'[]'::jsonb),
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
