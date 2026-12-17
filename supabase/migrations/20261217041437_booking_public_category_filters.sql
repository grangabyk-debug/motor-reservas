-- Only enrich public room categories already offered by this property.
do $change$
declare
 original text:=pg_get_functiondef('public.hl_public_booking_config(text)'::regprocedure);
 old_query text:=$old$  select coalesce(jsonb_agg(jsonb_build_object('name',q.name,'units',q.units,'from_price',q.from_price,'capacity',q.capacity) order by q.name),'[]'::jsonb) into v_room_types from (select coalesce(nullif(trim(h.tipo),''),'Habitación') name,count(*)::int units,min(coalesce(h.precio,0)) from_price,max(coalesce(h.capacidad,2))::int capacity from public.habitaciones h where h.property_id=e.property_id and coalesce(h.activa,true)=true and coalesce(h.online_bookable,true)=true group by coalesce(nullif(trim(h.tipo),''),'Habitación')) q;$old$;
 new_query text:=$new$  select coalesce(jsonb_agg(jsonb_build_object('name',q.name,'units',q.units,'from_price',q.from_price,'capacity',q.capacity,'amenities',coalesce(rt.amenities,'[]'::jsonb),'adults',rt.adults,'children',rt.children,'description',rt.description) order by q.name),'[]'::jsonb) into v_room_types from (select coalesce(nullif(trim(h.tipo),''),'Habitación') name,count(*)::int units,min(coalesce(h.precio,0)) from_price,max(coalesce(h.capacidad,2))::int capacity from public.habitaciones h where h.property_id=e.property_id and coalesce(h.activa,true)=true and coalesce(h.online_bookable,true)=true group by coalesce(nullif(trim(h.tipo),''),'Habitación')) q
  left join lateral (
    select t.amenities,t.adults,t.children,t.description from public.hotel_room_types t
    where t.property_id=e.property_id and t.active and t.online_bookable and trim(t.name)=q.name
    order by t.id limit 1
  ) rt on true
  where coalesce(e.room_type_rules->q.name->>'enabled','true') <> 'false';$new$;
begin
 if position(old_query in original)=0 then raise exception 'Booking config differs, review before deployment'; end if;
 execute replace(original,old_query,new_query);
end
$change$;