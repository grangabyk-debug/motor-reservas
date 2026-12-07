-- QA-only dependency setup for representative real reservation RPC.
CREATE OR REPLACE FUNCTION public.hl_extend_reservation_room_atomic(p_reserva_id bigint, p_room_id bigint, p_new_end date)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v public.reservas%rowtype;
  v_room public.habitaciones%rowtype;
  v_detail jsonb;
  v_old_start date;
  v_old_end date;
  v_old_rate numeric;
  v_old_nights integer;
  v_new_nights integer;
  v_extra_nights integer;
  v_extra_net numeric;
  v_extra_avg numeric;
  v_new_room_total numeric;
  v_new_avg numeric;
  v_details jsonb;
  v_new_global_end date;
  v_new_net numeric;
  v_vat numeric;
  v_total numeric;
  v_total_rate numeric;
  v_guest_rows integer:=0;
begin
  if auth.uid() is null then raise exception using errcode='42501',message='Tenés que iniciar sesión.'; end if;
  select * into v from public.reservas where id=p_reserva_id for update;
  if not found then raise exception using errcode='P0002',message='Reserva inexistente.'; end if;
  if not private.user_has_property_role(v.property_id,array['owner','admin','manager','reception']::text[]) then raise exception using errcode='42501',message='No tenés permisos para extender esta habitación.'; end if;
  if v.estado in('cancelada','finalizada','fusionada') or coalesce(v.no_show,false) then raise exception using errcode='P0001',message='La reserva ya no admite extensiones.'; end if;
  if not(p_room_id=any(coalesce(v.habitaciones_ids,array[]::bigint[])||array[v.habitacion_id])) then raise exception using errcode='22023',message='La habitación no pertenece a la reserva.'; end if;
  if exists(select 1 from public.hotel_finance_documents d where d.property_id=v.property_id and d.reservation_id=v.id and coalesce(d.total,0)>0 and lower(coalesce(d.status,'')) not in('draft','borrador','cancelled','canceled','cancelada','anulado','anulada','void') and d.issued_at is not null) then raise exception using errcode='P0001',message='La reserva tiene comprobantes emitidos. Rectificá la facturación antes de extenderla.'; end if;

  select * into v_room from public.habitaciones where id=p_room_id and property_id=v.property_id and activa is distinct from false;
  if not found then raise exception using errcode='P0002',message='Habitación inexistente.'; end if;
  v_old_start:=public.hl_reservation_room_start_date(v.habitaciones_detalle,p_room_id,v.fecha_entrada);
  v_old_end:=public.hl_reservation_room_planned_end_date(v.habitaciones_detalle,p_room_id,v.fecha_salida);
  if p_new_end is null or p_new_end<=v_old_end then raise exception using errcode='22023',message='La nueva salida debe ser posterior a la salida actual de la habitación.'; end if;

  if exists(select 1 from public.reservas r where r.property_id=v.property_id and r.id<>v.id and r.estado not in('cancelada','fusionada') and coalesce(r.no_show,false)=false and p_room_id=any(coalesce(r.habitaciones_ids,array[]::bigint[])||array[r.habitacion_id]) and public.hl_reservation_room_start_date(r.habitaciones_detalle,p_room_id,r.fecha_entrada)<p_new_end and public.hl_reservation_room_effective_end_date(r.habitaciones_detalle,r.room_checkout_dates,p_room_id,r.fecha_salida)>v_old_end) then raise exception using errcode='23P01',message=format('La habitación %s no está disponible para toda la extensión.',coalesce(v_room.nombre,p_room_id::text)); end if;
  if exists(select 1 from public.bloqueos b where b.property_id=v.property_id and b.habitacion_id=p_room_id and b.fecha_desde<p_new_end and b.fecha_hasta>v_old_end) then raise exception using errcode='23P01',message=format('La habitación %s tiene un bloqueo durante la extensión.',coalesce(v_room.nombre,p_room_id::text)); end if;

  perform private.hl_prepare_checkout_maintenance_ack(p_reserva_id,p_room_id,p_new_end);

  select q.nights,q.net_total,q.avg_rate into v_extra_nights,v_extra_net,v_extra_avg from private.hl_calendar_room_pricing(v.property_id,p_room_id,v_old_end,p_new_end) q;
  select e into v_detail from jsonb_array_elements(coalesce(v.habitaciones_detalle,'[]'::jsonb)) e where coalesce(e->>'habitacion_id','')~'^\d+$' and (e->>'habitacion_id')::bigint=p_room_id order by coalesce(nullif(e->>'fecha_salida','')::date,v.fecha_salida) desc limit 1;
  v_old_rate:=greatest(0,coalesce(nullif(v_detail->>'tarifa_noche','')::numeric,v.tarifa_noche,v_room.precio,0));
  v_old_nights:=greatest(1,v_old_end-v_old_start);
  v_new_nights:=greatest(1,p_new_end-v_old_start);
  v_new_room_total:=round(v_old_rate*v_old_nights+v_extra_net,2);
  v_new_avg:=round(v_new_room_total/v_new_nights,6);

  select coalesce(jsonb_agg(case when ord=target_ord then e||jsonb_build_object('fecha_salida',p_new_end,'noches',v_new_nights,'tarifa_noche',v_new_avg,'extension_from',v_old_end,'extension_nights',v_extra_nights,'extension_rate_net',v_extra_avg,'extension_net_total',v_extra_net,'rate_segments',coalesce(e->'rate_segments','[]'::jsonb)||jsonb_build_array(jsonb_build_object('kind','extension','from',v_old_end,'to',p_new_end,'nights',v_extra_nights,'avg_rate_net',v_extra_avg,'net_total',v_extra_net))) else e end order by ord),'[]'::jsonb) into v_details
  from (
    select e,ord,max(ord) filter(where coalesce(e->>'habitacion_id','')~'^\d+$' and (e->>'habitacion_id')::bigint=p_room_id) over() target_ord
    from jsonb_array_elements(coalesce((select habitaciones_detalle from public.reservas where id=v.id),'[]'::jsonb)) with ordinality t(e,ord)
  ) q;

  select coalesce(sum(case when coalesce(e->>'segment_role','') in('previous_room','cancelled_room') then 0 else greatest(0,coalesce(nullif(e->>'tarifa_noche','')::numeric,0)) end),0) into v_total_rate from jsonb_array_elements(v_details) e;
  v_new_global_end:=greatest(v.fecha_salida,p_new_end);
  v_new_net:=round(coalesce(v.precio_sin_impuestos_nacionales,v.subtotal,v.precio_total,0)+v_extra_net,2);
  v_vat:=case when coalesce(v.impuestos_desglosados,false) then round(v_new_net*greatest(0,coalesce(v.iva_porcentaje,0))/100,2) else 0 end;
  v_total:=round(v_new_net+v_vat,2);
  update public.reservas set habitaciones_detalle=v_details,fecha_salida=v_new_global_end,tarifa_noche=v_total_rate,subtotal=v_new_net,precio_sin_impuestos_nacionales=v_new_net,iva_importe=v_vat,precio_total=v_total,precio_total_usd=case when coalesce(tipo_cambio,0)>0 then round(v_total/tipo_cambio,2) else precio_total_usd end where id=v.id returning * into v;
  update public.hotel_reservation_guests
  set stay_to=p_new_end,updated_at=now()
  where property_id=v.property_id and reservation_id=v.id and room_id=p_room_id and checked_out_at is null
    and (stay_to is null or stay_to>=v_old_end);
  get diagnostics v_guest_rows=row_count;
  perform private.hl_sync_reservation_folios_internal(v.id);
  insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id) values(v.property_id,v.id,'room_extension','Extensión de habitación',format('Hab. %s · %s → %s · %s noche(s) nuevas con tarifa vigente',coalesce(v_room.nombre,p_room_id::text),v_old_end,p_new_end,v_extra_nights),jsonb_build_object('room_id',p_room_id,'old_end',v_old_end,'new_end',p_new_end,'extra_nights',v_extra_nights,'extra_net',v_extra_net,'extra_avg_rate',v_extra_avg,'guest_rows_extended',v_guest_rows),auth.uid());
  return v;
end;
$function$;
revoke all on function public.hl_extend_reservation_room_atomic(bigint,bigint,date) from public,anon;
grant execute on function public.hl_extend_reservation_room_atomic(bigint,bigint,date) to authenticated;
alter table public.hotel_subscription_requests alter column id set default gen_random_uuid(), alter column created_at set default now(), alter column updated_at set default now();
