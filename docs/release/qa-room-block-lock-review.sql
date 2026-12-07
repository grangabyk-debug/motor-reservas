-- Candidate review; not applied to hosted database.
begin;
CREATE OR REPLACE FUNCTION public.hl_block_room_atomic(p_habitacion_id bigint, p_fecha_desde date, p_fecha_hasta date, p_motivo text DEFAULT 'Bloqueo operativo'::text, p_detalle text DEFAULT NULL::text)
 RETURNS bloqueos
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_property uuid;
  v_user uuid := auth.uid();
  v_block public.bloqueos;
begin
  if v_user is null then raise exception 'Sesión requerida'; end if;
  if p_fecha_hasta <= p_fecha_desde then raise exception 'Rango de bloqueo inválido'; end if;

  select property_id into v_property
  from public.habitaciones
  where id=p_habitacion_id
  for update;

  if v_property is null then raise exception 'Habitación inexistente'; end if;
  if not private.user_has_property_role(v_property,array['owner','manager','reception','housekeeping']::text[]) then
    raise exception 'Sin permisos';
  end if;

  -- Same room lock as the reservation integrity trigger.
  perform pg_advisory_xact_lock(hashtextextended(v_property::text||':'||p_habitacion_id::text,0));

  if exists (
    select 1
    from public.reservas r
    where r.property_id=v_property
      and r.estado not in ('cancelada','fusionada')
      and coalesce(r.no_show,false)=false
      and (r.checkout_real_at is null or r.estado <> 'finalizada')
      and (r.habitacion_id=p_habitacion_id or p_habitacion_id=any(coalesce(r.habitaciones_ids,'{}'::bigint[])))
      and p_fecha_desde < public.hl_reservation_room_effective_end_date(
        r.habitaciones_detalle,r.room_checkout_dates,p_habitacion_id,r.fecha_salida
      )
      and p_fecha_hasta > public.hl_reservation_room_start_date(
        r.habitaciones_detalle,p_habitacion_id,r.fecha_entrada
      )
  ) then
    raise exception using errcode='23P01', message='El bloqueo invade una reserva activa';
  end if;

  insert into public.bloqueos(property_id,user_id,habitacion_id,fecha_desde,fecha_hasta,motivo,detalle)
  values(
    v_property,v_user,p_habitacion_id,p_fecha_desde,p_fecha_hasta,
    coalesce(nullif(trim(p_motivo),''),'Bloqueo operativo'),p_detalle
  )
  returning * into v_block;

  return v_block;
end;
$function$;
revoke all on function public.hl_block_room_atomic(bigint,date,date,text,text) from public,anon;
grant execute on function public.hl_block_room_atomic(bigint,date,date,text,text) to authenticated;
commit;
