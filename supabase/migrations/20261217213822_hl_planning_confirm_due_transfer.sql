-- Let reception confirm a scheduled change at the hotel on its due date.
-- Scope the existing materializer to a single reservation from this entry point.
do $patch$
declare s text; a text;
begin
 s:=pg_get_functiondef('private.hl_materialize_due_room_moves()'::regprocedure);
 a:='and coalesce(rr.no_show,false)=false';
 if strpos(s,a)=0 then raise exception 'Unexpected schedule scan';end if;
 s:=replace(s,a,a||$body$
      and (nullif(current_setting('app.hl_planning_due_scope',true),'') is null or
        rr.property_id::text||'/'||rr.id::text=current_setting('app.hl_planning_due_scope',true))
$body$);
 a:='and nullif(x->>''fecha_entrada'','''')::date<=v_local_date';
 if strpos(s,a)=0 then raise exception 'Unexpected schedule filter';end if;
 execute replace(s,a,a||$body$
      and (nullif(current_setting('app.hl_planning_due_room',true),'') is null or
           x->>'habitacion_id'=current_setting('app.hl_planning_due_room',true))
$body$);
end $patch$;

create function private.hl_complete_planning_move(p_property uuid,p_reservation bigint,p_revision bigint,p_room bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.reservas; d jsonb; ledger jsonb; old_scope text; old_room text; n int;
begin
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property,array['owner','admin','manager','reception']::text[]),false)
 then raise exception using errcode='42501',message='No tenés acceso al traslado.';end if;
 select * into v from public.reservas where id=p_reservation and property_id=p_property for update;
 if not found or v.planning_revision is distinct from p_revision or v.estado is distinct from 'alojado' or v.no_show then raise exception 'Actualizá la reserva antes de trasladar.';end if;
 select x into d from jsonb_array_elements(v.habitaciones_detalle) x
 where x->>'habitacion_id'=p_room::text and x->>'segment_role'='scheduled_room' and x ? 'planning_chain';
 if d is null or (d->>'fecha_entrada')::date>public.hl_operational_date(p_property)
 or not exists(select from jsonb_array_elements(v.habitaciones_detalle) x where x->>'habitacion_id'=d->>'moved_from_room_id'
    and x->>'planning_chain'=d->>'planning_chain' and x->>'segment_role'='active_room' and coalesce((x->>'movement_locked')::boolean,false)=false
    and x->>'checked_in_at' is not null and x->>'fecha_salida'=d->>'fecha_entrada')
 or coalesce((d->>'movement_locked')::boolean,false) or not exists(select from public.habitaciones h where h.property_id=p_property and h.id=p_room
  and h.activa and h.estado in ('limpia','libre','inspeccionada'))
 then raise exception 'Revisá la fecha, la limpieza del destino y el ingreso del tramo anterior.';end if;
 ledger:=private.hl_planning_ledger(p_property,p_reservation);
 old_scope:=current_setting('app.hl_planning_due_scope',true);old_room:=current_setting('app.hl_planning_due_room',true);
 perform set_config('app.hl_planning_due_scope',p_property::text||'/'||p_reservation::text,true);
 perform set_config('app.hl_planning_due_room',p_room::text,true);
 n:=private.hl_materialize_due_room_moves();
 perform set_config('app.hl_planning_due_scope',coalesce(old_scope,''),true);
 perform set_config('app.hl_planning_due_room',coalesce(old_room,''),true);
 if n<>1 or ledger is distinct from private.hl_planning_ledger(p_property,p_reservation) then raise exception 'No se pudo conciliar el traslado. Se revirtió el cambio.';end if;
 insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id,actor_name)
 values(p_property,p_reservation,'room','Traslado confirmado por recepción','Ingreso al tramo programado.',jsonb_build_object('destination',p_room),auth.uid(),'Recepción');
 return jsonb_build_object('ok',true,'room_id',p_room,'reservation_id',p_reservation);
end $$;
revoke all on function private.hl_complete_planning_move(uuid,bigint,bigint,bigint) from public,anon,authenticated;
grant execute on function private.hl_complete_planning_move(uuid,bigint,bigint,bigint) to authenticated;
create function public.hl_complete_planning_move(p_property uuid,p_reservation bigint,p_revision bigint,p_room bigint)
returns jsonb language sql security invoker set search_path='' as $$
 select private.hl_complete_planning_move(p_property,p_reservation,p_revision,p_room)
$$;
revoke all on function public.hl_complete_planning_move(uuid,bigint,bigint,bigint) from public,anon,authenticated;
grant execute on function public.hl_complete_planning_move(uuid,bigint,bigint,bigint) to authenticated;
