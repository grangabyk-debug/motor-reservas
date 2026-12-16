do $migration$
declare
 d text;
 a constant text:='  if v_state.conflict_state=''mapping_required'' or v_br.local_room_type_id is null then';
 b constant text:='  if v_room.room_type_id is distinct from v_br.local_room_type_id then';
 c constant text:='  if exists('||chr(10)||'    select 1 from public.bloqueos b';
begin
 select pg_get_functiondef('public.hl_assign_channel_booking_room_atomic(uuid,bigint)'::regprocedure) into d;
 if strpos(d,'-- planning assignment safety 04M')>0 then return; end if;
 if strpos(d,a)=0 or strpos(d,b)=0 or strpos(d,c)=0 then raise exception 'Unexpected OTA assignment definition'; end if;
 d:=replace(d,a,$guard$
  -- planning assignment safety 04M
  if v_state.assignment_status not in ('partial','unassigned','overbooked') or coalesce(v_state.last_revision_status,'') in ('cancelled','canceled','cancelada','anulada') or v_br.assignment_status not in ('unassigned','overbooked') or v_br.local_room_id is not null then raise exception using errcode='22023',message='La unidad ya no está pendiente de asignación.'; end if;
$guard$||a);
 d:=replace(d,b,$guard$
  if v_res.property_id is distinct from v_state.property_id or v_res.estado in ('finalizada','fusionada') then raise exception using errcode='22023',message='La reserva no admite asignación.'; end if;
  if p_habitacion_id=any(coalesce(v_res.habitaciones_ids,'{}'::bigint[])||array[v_res.habitacion_id]) or exists(select 1 from public.hotel_channel_booking_rooms br where br.booking_state_id=v_state.id and br.local_room_id=p_habitacion_id and br.id<>v_br.id) then raise exception using errcode='23P01',message='La habitación ya está asignada a otra unidad de esta reserva.'; end if;
  if coalesce(v_room.capacidad,0)<greatest(1,coalesce(v_br.guests,v_res.cantidad_huespedes,1)) then raise exception using errcode='22023',message='La habitación no tiene capacidad suficiente.'; end if;
$guard$||b);
 d:=replace(d,c,$guard$
  perform pg_advisory_xact_lock(p_habitacion_id);
$guard$||c);
 execute d;
end;
$migration$;
