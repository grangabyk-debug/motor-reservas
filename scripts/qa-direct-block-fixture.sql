-- Current hosted integrity trigger and dependencies; disposable QA only.
CREATE OR REPLACE FUNCTION public.hl_reservation_room_end_date(p_checkout_dates jsonb, p_room_id bigint, p_fallback date)
 RETURNS date
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v text;
  d date;
begin
  if p_room_id is null then return p_fallback; end if;
  v:=coalesce(p_checkout_dates,'{}'::jsonb)->>p_room_id::text;
  if v is null or v !~ '^\d{4}-\d{2}-\d{2}$' then return p_fallback; end if;
  begin d:=v::date; exception when others then return p_fallback; end;
  if p_fallback is null then return d; end if;
  return least(p_fallback,d);
end;
$function$;

CREATE OR REPLACE FUNCTION public.hl_reservation_inventory_start_date(p_start date, p_early boolean)
 RETURNS date
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$
  select case when p_start is null then null when coalesce(p_early,false) then p_start-1 else p_start end
$function$;

CREATE OR REPLACE FUNCTION public.hl_reservation_room_inventory_end_date(p_checkout_dates jsonb, p_room_id bigint, p_end date, p_late boolean)
 RETURNS date
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select case
    when p_end is null then null
    when public.hl_reservation_room_end_date(p_checkout_dates,p_room_id,p_end)<p_end then public.hl_reservation_room_end_date(p_checkout_dates,p_room_id,p_end)
    when coalesce(p_checkout_dates->>('late:'||p_room_id::text),'')~'^\d{4}-\d{2}-\d{2}$'
      and (p_checkout_dates->>('late:'||p_room_id::text))::date>p_end then (p_checkout_dates->>('late:'||p_room_id::text))::date
    when coalesce(p_late,false) then p_end+1
    else p_end
  end
$function$;

CREATE OR REPLACE FUNCTION private.hl_enforce_room_block_integrity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
begin
  if new.fecha_desde is null or new.fecha_hasta is null or new.fecha_hasta<=new.fecha_desde then
    raise exception using errcode='22023',message='El bloqueo necesita una fecha de fin posterior a la fecha de inicio.';
  end if;
  if not exists(select 1 from public.habitaciones h where h.id=new.habitacion_id and h.property_id=new.property_id and h.activa is distinct from false) then
    raise exception using errcode='23503',message='La habitación del bloqueo no pertenece a esta propiedad o está inactiva.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.property_id::text||':'||new.habitacion_id::text,0));
  if exists(
    select 1 from public.reservas r
    where r.property_id=new.property_id
      and r.estado<>'cancelada'
      and coalesce(r.no_show,false)=false
      and new.habitacion_id=any(coalesce(r.habitaciones_ids,array[]::bigint[])||array[r.habitacion_id])
      and (
        (coalesce(r.tipo_estadia,'overnight')='day_use' and r.fecha_entrada>=new.fecha_desde and r.fecha_entrada<new.fecha_hasta)
        or
        (coalesce(r.tipo_estadia,'overnight')<>'day_use'
          and public.hl_reservation_inventory_start_date(r.fecha_entrada,r.early_checkin)<new.fecha_hasta
          and public.hl_reservation_room_inventory_end_date(r.room_checkout_dates,new.habitacion_id,r.fecha_salida,r.late_checkout)>new.fecha_desde)
      )
  ) then
    raise exception using errcode='23P01',message='No se puede bloquear ese rango porque la habitación ya tiene una reserva o un horario especial.';
  end if;
  if exists(
    select 1 from public.bloqueos b
    where b.property_id=new.property_id and b.habitacion_id=new.habitacion_id
      and b.id<>coalesce(new.id,-1)
      and b.fecha_desde<new.fecha_hasta and b.fecha_hasta>new.fecha_desde
  ) then
    raise exception using errcode='23P01',message='La habitación ya tiene otro bloqueo que se superpone con esas fechas.';
  end if;
  return new;
end
$function$;
create trigger trg_hl_enforce_room_block_integrity before insert or update of property_id,habitacion_id,fecha_desde,fecha_hasta on public.bloqueos for each row execute function private.hl_enforce_room_block_integrity();
