-- BORRADOR QA: no aplicar a producción; termina con rollback.
begin;

-- Reserva los incrementos de inventario por propiedad para evitar altas simultáneas
-- que superen el límite. Los hoteles antiguos sin plan Base quedan intactos.
create or replace function private.hl_enforce_launch_room_capacity()
returns trigger language plpgsql security definer set search_path to ''
as $$
declare
  v_sub public.hotel_subscriptions%rowtype;
  v_count integer;
  v_limit integer;
begin
  if not coalesce(new.activa,true) then return new; end if;
  if tg_op='UPDATE' then
    if coalesce(old.activa,true) and new.property_id=old.property_id then return new; end if;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl-room-capacity:'||new.property_id::text,0));
  select s.* into v_sub from public.hotel_subscriptions s
    where s.property_id=new.property_id order by s.created_at desc,s.id desc limit 1;
  if not found or v_sub.plan_code is distinct from 'base' then return new; end if;
  v_limit:=least(coalesce(v_sub.room_limit,15),15);
  select count(*) into v_count from public.habitaciones h
    where h.property_id=new.property_id and coalesce(h.activa,true);
  if v_count>=v_limit then
    raise exception using errcode='23514',message=pg_catalog.format('El plan admite hasta %s habitaciones activas.',v_limit);
  end if;
  return new;
end
$$;
revoke all on function private.hl_enforce_launch_room_capacity() from public,anon,authenticated;
drop trigger if exists zz_hl_launch_room_capacity on public.habitaciones;
create trigger zz_hl_launch_room_capacity
before insert or update of activa,property_id on public.habitaciones
for each row execute function private.hl_enforce_launch_room_capacity();

-- Operaciones internas, no confundir con motores/portales de acceso por token.
-- Conservar los permisos de authenticated y service_role. Revisar llamadas de servidor.
revoke execute on function
 public.hl_add_room_to_reservation_with_plan_atomic(bigint,jsonb),
 public.hl_change_group_reservation_room_with_plan_atomic(bigint,bigint,bigint,boolean),
 public.hl_change_inhouse_occupancy_room_atomic(bigint,bigint,date,integer,integer,integer,numeric,text),
 public.hl_change_reservation_room_atomic(bigint,bigint,boolean),
 public.hl_extend_group_rooms_with_plan_atomic(bigint,bigint[],date),
 public.hl_extend_reservation_room_atomic(bigint,bigint,date),
 public.hl_merge_reservations_atomic(bigint,bigint),
 public.hl_planning_move_reservation_with_plan_atomic(bigint,bigint,date,date,boolean),
 public.hl_set_group_room_late_checkout_atomic(bigint,bigint,text,numeric)
from public,anon;
grant execute on function
 public.hl_add_room_to_reservation_with_plan_atomic(bigint,jsonb),
 public.hl_change_group_reservation_room_with_plan_atomic(bigint,bigint,bigint,boolean),
 public.hl_change_inhouse_occupancy_room_atomic(bigint,bigint,date,integer,integer,integer,numeric,text),
 public.hl_change_reservation_room_atomic(bigint,bigint,boolean),
 public.hl_extend_group_rooms_with_plan_atomic(bigint,bigint[],date),
 public.hl_extend_reservation_room_atomic(bigint,bigint,date),
 public.hl_merge_reservations_atomic(bigint,bigint),
 public.hl_planning_move_reservation_with_plan_atomic(bigint,bigint,date,date,boolean),
 public.hl_set_group_room_late_checkout_atomic(bigint,bigint,text,numeric)
to authenticated,service_role;

-- Quedan pendientes restricciones de suscripción en RLS/RPC completos,
-- verificación de concurrencia real y revisión de dependencias de funciones públicas.
rollback;
