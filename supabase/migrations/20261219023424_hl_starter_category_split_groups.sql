-- Starter · capacity by night. Keep the public booking engine and the existing
-- reservation and room-block guards on the same inventory calculation.
CREATE OR REPLACE FUNCTION private.hl_lot2_pool(pid uuid, a date, b date, pickup uuid)
 RETURNS TABLE(night date, unit bigint)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare p record; last_day date; taken bigint[]; candidate bigint;
begin
 for p in
  select dt::date as day,x->>'category' as category,(x->>'places')::integer as places,x->>'key' as token, x->>'type_id' as type_key
  from public.reservas r cross join lateral jsonb_array_elements(r.planning_pending_rooms) x
  cross join lateral generate_series(greatest((x->>'start')::date,a)::timestamp,(least((x->>'end')::date,b)-1)::timestamp,interval '1 day') dt
  where r.property_id=pid and r.planning_pending_rooms<>'[]'::jsonb and not r.no_show and r.estado in ('confirmada','tentativa','pendiente')
    and r.fecha_entrada<b and r.fecha_salida>a
  union all
  select dt::date,g.room_type,1,g.id::text||':'||seq::text,null::text
  from public.hotel_group_inventory_blocks g
  join public.hotel_groups h0 on h0.id=g.group_id and h0.property_id=pid and h0.status not in ('completed','cancelled')
  cross join lateral generate_series(greatest(g.arrival_date,a)::timestamp,(least(g.departure_date,b)-1)::timestamp,interval '1 day') dt
  cross join lateral generate_series(1,g.quantity-case when g.id=pickup then 1 else 0 end) seq
  where g.property_id=pid and g.status='firm' and g.arrival_date<b and g.departure_date>a
   and (g.release_date is null or g.release_date>=public.hl_operational_date(pid))
  order by day,places desc,type_key nulls last,token
 loop
  if last_day is distinct from p.day then taken:='{}';last_day:=p.day;end if;
  select h.id into candidate from public.habitaciones h where h.property_id=pid and h.activa and h.tipo=p.category and (p.type_key is null or h.room_type_id::text=p.type_key)
   and h.capacidad>=p.places and h.estado not in ('mantenimiento','fuera_servicio') and not(h.id=any(taken))
   and not exists(select from public.bloqueos l where l.property_id=pid and l.habitacion_id=h.id and l.fecha_desde<=p.day and l.fecha_hasta>p.day)
   and not exists(select from public.reservas z where z.property_id=pid and not z.no_show and z.estado not in ('cancelada','fusionada','finalizada')
    and h.id=any(z.habitaciones_ids||array[z.habitacion_id])
    and public.hl_reservation_room_start_date(z.habitaciones_detalle,h.id,z.fecha_entrada)-case when z.early_checkin then 1 else 0 end<=p.day
    and (public.hl_reservation_room_effective_end_date(z.habitaciones_detalle,z.room_checkout_dates,h.id,z.fecha_salida)+case when z.late_checkout or z.tipo_estadia='day_use' then 1 else 0 end)>p.day)
   order by h.capacidad,coalesce(h.online_bookable,true),h.id limit 1;
  if candidate is null then raise exception using errcode='23P01',message=format('Falta cupo de %s para el %s. Revisá los cupos y las habitaciones sin asignar.',p.category,p.day);end if;
  taken:=array_append(taken,candidate);night:=p.day;unit:=candidate;return next;
 end loop;
end $function$;
revoke all on function private.hl_lot2_pool(uuid,date,date,uuid) from public,anon,authenticated;
create or replace function private.hl_planning_pool(pid uuid,a date,b date)
returns table(night date,unit bigint) language sql stable security invoker set search_path=''
as $$select * from private.hl_lot2_pool(pid,a,b,null)$$;
revoke all on function private.hl_planning_pool(uuid,date,date) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION private.hl_validate_direct_plan_booking()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 age_limit int; bed_count int; free_count int; child_count int;
 d jsonb; p public.hotel_direct_rate_plans%rowtype; q jsonb; plan_id uuid;
 lines jsonb:='[]'; rid bigint; pax integer; n int:=0; nights int; lodging numeric:=0; avg_sum numeric:=0; sold int; original jsonb; revised jsonb;
