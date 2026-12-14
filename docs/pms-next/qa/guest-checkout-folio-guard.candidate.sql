-- CANDIDATE ONLY: not a migration, not applied. Validate with isolated fixtures before promoting.
CREATE OR REPLACE FUNCTION public.hl_checkout_reservation_guest_atomic(p_guest_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  g public.hotel_reservation_guests%rowtype;
  r public.reservas%rowtype;
  v_empty boolean:=false;
  v_timezone text:='America/Argentina/Buenos_Aires';
  v_local_date date;
  v_active_room integer:=0;
  v_active_total integer:=0;
  v_details jsonb;
  v_checkout_dates jsonb;
  v_room_result jsonb;
  v_reservation_id bigint;
  v_guest_property_id uuid;
begin
  if auth.uid() is null then raise exception using errcode='42501',message='Tenés que iniciar sesión.'; end if;
  -- Serialize on the reservation first, as the canonical room checkout does.
  select reservation_id, property_id into v_reservation_id, v_guest_property_id
    from public.hotel_reservation_guests where id=p_guest_id;
  if not found then raise exception using errcode='P0002',message='Pasajero inexistente.'; end if;
  select * into r from public.reservas where id=v_reservation_id and property_id=v_guest_property_id for update;
  if not found then raise exception using errcode='P0002',message='Reserva inexistente.'; end if;
  select * into g from public.hotel_reservation_guests where id=p_guest_id and reservation_id=r.id and property_id=r.property_id for update;
  if not found then raise exception using errcode='P0002',message='Pasajero inexistente o modificado. Actualizá la ficha.'; end if;
  if not private.hl_operational_property_role(r.property_id,array['owner','admin','manager','reception','night_audit']::text[]) then raise exception using errcode='42501',message='No tenés permisos para realizar el check-out.'; end if;
  if r.estado='cancelada' or coalesce(r.no_show,false) or r.estado='finalizada' then raise exception using errcode='P0001',message='La reserva no admite check-out de pasajeros.'; end if;
  if r.estado<>'alojado' then raise exception using errcode='P0001',message='Primero realizá el check-in de la reserva.'; end if;
  if g.room_id is not null and not private.hl_room_is_checked_in(r.habitaciones_detalle,g.room_id) then raise exception using errcode='P0001',message='Primero realizá el check-in de la habitación de este pasajero.'; end if;

  select coalesce(nullif(settings->'preferences'->>'timezone',''),'America/Argentina/Buenos_Aires') into v_timezone from public.property_settings where property_id=r.property_id;
  v_timezone:=coalesce(v_timezone,'America/Argentina/Buenos_Aires');
  begin v_local_date:=(now() at time zone v_timezone)::date;exception when others then v_local_date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date;end;

  v_local_date:=public.hl_operational_date(r.property_id);

  if g.room_id is not null and (coalesce(r.room_checkout_dates,'{}'::jsonb) ? g.room_id::text) then
    if g.checked_out_at is null then
      raise exception using errcode='P0001',message='La habitación ya está liberada pero este pasajero figura activo. Revisá la reserva antes de continuar.';
    end if;
    select count(*) into v_active_total from public.hotel_reservation_guests x
      where x.reservation_id=r.id and x.property_id=r.property_id and x.checked_out_at is null;
    return jsonb_build_object('guest_id',g.id,'room_id',g.room_id,'checked_out_at',g.checked_out_at,'room_empty',true,'room_released',true,'active_guests',v_active_total,'finalized',false);
  end if;

  if g.checked_out_at is null then
    -- Never infer that a room is empty from an incomplete passenger register.
    select count(*) into v_active_total from public.hotel_reservation_guests x
      where x.reservation_id=r.id and x.property_id=r.property_id and x.checked_out_at is null;
    if g.room_id is null or coalesce(r.cantidad_huespedes,0)>v_active_total then
      raise exception using errcode='P0001',message='La lista de pasajeros está incompleta. Completá los pasajeros o gestioná el check-out de la habitación.';
    end if;
    update public.hotel_reservation_guests
    set checked_out_at=now(),checked_out_by=auth.uid(),stay_to=greatest(coalesce(stay_from,r.fecha_entrada),v_local_date),updated_at=now()
    where id=g.id returning * into g;
    insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id)
    values(r.property_id,r.id,'guest_checkout','Check-out de pasajero',coalesce(g.full_name,'Pasajero')||' realizó check-out.',jsonb_build_object('guest_id',g.id,'room_id',g.room_id,'checked_out_at',g.checked_out_at,'stay_to',g.stay_to),auth.uid());
  end if;

  if g.room_id is not null then
    select count(*) into v_active_room from public.hotel_reservation_guests x where x.reservation_id=r.id and x.property_id=r.property_id and x.room_id=g.room_id and x.checked_out_at is null;
    v_empty:=v_active_room=0;
  end if;
  select count(*) into v_active_total from public.hotel_reservation_guests x where x.reservation_id=r.id and x.property_id=r.property_id and x.checked_out_at is null;

  -- Last passenger: use the existing room checkout, including its folio guard,
  -- housekeeping, availability, and full-reservation guard for the last room.
  -- A rejection rolls back this passenger's checkout and its event as well.
  if v_empty and g.room_id is not null and not (coalesce(r.room_checkout_dates,'{}'::jsonb) ? g.room_id::text) then
    v_room_result:=public.hl_checkout_reservation_room_atomic(r.id,g.room_id);
    return jsonb_build_object('guest_id',g.id,'room_id',g.room_id,'checked_out_at',g.checked_out_at,'room_empty',true,'room_released',true,'active_guests',v_active_total,'finalized',coalesce((v_room_result->>'finalized')::boolean,false));
  end if;

  select coalesce(jsonb_agg(case when coalesce(e->>'habitacion_id','')~'^\d+$' and (e->>'habitacion_id')::bigint=g.room_id and coalesce(e->>'segment_role','active_room')<>'previous_room' then e||jsonb_build_object('huespedes',v_active_room) else e end order by ord),'[]'::jsonb)
  into v_details from jsonb_array_elements(coalesce(r.habitaciones_detalle,'[]'::jsonb)) with ordinality t(e,ord);

  v_checkout_dates:=coalesce(r.room_checkout_dates,'{}'::jsonb);

  update public.reservas
  set cantidad_huespedes=v_active_total,habitaciones_detalle=v_details,room_checkout_dates=v_checkout_dates
  where id=r.id;


  return jsonb_build_object('guest_id',g.id,'room_id',g.room_id,'checked_out_at',g.checked_out_at,'room_empty',v_empty,'room_released',v_empty,'active_guests',v_active_total);
end $function$;

REVOKE ALL ON FUNCTION public.hl_checkout_reservation_guest_atomic(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hl_checkout_reservation_guest_atomic(uuid) TO authenticated;