begin
 if tg_op='UPDATE' then
 if exists(select from private.hl_repricing_scope where tx=txid_current() and res_id=old.id) and new.property_id=old.property_id then return new;end if;
  select jsonb_agg(jsonb_build_array(x->'habitacion_id',x->'huespedes',x->'shared_children',x->'child_ages_months',x->'direct_rate_plan_snapshot') order by x->>'habitacion_id') into original
  from jsonb_array_elements(old.habitaciones_detalle) x where x->'direct_rate_plan_snapshot'->>'id' is not null;
  select jsonb_agg(jsonb_build_array(x->'habitacion_id',x->'huespedes',x->'shared_children',x->'child_ages_months',x->'direct_rate_plan_snapshot') order by x->>'habitacion_id') into revised
  from jsonb_array_elements(new.habitaciones_detalle) x where x->'direct_rate_plan_snapshot'->>'id' is not null;
  if original is distinct from revised then raise exception 'Revisá el plan contratado antes de modificar las habitaciones.';end if;
  if original is not null then
   if (new.property_id,new.habitacion_id,new.habitaciones_ids,new.fecha_entrada,new.fecha_salida,new.cantidad_huespedes,new.moneda) is distinct from (old.property_id,old.habitacion_id,old.habitaciones_ids,old.fecha_entrada,old.fecha_salida,old.cantidad_huespedes,old.moneda) then raise exception 'El cambio requiere volver a cotizar el plan contratado.';end if;
   if (old.estado='cancelada' or coalesce(old.no_show,false)) and new.estado<>'cancelada' and not coalesce(new.no_show,false) then raise exception 'Para reactivar una reserva con plan, revisá su cupo y creá una nueva reserva.';end if;
  end if;
  return new;
 end if;
 if exists(select from jsonb_array_elements(new.habitaciones_detalle) x where x ? 'child_ages_months' or x ? 'shared_children') then
  age_limit:=coalesce((select free_through_months from public.hl_reception_child_policy where property_id=new.property_id),36);
  for d in select value from jsonb_array_elements(new.habitaciones_detalle) loop
   if jsonb_typeof(d->'child_ages_months') is distinct from 'array' or exists(select from jsonb_array_elements_text(d->'child_ages_months') a where a is null or a !~ '^[0-9]{1,3}$' or a::int>215) then raise exception 'Revisá las edades de los menores.';end if;
   child_count:=jsonb_array_length(d->'child_ages_months');
   select count(*) into free_count from jsonb_array_elements_text(d->'child_ages_months') age where age::int<=age_limit;
   bed_count:=(d->>'huespedes')::int-free_count;
   if (d->>'shared_children')::int is distinct from free_count or (d->>'menores')::int is distinct from child_count or (d->>'adultos')::int is distinct from (d->>'huespedes')::int-child_count or (d->>'adultos')::int<free_count or bed_count is null or bed_count<0 or not exists(select from public.habitaciones h where h.id=(d->>'habitacion_id')::bigint and h.property_id=new.property_id and bed_count<=h.capacidad) then raise exception 'Cambió la política de menores o la capacidad. Revisá los huéspedes y las edades.';end if;
   n:=n+(d->>'huespedes')::int;
  end loop;
  -- Both segments have passed the age and capacity checks above.
  -- Only count a second room once for a continuous stay of the same party.
  if jsonb_array_length(new.habitaciones_detalle)=2 and cardinality(new.habitaciones_ids)=2
     and new.habitacion_id=new.habitaciones_ids[1] and new.habitaciones_ids[1]<>new.habitaciones_ids[2]
     and (new.habitaciones_detalle#>>'{0,habitacion_id}')::bigint=new.habitaciones_ids[1]
     and (new.habitaciones_detalle#>>'{1,habitacion_id}')::bigint=new.habitaciones_ids[2]
     and new.habitaciones_detalle#>>'{0,planning_chain}'=new.habitaciones_detalle#>>'{1,planning_chain}'
     and new.habitaciones_detalle#>>'{0,segment_role}'='active_room' and new.habitaciones_detalle#>>'{1,segment_role}'='scheduled_room'
     and new.habitaciones_detalle#>'{0,child_ages_months}'=new.habitaciones_detalle#>'{1,child_ages_months}'
     and (new.habitaciones_detalle#>>'{0,huespedes}')::int=(new.habitaciones_detalle#>>'{1,huespedes}')::int
     and (new.habitaciones_detalle#>>'{0,fecha_entrada}')::date=new.fecha_entrada
     and (new.habitaciones_detalle#>>'{0,fecha_salida}')::date=(new.habitaciones_detalle#>>'{1,fecha_entrada}')::date
     and (new.habitaciones_detalle#>>'{0,fecha_salida}')::date>new.fecha_entrada
     and (new.habitaciones_detalle#>>'{0,fecha_salida}')::date<new.fecha_salida
     and (new.habitaciones_detalle#>>'{1,fecha_salida}')::date=new.fecha_salida then
   n:=(new.habitaciones_detalle#>>'{0,huespedes}')::int;
  end if;
  if n is distinct from new.cantidad_huespedes then raise exception 'El total de pasajeros no coincide.';end if;
  n:=0;
 end if;
 if not exists(select from jsonb_array_elements(new.habitaciones_detalle) x where x->'direct_rate_plan_snapshot'->>'id' is not null or x ? 'occupancy_fee') then return new;end if;
 nights:=new.fecha_salida-new.fecha_entrada;
 if jsonb_array_length(new.habitaciones_detalle) not between 1 and 5 or cardinality(new.habitaciones_ids) is distinct from jsonb_array_length(new.habitaciones_detalle) or new.voucher_id is not null or coalesce(new.descuento_importe,0)<>0 or coalesce(new.tipo_estadia,'overnight')<>'overnight' or nights<=0 then raise exception 'Revisá las habitaciones y los descuentos de la reserva.';end if;
 -- Serialize in a stable order for bookings with several plans.
 for plan_id in select distinct (x->'direct_rate_plan_snapshot'->>'id')::uuid from jsonb_array_elements(new.habitaciones_detalle) x where x->'direct_rate_plan_snapshot'->>'id' is not null order by 1 loop
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_direct_plan:'||plan_id::text,0));
 end loop;
 for d in select value from jsonb_array_elements(new.habitaciones_detalle) loop
  rid:=(d->>'habitacion_id')::bigint; pax:=(d->>'huespedes')::int;
  if rid is null or not (rid=any(new.habitaciones_ids)) or exists(select from jsonb_array_elements(lines) l where l->>'habitacion_id'=rid::text) or pax is null or pax<0 or coalesce((d->>'fecha_entrada')::date,new.fecha_entrada)<>new.fecha_entrada or coalesce((d->>'fecha_salida')::date,new.fecha_salida)<>new.fecha_salida then raise exception 'Revisá la distribución por habitación.';end if;
  n:=n+pax;pax:=pax-coalesce((d->>'shared_children')::int,0);plan_id:=(d->'direct_rate_plan_snapshot'->>'id')::uuid;
  if plan_id is null and d ? 'occupancy_fee' then
   q:=private.hl_occupancy_quote(new.property_id,rid,new.fecha_entrada,new.fecha_salida,pax,coalesce((d->>'menores')::int,0)-coalesce((d->>'shared_children')::int,0),new.moneda,null);
   if q is null or (d->>'occupancy_fee')::numeric is distinct from (q->>'occupancy_fee')::numeric or abs(coalesce((d->>'tarifa_noche')::numeric,-1)-(q->>'average')::numeric)>.00001 then raise exception 'La tarifa por ocupación cambió. Revisá las habitaciones.';end if;
   lodging:=lodging+(q->>'net_total')::numeric;
   d:=d||jsonb_build_object('tarifa_fuente',q->>'source','tarifa_manual',false,'tarifa_base_noche',(q->>'base_average')::numeric,'rate_plan_adjustment_booked_per_night',(q->>'average')::numeric-(q->>'base_average')::numeric,'tarifas_por_noche',q->'nightly');
  elsif plan_id is null then
   if coalesce((d->>'tarifa_noche')::numeric,-1)<0 then raise exception 'Precio inválido';end if;
   if d->>'tarifa_fuente' is distinct from 'manual' then
    d:=d||jsonb_build_object('tarifa_fuente',(select case when count(distinct rate_source)=1 then min(rate_source) else 'mixed' end from private.hl_calendar_room_nightly_pricing(new.property_id,rid,new.fecha_entrada,new.fecha_salida)),'tarifa_manual',false,'tarifa_base_noche',(d->>'tarifa_noche')::numeric,'rate_plan_adjustment_booked_per_night',0);
   end if;
   lodging:=lodging+(d->>'tarifa_noche')::numeric*nights;
  else
   select * into p from public.hotel_direct_rate_plans where property_id=new.property_id and id=plan_id for share;
   if not found then raise exception 'Plan tarifario no disponible.';end if;
   select count(*) into sold from jsonb_array_elements(new.habitaciones_detalle) l where l->'direct_rate_plan_snapshot'->>'id'=plan_id::text;
   q:=private.hl_plan_room_quote(p,rid,new.fecha_entrada,new.fecha_salida,pax,new.moneda,d->>'direct_plan_code');
   if q is not null and d ? 'occupancy_checked' then
    q:=private.hl_occupancy_quote(new.property_id,rid,new.fecha_entrada,new.fecha_salida,pax,coalesce((d->>'menores')::int,0)-coalesce((d->>'shared_children')::int,0),new.moneda,q);
    if (q->>'occupancy_fee')::numeric is distinct from (d->>'occupancy_fee')::numeric or d->'direct_rate_plan_snapshot'->>'board_basis' is distinct from p.board_basis then raise exception 'Revisá los adicionales y el régimen de comidas.';end if;
   end if;
   if q is null or sold>(q->>'remaining')::int or abs(coalesce((d->>'tarifa_noche')::numeric,-1)-(q->>'average')::numeric)>.005 then raise exception 'HL_BOOKING_PRICE_CHANGED: El precio o el cupo cambió. Volvé a consultar las tarifas.';end if;
   if p.cancellation_policy_id is not null and (new.cancellation_policy_id is distinct from p.cancellation_policy_id or not exists(select from public.hotel_cancellation_policies where property_id=new.property_id and id=p.cancellation_policy_id and active and archived_at is null)) then raise exception 'Revisá la política de cancelación del plan.';end if;
   lodging:=lodging+(q->>'net_total')::numeric;
   d:=(d-'direct_plan_code')||jsonb_build_object('rate_plan_id',p.id,'rate_plan_name',p.public_name,'direct_rate_plan_snapshot',q->'snapshot','tarifa_fuente',q->>'source','tarifa_manual',false,'tarifa_base_noche',(q->>'base_average')::numeric,'rate_plan_adjustment_booked_per_night',(q->>'average')::numeric-(q->>'base_average')::numeric,'tarifas_por_noche',q->'nightly');

  end if;
  avg_sum:=avg_sum+(d->>'tarifa_noche')::numeric;
  lines:=lines||jsonb_build_array(d-'direct_plan_code');
 end loop;
 if n is distinct from new.cantidad_huespedes or abs(coalesce(new.subtotal,0)-lodging)>.005 or abs(coalesce(new.tarifa_noche,0)-avg_sum)>.005 then raise exception 'El total o la ocupación no coinciden con las habitaciones.';end if;
 new.habitaciones_detalle:=lines;return new;
end $function$;
-- A firm allotment is commercial stock. Tentative quotes stay informational.
create or replace function private.hl_validate_firm_hold()
returns trigger language plpgsql security definer set search_path='' as $$
declare g public.hotel_groups; today date;
begin
 if new.status<>'firm' then return new;end if;
 select * into g from public.hotel_groups where id=new.group_id and property_id=new.property_id for share;
 today:=public.hl_operational_date(new.property_id);
 if g.id is null or g.status in ('completed','cancelled') or g.arrival_date is null or g.departure_date is null
  or new.arrival_date<greatest(today,g.arrival_date) or new.departure_date>g.departure_date
  or new.departure_date-new.arrival_date not between 1 and 365 or new.release_date is null
  or new.release_date not between today and new.arrival_date or new.quantity not between 1 and 250
  or not exists(select from public.habitaciones h where h.property_id=new.property_id and h.activa and h.tipo=new.room_type)
 then raise exception 'Revisá la categoría, las fechas del grupo, el vencimiento y la cantidad de habitaciones.';end if;
 perform pg_advisory_xact_lock(hashtextextended('planning-pool:'||new.property_id::text,0));
 perform 1 from private.hl_planning_pool(new.property_id,new.arrival_date,new.departure_date);
 return new;
exception when exclusion_violation then
 raise exception 'La categoría no tiene cupo libre para todas las noches elegidas.';
end $$;
revoke all on function private.hl_validate_firm_hold() from public,anon,authenticated;
create trigger hl_validate_firm_hold after insert or update of group_id,property_id,quantity,room_type,release_date,status,arrival_date,departure_date
 on public.hotel_group_inventory_blocks for each row execute function private.hl_validate_firm_hold();

create or replace function private.hl_group_dates_hold()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status in ('completed','cancelled') then
  update public.hotel_group_inventory_blocks set status='released',updated_at=now()
   where property_id=new.property_id and group_id=new.id and status in ('tentative','firm');
 elsif exists(select from public.hotel_group_inventory_blocks b where b.property_id=new.property_id and b.group_id=new.id
  and b.status='firm' and b.release_date>=public.hl_operational_date(new.property_id)
  and (new.arrival_date is null or new.departure_date is null or b.arrival_date<new.arrival_date or b.departure_date>new.departure_date))
 then raise exception 'Liberá los cupos que quedan fuera de las nuevas fechas antes de guardar.';end if;
 return new;
end $$;
revoke all on function private.hl_group_dates_hold() from public,anon,authenticated;
create trigger hl_group_dates_hold after update of status,arrival_date,departure_date on public.hotel_groups for each row execute function private.hl_group_dates_hold();

-- Read a date window, returning only inventory and authorized pickup options.
create or replace function private.hl_starter_capacity(pid uuid,a date,b date,pickup uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare holds jsonb:='[]'; stock jsonb; today date;
begin
 if auth.uid() is null or not coalesce(private.hl_operational_property_access(pid),false)
 then raise exception 'Sin acceso al inventario.' using errcode='42501';end if;
 if a is null or b is null or b-a not between 1 and 365 then raise exception 'Revisá las fechas de estadía.';end if;
 today:=public.hl_operational_date(pid);
 if private.property_has_module(pid,'groups') and private.user_has_property_role(pid,array['owner','manager','admin','reception','night_audit']) then
  select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'group_id',g.group_id,'name',h.name,'category',g.room_type,'quantity',g.quantity,'release',g.release_date) order by h.name,g.room_type,g.id),'[]'::jsonb)
  into holds from public.hotel_group_inventory_blocks g join public.hotel_groups h on h.property_id=pid and h.id=g.group_id
  where g.property_id=pid and g.status='firm' and h.status not in ('completed','cancelled') and g.release_date>=today and g.arrival_date=a and g.departure_date=b;
 end if;
 if pickup is not null and not exists(select from jsonb_array_elements(holds) v where v->>'id'=pickup::text) then pickup:=null;end if;
 select coalesce(jsonb_agg(jsonb_build_object('habitacion_id',unit,'fecha_desde',night,'fecha_hasta',night+1)),'[]'::jsonb)
  into stock from private.hl_lot2_pool(pid,greatest(a,today),b,pickup);
 return jsonb_build_object('blocks',stock,'holds',holds,'pickup',pickup,'today',today,
 'can_defer',coalesce(private.hl_operational_property_role(pid,array['owner','manager','reception','admin']),false));
end $$;
create or replace function public.hl_starter_capacity(pid uuid,a date,b date,pickup uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$select private.hl_starter_capacity(pid,a,b,pickup)$$;
revoke all on function public.hl_starter_capacity(uuid,date,date,uuid),private.hl_starter_capacity(uuid,date,date,uuid) from public,anon,authenticated;
grant execute on function public.hl_starter_capacity(uuid,date,date,uuid),private.hl_starter_capacity(uuid,date,date,uuid) to authenticated;

-- One transaction: consume a unit if requested, price and store the reservation
-- through its normal RLS path, then optionally move it into Planning's pool.
create or replace function public.hl_starter_reserve(booking jsonb,defer_room boolean,pickup uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare pid uuid:=(booking->>'property_id')::uuid; start_at date:=(booking->>'fecha_entrada')::date; end_at date:=(booking->>'fecha_salida')::date;
 h public.habitaciones; blk public.hotel_group_inventory_blocks; r public.reservas; d jsonb:=booking#>'{habitaciones_detalle,0}'; result jsonb;
begin
 if auth.uid() is null or (booking->>'user_id')::uuid is distinct from auth.uid() or
  not coalesce(private.hl_operational_property_role(pid,array['owner','admin','manager','reception','night_audit']),false)
 then raise exception 'Sin permiso para crear reservas.' using errcode='42501';end if;
 if coalesce((booking->>'no_show')::boolean,false) or booking->>'estado' not in ('pendiente','tentativa','confirmada')
   or start_at<public.hl_operational_date(pid) or end_at-start_at not between 1 and 365 or booking->>'tipo_estadia' is distinct from 'overnight'
   or jsonb_array_length(booking->'habitaciones_ids') is distinct from 1 or jsonb_array_length(booking->'habitaciones_detalle') is distinct from 1
   or booking->>'habitacion_id' is distinct from d->>'habitacion_id' or booking->>'habitacion_id' is distinct from booking#>>'{habitaciones_ids,0}'
   or (d->>'fecha_entrada')::date is distinct from start_at or (d->>'fecha_salida')::date is distinct from end_at
   or d ? 'planning_chain' or d ? 'segment_role' or (defer_room and d->'direct_rate_plan_snapshot'->>'id' is not null)
   or (d->>'huespedes')::int is distinct from (booking->>'cantidad_huespedes')::int
 then raise exception 'Elegí una unidad por categoría y una estadía válida.';end if;
 select * into h from public.habitaciones where property_id=pid and id=(d->>'habitacion_id')::bigint and activa
  and estado not in ('mantenimiento','fuera_servicio') and capacidad>=(d->>'huespedes')::int-coalesce((d->>'shared_children')::int,0);
 if not found or nullif(trim(h.tipo),'') is null or h.tipo is distinct from d->>'categoria_vendida' then raise exception 'La categoría o la capacidad cambió.';end if;
 booking:=booking-'group_id';
 if pickup is not null then
  if not coalesce(private.property_has_module(pid,'groups'),false) then raise exception 'Sin permiso para grupos.' using errcode='42501';end if;
  select * into blk from public.hotel_group_inventory_blocks where id=pickup and property_id=pid and status='firm' and room_type=h.tipo
    and arrival_date=start_at and departure_date=end_at and release_date>=public.hl_operational_date(pid) for update;
  if not found then raise exception 'El cupo cambió, venció o no coincide con la categoría y las fechas.';end if;
  perform 1 from public.hotel_groups where property_id=pid and id=blk.group_id and status not in ('completed','cancelled') for update;
  if not found then raise exception 'El grupo ya no está activo.';end if;
  update public.hotel_group_inventory_blocks set quantity=greatest(1,quantity-1),status=case when quantity=1 then 'released' else 'firm' end,updated_at=now()
    where id=pickup and property_id=pid;
  if not found then raise exception 'No se pudo tomar el cupo.';end if;
  -- hl_link_group attaches the new reservation under the same transaction.
 end if;
 r:=public.hl_create_reservation_atomic(booking,'[]'::jsonb);
 if r.id is null or r.property_id is distinct from pid then raise exception 'No se pudo crear la reserva.';end if;
 if pickup is not null then
  perform public.hl_link_group(pid,blk.group_id,r.numero_reserva);
  insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id)
    values(pid,r.id,'room','Cupo de grupo utilizado',h.tipo,jsonb_build_object('block_id',pickup,'group_id',blk.group_id),auth.uid());
 end if;
 if defer_room then
  select * into strict r from public.reservas where property_id=pid and id=r.id;
  result:=public.hl_planning_room_action(pid,r.id,r.planning_revision,'unassign',h.id,null,null,'Venta por categoría · Asignar antes del ingreso');
  if result->>'remaining_pending' is distinct from '1' then raise exception 'No se pudo reservar el cupo sin asignar.';end if;
 end if;
 return jsonb_build_object('id',r.id,'deferred',defer_room,'group_id',blk.group_id);
end $$;
revoke all on function public.hl_starter_reserve(jsonb,boolean,uuid) from public,anon,authenticated;
grant execute on function public.hl_starter_reserve(jsonb,boolean,uuid) to authenticated;
-- One reservation for a continuous two-leg base-rate stay. Preserve old pairs.
create or replace function public.hl_starter_split(first_stay jsonb,second_stay jsonb,expected numeric)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 pid uuid:=(first_stay->>'property_id')::uuid; chain uuid:=gen_random_uuid();
 first_id bigint:=(first_stay->>'habitacion_id')::bigint; last_id bigint:=(second_stay->>'habitacion_id')::bigint;
 a date:=(first_stay->>'fecha_entrada')::date; b date:=(second_stay->>'fecha_salida')::date; cut date:=(first_stay->>'fecha_salida')::date;
 k text; x jsonb; d jsonb; parts jsonb:='[]'; h public.habitaciones; r public.reservas; start_at date; end_at date;
 source text; n int; net numeric; sum_net numeric:=0; sum_rates numeric:=0; person_count integer:=(first_stay->>'cantidad_huespedes')::int;
begin
 if auth.uid() is null or (first_stay->>'user_id')::uuid is distinct from auth.uid()
   or not coalesce(private.hl_operational_property_role(pid,array['owner','manager','admin','reception','night_audit']),false)
 then raise exception 'Sin acceso a esta propiedad.' using errcode='42501';end if;
 foreach k in array array['property_id','user_id','moneda','nombre_huesped','cantidad_huespedes','canal_reserva','cancellation_policy_id','estado'] loop
  if nullif(first_stay->>k,'') is null or first_stay->>k is distinct from second_stay->>k then raise exception 'Revisá los datos comunes de la estadía.';end if;
 end loop;
 if not coalesce(first_id<>last_id and a>=public.hl_operational_date(pid) and a<cut and cut<b and b-a<=30 and person_count>=1
  and first_stay->>'estado' in ('confirmada','pendiente','tentativa') and (second_stay->>'fecha_entrada')::date=cut
  and first_stay#>'{habitaciones_detalle,0,child_ages_months}' is not distinct from second_stay#>'{habitaciones_detalle,0,child_ages_months}',false)
 then raise exception 'Los dos tramos deben cubrir la estadía completa con los mismos huéspedes.';end if;
 foreach x in array array[first_stay,second_stay] loop
  d:=x#>'{habitaciones_detalle,0}'; start_at:=(x->>'fecha_entrada')::date; end_at:=(x->>'fecha_salida')::date;
  if x->>'tipo_estadia' is distinct from 'overnight' or jsonb_array_length(x->'habitaciones_detalle') is distinct from 1
   or jsonb_array_length(x->'habitaciones_ids') is distinct from 1 or x#>>'{habitaciones_ids,0}' is distinct from x->>'habitacion_id'
   or d->>'habitacion_id' is distinct from x->>'habitacion_id' or (d->>'huespedes')::int is distinct from person_count
   or d ?| array['occupancy_fee','planning_chain','segment_role','direct_rate_plan_snapshot','rate_plan_id','checked_in_at']
   or coalesce((x->>'descuento_importe')::numeric,0)<>0 or coalesce(jsonb_array_length(x->'servicios'),0)<>0 or x->>'group_id' is not null
  then raise exception 'Elegí tarifa base sin extras ni descuentos para los dos tramos.';end if;
  select * into h from public.habitaciones where property_id=pid and id=(x->>'habitacion_id')::bigint
    and activa and estado not in ('mantenimiento','fuera_servicio') and capacidad>=person_count-coalesce((d->>'shared_children')::int,0);
  if not found then raise exception 'Revisá capacidad y disponibilidad de los dos tramos.';end if;
  perform private.hl_assert_rate_restrictions(pid,h.id,start_at,end_at);
  select count(price),sum(price),case when count(distinct rate_source)=1 then min(rate_source) else 'mixed' end
   into n,net,source from private.hl_calendar_room_nightly_pricing(pid,h.id,start_at,end_at);
  if n<>end_at-start_at or net is null or (x->>'subtotal') is null or abs(net-(x->>'subtotal')::numeric)>.005
    or source not in ('calendar_room','calendar_room_type','mixed')
  then raise exception 'Cambió la tarifa de un tramo. Volvé a consultar la estadía.';end if;
  d:=jsonb_build_object('habitacion_id',h.id,'nombre',h.nombre,'categoria_vendida',h.tipo,'categoria_asignada',h.tipo,
   'huespedes',person_count,'rooming',d->'rooming','adultos',d->'adultos','menores',d->'menores',
   'shared_children',d->'shared_children','child_ages_months',d->'child_ages_months',
   'fecha_entrada',start_at,'fecha_salida',end_at,'noches',n,'tarifa_noche',net/n,'tarifa_base_noche',net/n,'tarifa_fuente',source,
   'tarifa_manual',false,'planning_chain',chain,'split_effective_date',cut)
   ||case when h.id=first_id then jsonb_build_object('segment_role','active_room','moved_to_room_id',last_id,'planning_move_out',cut)
     else jsonb_build_object('segment_role','scheduled_room','moved_from_room_id',first_id,'scheduled_move',true) end;
  parts:=parts||jsonb_build_array(jsonb_strip_nulls(d));sum_net:=sum_net+net;sum_rates:=sum_rates+net/n;
 end loop;
 r:=public.hl_create_reservation_atomic(first_stay||jsonb_build_object('habitaciones_ids',array[first_id,last_id],
  'habitaciones_detalle',parts,'fecha_salida',b,'noches',b-a,'tarifa_noche',sum_rates,'subtotal',sum_net,
  'precio_sin_impuestos_nacionales',sum_net,'precio_total',sum_net,'no_show',false),'[]'::jsonb);
 if r.id is null or r.property_id is distinct from pid or r.precio_total is distinct from expected
   or r.habitaciones_ids is distinct from array[first_id,last_id] or r.cantidad_huespedes is distinct from person_count
   or r.noches<>b-a or r.habitaciones_detalle#>>'{1,planning_chain}' is distinct from chain::text
 then raise exception 'Cambió el total o la distribución. Actualizá la propuesta.';end if;
 return jsonb_build_object('id',r.id,'number',r.numero_reserva,'chain',chain,'total',r.precio_total);
end $$;
revoke all on function public.hl_starter_split(jsonb,jsonb,numeric) from public,anon,authenticated;
grant execute on function public.hl_starter_split(jsonb,jsonb,numeric) to authenticated;
-- Consolidate only the group's own folios. Never move a charge between reservations.
create or replace function public.hl_group_statement(pid uuid,gid uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare rows_out jsonb; g public.hotel_groups; access_ok boolean;
begin
 access_ok:=private.property_has_module(pid,'groups') and private.property_has_module(pid,'finance')
  and private.hl_operational_property_role(pid,array['owner','admin','manager','reception','night_audit']);
 if auth.uid() is null or not coalesce(access_ok,false) then raise exception 'Sin acceso a la cuenta grupal.' using errcode='42501';end if;
 select * into strict g from public.hotel_groups where property_id=pid and id=gid;
 with linked as (
  select id,numero_reserva,nombre_huesped,estado,moneda,precio_total,descuento_importe,fecha_entrada,fecha_salida from public.reservas
  where property_id=pid and group_id=gid and merged_into_id is null and not coalesce(no_show,false) and estado not in ('cancelada','fusionada','anulada')
 ), lines as (
  select i.*,f.payer_type,f.payer_name,f.status as folio_status,f.currency as folio_currency,
   f.payer_type='company' and f.label='Alojamiento del grupo' as company
  from public.hotel_folio_items i join linked r on r.id=i.reservation_id
   join public.hotel_folios f on f.id=i.folio_id and f.reservation_id=r.id and f.property_id=pid and f.status<>'void'
  where i.property_id=pid and i.status='active'
 ), grouped as (
  select l.reservation_id, sum(l.total) as total,
   bool_or(l.currency is distinct from r.moneda or l.folio_currency is distinct from r.moneda) as mixed,
   coalesce(sum(l.total) filter(where l.source_type='lodging'),0) lodging,
   coalesce(sum(l.total) filter(where l.company),0) allocated,
   bool_or(l.currency is distinct from r.moneda or l.folio_currency is distinct from r.moneda or l.total<0
    or l.invoice_document_id is not null or l.folio_status<>'open' or l.payer_type<>'guest') protected,
   jsonb_agg(jsonb_build_array(l.id,l.folio_id,l.total) order by l.id) filter(where l.source_type='lodging' and l.total>0) as selection
   from lines l join linked r on r.id=l.reservation_id group by l.reservation_id
 ), amounts as (
  select r.*,case when not s.mixed then s.lodging end lodging,case when not s.mixed then s.allocated end allocated,case when not s.mixed then s.total end total,s.selection,s.mixed,
   (not s.protected and coalesce(r.descuento_importe,0)=0 and s.lodging>0 and s.total=r.precio_total and r.estado in ('pendiente','confirmada','tentativa','alojado')
    and g.status not in ('cancelled','completed') and not exists(select from public.pagos p where p.property_id=pid and p.reserva_id=r.id)
    and not exists(select from public.hotel_finance_documents fd where fd.property_id=pid and fd.reservation_id=r.id and fd.status<>'void')) as eligible,
   (select coalesce(sum(x.amount),0) from public.hotel_folio_payment_allocations x
     join public.hotel_folios f on f.property_id=pid and f.id=x.folio_id and f.reservation_id=r.id and f.status<>'void'
     where x.property_id=pid and x.reservation_id=r.id and f.payer_type='company' and f.label='Alojamiento del grupo' and x.currency=r.moneda) as applied
  from linked r left join grouped s on s.reservation_id=r.id
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'number',numero_reserva,'guest',nombre_huesped,'currency',moneda,'total',total,
  'mixed',mixed,'lodging',lodging,'company',allocated,'applied',applied,'arrive',fecha_entrada,'leave',fecha_salida,
  'match',case when eligible then selection end) order by fecha_entrada,id),'[]'::jsonb) into rows_out from amounts;
 return rows_out;
end $$;
revoke all on function public.hl_group_statement(uuid,uuid) from public,anon,authenticated;
grant execute on function public.hl_group_statement(uuid,uuid) to authenticated;

create or replace function public.hl_group_route_lodging(pid uuid,gid uuid,payer text,targets jsonb)
returns integer language plpgsql security invoker set search_path='' as $$
declare snapshot jsonb; request jsonb; item jsonb; rid bigint; target public.hotel_folios; src record; n int:=0;
begin
 if auth.uid() is null or not coalesce(private.property_has_module(pid,'groups') and private.property_has_module(pid,'finance')
    and private.hl_operational_property_role(pid,array['owner','admin','manager','reception','night_audit']),false)
 then raise exception 'Sin acceso a los folios del grupo.' using errcode='42501';end if;
 if jsonb_typeof(targets) is distinct from 'array' or jsonb_array_length(targets) not between 1 and 100
   or (select count(distinct x->>'id') from jsonb_array_elements(targets) x)<>jsonb_array_length(targets)
 then raise exception 'Seleccioná hasta 100 reservas distintas.';end if;
 perform pg_advisory_xact_lock(hashtextextended('hl_night_audit_ledger:'||pid::text,0));
 perform 1 from public.hotel_groups where id=gid and property_id=pid and name=payer and status not in ('completed','cancelled') for update;
 if not found then raise exception 'El grupo cambió. Actualizá la cuenta.';end if;
 perform 1 from public.reservas where property_id=pid and group_id=gid and id in(select (x->>'id')::bigint from jsonb_array_elements(targets) x) order by id for update;
 perform 1 from public.hotel_folio_items where property_id=pid and reservation_id in(select r.id from public.reservas r where r.group_id=gid and r.property_id=pid and r.id in(select (x->>'id')::bigint from jsonb_array_elements(targets) x)) order by id for update;
 snapshot:=public.hl_group_statement(pid,gid);
 for request in select value from jsonb_array_elements(targets) order by (value->>'id')::bigint loop
  rid:=(request->>'id')::bigint;
  select x into item from jsonb_array_elements(snapshot) x where x->>'id'=rid::text;
  if not found or jsonb_typeof(item->'match') is distinct from 'array' or item->'match' is distinct from request->'match'
    or item->>'currency' is distinct from request->>'currency' or item->'total' is distinct from request->'total'
  then raise exception 'Cambió una reserva, un pago o un comprobante. No se movieron cargos.';end if;
  target:=public.hl_create_reservation_folio(rid,'Alojamiento del grupo','company',payer);
  for src in select (x->>1)::uuid origin,array_agg((x->>0)::uuid) ids from jsonb_array_elements(item->'match') x group by 1 loop
   if public.hl_move_folio_items_v3(src.origin,target.id,src.ids) is distinct from cardinality(src.ids)
   then raise exception 'No se pudo mover todo el alojamiento.';end if;
  end loop;
  n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function public.hl_group_route_lodging(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.hl_group_route_lodging(uuid,uuid,text,jsonb) to authenticated;
