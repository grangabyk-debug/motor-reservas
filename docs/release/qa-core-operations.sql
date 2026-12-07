-- QA-only, selected operational behavior from catalog; not a production migration.
create extension if not exists btree_gist;
alter table public.hotel_accounting_periods alter column created_at set default now();
alter table public.hotel_accounting_periods alter column id set default gen_random_uuid();
alter table public.hotel_accounting_periods alter column status set default 'open'::text;
alter table public.hotel_accounting_periods alter column updated_at set default now();
alter table public.hotel_cash_movements alter column created_at set default now();
alter table public.hotel_cash_movements alter column currency set default 'ARS'::text;
alter table public.hotel_cash_movements alter column id set default gen_random_uuid();
alter table public.hotel_housekeeping_history alter column created_at set default now();
alter table public.hotel_housekeeping_history alter column id set default gen_random_uuid();
alter table public.hotel_housekeeping_history alter column metadata set default '{}'::jsonb;
alter table public.hotel_housekeeping_history alter column source set default 'manual'::text;
alter table public.pagos alter column charge_allocations set default '[]'::jsonb;
alter table public.pagos alter column created_at set default now();
alter table public.pagos alter column estado set default 'confirmado'::text;
alter table public.pagos alter column metodo set default 'Efectivo'::text;
alter table public.pagos alter column moneda set default 'ARS'::text;
alter table public.pagos alter column refunded_amount set default 0;
alter table public.pagos alter column source set default 'manual'::text;
alter table public.pagos alter column updated_at set default now();
CREATE OR REPLACE FUNCTION private.enforce_legacy_property_consistency()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  parent_property_id uuid;
begin
  if tg_table_name = 'habitaciones' then
    if new.alojamiento_id is null then
      parent_property_id := new.property_id;
    else
      select a.property_id into parent_property_id
      from public.alojamientos a
      where a.id = new.alojamiento_id;
    end if;
  elsif tg_table_name = 'reservas' then
    if new.habitacion_id is null then
      parent_property_id := new.property_id;
    else
      select h.property_id into parent_property_id
      from public.habitaciones h
      where h.id = new.habitacion_id;
    end if;
  elsif tg_table_name = 'bloqueos' then
    select h.property_id into parent_property_id
    from public.habitaciones h
    where h.id = new.habitacion_id;
  elsif tg_table_name = 'pagos' then
    select r.property_id into parent_property_id
    from public.reservas r
    where r.id = new.reserva_id;
  else
    return new;
  end if;

  if parent_property_id is null then
    raise exception 'No se pudo determinar property_id del registro padre para %.%', tg_table_name, coalesce(new.id::text, '?');
  end if;

  if new.property_id is distinct from parent_property_id then
    raise exception 'property_id inconsistente en %: el registro hijo no pertenece a la misma propiedad que su padre', tg_table_name;
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.enforce_reserva_multiroom_consistency()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  bad_count integer;
begin
  if tg_op = 'UPDATE'
     and old.habitacion_id is distinct from new.habitacion_id
     and new.habitaciones_ids is not distinct from old.habitaciones_ids
     and coalesce(cardinality(old.habitaciones_ids), 0) > 0 then
    new.habitaciones_ids := array(
      select case when rid = old.habitacion_id then new.habitacion_id else rid end
      from unnest(old.habitaciones_ids) as rid
    );
  end if;

  if new.habitacion_id is not null and coalesce(cardinality(new.habitaciones_ids), 0) = 0 then
    new.habitaciones_ids := array[new.habitacion_id];
  end if;

  if new.habitacion_id is not null and not (new.habitacion_id = any(new.habitaciones_ids)) then
    new.habitaciones_ids := array_prepend(new.habitacion_id, new.habitaciones_ids);
  end if;

  if coalesce(cardinality(new.habitaciones_ids), 0) > 0 then
    select count(*) into bad_count
    from unnest(new.habitaciones_ids) as rid
    left join public.habitaciones h on h.id = rid
    where h.id is null or h.property_id is distinct from new.property_id;

    if bad_count > 0 then
      raise exception 'Una o más habitaciones de la reserva no pertenecen a la misma propiedad';
    end if;
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.hl_reservation_room_planned_end_date(p_details jsonb, p_room_id bigint, p_fallback date)
 RETURNS date
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
select coalesce((
  select max((e->>'fecha_salida')::date)
  from jsonb_array_elements(case when jsonb_typeof(p_details)='array' then p_details else '[]'::jsonb end) e
  where coalesce(e->>'habitacion_id','')~'^\d+$'
    and (e->>'habitacion_id')::bigint=p_room_id
    and coalesce(e->>'fecha_salida','')~'^\d{4}-\d{2}-\d{2}$'
),p_fallback)
$function$;

CREATE OR REPLACE FUNCTION public.hl_reservation_room_start_date(p_details jsonb, p_room_id bigint, p_fallback date)
 RETURNS date
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
select coalesce((
  select min((e->>'fecha_entrada')::date)
  from jsonb_array_elements(case when jsonb_typeof(p_details)='array' then p_details else '[]'::jsonb end) e
  where coalesce(e->>'habitacion_id','')~'^\d+$'
    and (e->>'habitacion_id')::bigint=p_room_id
    and coalesce(e->>'fecha_entrada','')~'^\d{4}-\d{2}-\d{2}$'
),p_fallback)
$function$;

CREATE OR REPLACE FUNCTION public.hl_reservation_room_effective_end_date(p_details jsonb, p_checkout_dates jsonb, p_room_id bigint, p_fallback date)
 RETURNS date
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
select least(public.hl_reservation_room_planned_end_date(p_details,p_room_id,p_fallback),coalesce(case when coalesce(p_checkout_dates->>p_room_id::text,'') ~ '^\d{4}-\d{2}-\d{2}$' then (p_checkout_dates->>p_room_id::text)::date end,public.hl_reservation_room_planned_end_date(p_details,p_room_id,p_fallback)))
$function$;

CREATE OR REPLACE FUNCTION private.hl_normalize_room_housekeeping_state()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
begin
  if lower(coalesce(new.estado,'')) in ('libre','disponible') then
    new.estado := 'inspeccionada';
  elsif lower(coalesce(new.estado,'')) = 'en_limpieza' then
    new.estado := 'limpieza';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.hl_guard_room_update_by_role()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
begin
  if private.user_has_property_role(new.property_id,array['owner','manager']::text[]) then return new; end if;
  if not private.user_has_property_role(new.property_id,array['housekeeping','maintenance']::text[]) then
    raise exception using errcode='42501', message='Tu rol no puede modificar habitaciones.';
  end if;
  if new.nombre is distinct from old.nombre
     or new.tipo is distinct from old.tipo
     or new.room_type_id is distinct from old.room_type_id
     or new.color is distinct from old.color
     or new.capacidad is distinct from old.capacidad
     or new.precio is distinct from old.precio
     or new.activa is distinct from old.activa
     or new.online_bookable is distinct from old.online_bookable
     or new.cochera_precio is distinct from old.cochera_precio
     or new.floor_id is distinct from old.floor_id
     or new.sort_order is distinct from old.sort_order
     or new.descripcion is distinct from old.descripcion
     or new.alojamiento_id is distinct from old.alojamiento_id
     or new.property_id is distinct from old.property_id then
    raise exception using errcode='42501', message='Housekeeping y Mantenimiento solo pueden cambiar el estado operativo de la habitación.';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.hl_accounting_period_closed(p_property_id uuid, p_date date)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select exists(
    select 1 from public.hotel_accounting_periods p
    where p.property_id=p_property_id and p.period_year=extract(year from p_date)::int
      and p.period_month=extract(month from p_date)::int and p.status='closed'
  )
$function$;

CREATE OR REPLACE FUNCTION public.hl_accounting_guard_closed_period()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_property uuid;
  v_old_date date;
  v_new_date date;
begin
  v_property := case when tg_op='DELETE' then old.property_id else new.property_id end;
  if tg_table_name='hotel_accounting_expenses' then
    if tg_op<>'INSERT' then v_old_date:=old.occurred_on; end if;
    if tg_op<>'DELETE' then v_new_date:=new.occurred_on; end if;
  elsif tg_table_name='hotel_finance_documents' then
    if tg_op<>'INSERT' then v_old_date:=coalesce(old.issued_at::date,old.created_at::date); end if;
    if tg_op<>'DELETE' then v_new_date:=coalesce(new.issued_at::date,new.created_at::date); end if;
  elsif tg_table_name='pagos' then
    if tg_op<>'INSERT' then v_old_date:=old.created_at::date; end if;
    if tg_op<>'DELETE' then v_new_date:=new.created_at::date; end if;
  elsif tg_table_name='hotel_cash_movements' then
    if tg_op<>'INSERT' then v_old_date:=old.created_at::date; end if;
    if tg_op<>'DELETE' then v_new_date:=new.created_at::date; end if;
  end if;
  if v_old_date is not null and public.hl_accounting_period_closed(v_property,v_old_date) then
    raise exception 'El período contable % está cerrado. Reabrilo antes de modificar movimientos.',to_char(v_old_date,'MM/YYYY');
  end if;
  if v_new_date is not null and public.hl_accounting_period_closed(v_property,v_new_date) then
    raise exception 'El período contable % está cerrado. Reabrilo antes de registrar movimientos.',to_char(v_new_date,'MM/YYYY');
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.hl_cash_from_cash_payment()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_session uuid;
  v_currency text;
  v_amount numeric;
begin
  if lower(trim(coalesce(new.metodo,''))) not in ('efectivo','cash') then return new; end if;
  select id into v_session
  from public.hotel_cash_sessions
  where property_id=new.property_id and status='open'
  order by opened_at desc
  limit 1;
  if v_session is null then return new; end if;

  v_currency:=upper(coalesce(new.payment_currency,new.moneda,'ARS'));
  v_amount:=coalesce(new.payment_amount,new.monto,0);
  if v_currency not in ('ARS','USD') or v_amount<=0 then return new; end if;

  insert into public.hotel_cash_movements(property_id,session_id,reservation_id,movement_type,method,amount,currency,concept,reference,created_by)
  values(new.property_id,v_session,new.reserva_id,'income','Efectivo',v_amount,v_currency,'Cobro en efectivo · reserva '||new.reserva_id,'pago:'||new.id::text,coalesce(new.created_by,new.user_id,auth.uid()))
  on conflict do nothing;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.hl_normalize_payment_currency()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_reservation_currency text;
  v_payment_currency text;
  v_payment_amount numeric;
  v_fx numeric;
  v_expected numeric;
  v_requested numeric;
  v_tolerance numeric;
begin
  select upper(coalesce(r.moneda,'ARS'))
    into v_reservation_currency
  from public.reservas r
  where r.id=new.reserva_id
    and (new.property_id is null or r.property_id=new.property_id);

  if v_reservation_currency is null then raise exception 'No se encontró la reserva asociada al pago.'; end if;
  if v_reservation_currency not in ('ARS','USD') then raise exception 'La moneda contable de la reserva no es válida.'; end if;

  v_payment_currency:=upper(coalesce(nullif(trim(new.payment_currency),''),nullif(trim(new.moneda),''),v_reservation_currency));
  if v_payment_currency not in ('ARS','USD') then raise exception 'La moneda del cobro debe ser ARS o USD.'; end if;

  v_payment_amount:=coalesce(new.payment_amount,new.monto);
  if coalesce(v_payment_amount,0)<=0 then raise exception 'El importe recibido debe ser mayor a cero.'; end if;

  v_requested:=coalesce(new.monto,0);
  new.moneda:=v_reservation_currency;
  new.payment_currency:=v_payment_currency;
  new.payment_amount:=round(v_payment_amount,2);

  if v_payment_currency=v_reservation_currency then
    new.fx_rate:=1;
    new.monto:=round(v_payment_amount,2);
    new.fx_source:=coalesce(nullif(trim(new.fx_source),''),'Misma moneda');
  else
    v_fx:=coalesce(new.fx_rate,0);
    if v_fx<=0 then raise exception 'Falta una cotización USD/ARS válida para registrar el cobro.'; end if;
    new.fx_rate:=v_fx;
    v_expected:=case
      when v_reservation_currency='USD' and v_payment_currency='ARS' then round(v_payment_amount/v_fx,2)
      when v_reservation_currency='ARS' and v_payment_currency='USD' then round(v_payment_amount*v_fx,2)
      else round(v_payment_amount,2)
    end;
    v_tolerance:=case when v_reservation_currency='ARS' and v_payment_currency='USD' then greatest(.01,v_fx/200) else .01 end;
    new.monto:=case when v_requested>0 and abs(v_requested-v_expected)<=v_tolerance then round(v_requested,2) else v_expected end;
    new.fx_source:=coalesce(nullif(trim(new.fx_source),''),'Manual');
    new.fx_as_of:=coalesce(new.fx_as_of,current_date);
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.hl_housekeeping_reservation_state_sync()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_room_id bigint;
  v_previous text;
  v_rooms bigint[];
  v_source text;
  v_has_explicit_room_checkin boolean:=false;
begin
  if new.estado is not distinct from old.estado or new.estado not in ('alojado','finalizada') then return new; end if;

  v_source:=case when new.estado='alojado' then 'checkin' else 'checkout' end;

  if new.estado='alojado' then
    select exists(
      select 1
      from jsonb_array_elements(coalesce(new.habitaciones_detalle,'[]'::jsonb)) e
      where nullif(e->>'checked_in_at','') is not null
        and lower(coalesce(e->>'segment_role','active_room')) not in('previous_room','transient_room')
    ) into v_has_explicit_room_checkin;

    -- El check-in moderno por habitación gestiona Housekeeping dentro de
    -- hl_checkin_reservation_rooms_atomic. Evitamos ensuciar habitaciones pendientes.
    if v_has_explicit_room_checkin then
      return new;
    end if;
  end if;

  v_rooms:=case
    when coalesce(cardinality(new.habitaciones_ids),0)>0 then new.habitaciones_ids
    when new.habitacion_id is not null then array[new.habitacion_id]
    else array[]::bigint[]
  end;

  foreach v_room_id in array v_rooms loop
    if new.estado='finalizada' and coalesce(old.room_checkout_dates,'{}'::jsonb) ? v_room_id::text then
      continue;
    end if;

    select lower(coalesce(estado,'libre'))
    into v_previous
    from public.habitaciones
    where id=v_room_id and property_id=new.property_id
    for update;

    if found and v_previous not in ('mantenimiento','fuera_servicio') then
      update public.habitaciones
      set estado='sucia'
      where id=v_room_id and property_id=new.property_id;

      insert into public.hotel_housekeeping_history(
        property_id,room_id,reservation_id,from_status,to_status,source,note,actor_id
      )
      values(
        new.property_id,v_room_id,new.id,v_previous,'sucia',v_source,
        case when v_source='checkin'
          then 'Habitación marcada sucia automáticamente al hacer check-in.'
          else 'Habitación liberada a housekeeping al hacer check-out.'
        end,
        auth.uid()
      );
    end if;
  end loop;
  return new;
end;
$function$;
revoke execute on function private.enforce_legacy_property_consistency() from public,anon; grant execute on function private.enforce_legacy_property_consistency() to authenticated;
revoke execute on function private.enforce_reserva_multiroom_consistency() from public,anon; grant execute on function private.enforce_reserva_multiroom_consistency() to authenticated;
revoke execute on function public.hl_accounting_guard_closed_period() from public,anon; grant execute on function public.hl_accounting_guard_closed_period() to authenticated;
revoke execute on function public.hl_accounting_period_closed(p_property_id uuid, p_date date) from public,anon; grant execute on function public.hl_accounting_period_closed(p_property_id uuid, p_date date) to authenticated;
revoke execute on function public.hl_cash_from_cash_payment() from public,anon; grant execute on function public.hl_cash_from_cash_payment() to authenticated;
revoke execute on function public.hl_guard_room_update_by_role() from public,anon; grant execute on function public.hl_guard_room_update_by_role() to authenticated;
revoke execute on function private.hl_housekeeping_reservation_state_sync() from public,anon; grant execute on function private.hl_housekeeping_reservation_state_sync() to authenticated;
revoke execute on function private.hl_normalize_payment_currency() from public,anon; grant execute on function private.hl_normalize_payment_currency() to authenticated;
revoke execute on function private.hl_normalize_room_housekeeping_state() from public,anon; grant execute on function private.hl_normalize_room_housekeeping_state() to authenticated;
revoke execute on function public.hl_reservation_room_effective_end_date(p_details jsonb, p_checkout_dates jsonb, p_room_id bigint, p_fallback date) from public,anon; grant execute on function public.hl_reservation_room_effective_end_date(p_details jsonb, p_checkout_dates jsonb, p_room_id bigint, p_fallback date) to authenticated;
revoke execute on function public.hl_reservation_room_planned_end_date(p_details jsonb, p_room_id bigint, p_fallback date) from public,anon; grant execute on function public.hl_reservation_room_planned_end_date(p_details jsonb, p_room_id bigint, p_fallback date) to authenticated;
revoke execute on function public.hl_reservation_room_start_date(p_details jsonb, p_room_id bigint, p_fallback date) from public,anon; grant execute on function public.hl_reservation_room_start_date(p_details jsonb, p_room_id bigint, p_fallback date) to authenticated;
CREATE TRIGGER bloqueos_property_consistency BEFORE INSERT OR UPDATE OF habitacion_id, property_id ON public.bloqueos FOR EACH ROW EXECUTE FUNCTION private.enforce_legacy_property_consistency();
CREATE TRIGGER habitaciones_property_consistency BEFORE INSERT OR UPDATE OF alojamiento_id, property_id ON public.habitaciones FOR EACH ROW EXECUTE FUNCTION private.enforce_legacy_property_consistency();
CREATE TRIGGER hl_guard_room_update_by_role_trigger BEFORE UPDATE ON public.habitaciones FOR EACH ROW EXECUTE FUNCTION public.hl_guard_room_update_by_role();
CREATE TRIGGER trg_hl_normalize_room_housekeeping_state BEFORE INSERT OR UPDATE OF estado ON public.habitaciones FOR EACH ROW EXECUTE FUNCTION private.hl_normalize_room_housekeeping_state();
CREATE TRIGGER trg_accounting_lock_cash_movements BEFORE INSERT OR DELETE OR UPDATE ON public.hotel_cash_movements FOR EACH ROW EXECUTE FUNCTION public.hl_accounting_guard_closed_period();
CREATE TRIGGER pagos_property_consistency BEFORE INSERT OR UPDATE OF reserva_id, property_id ON public.pagos FOR EACH ROW EXECUTE FUNCTION private.enforce_legacy_property_consistency();
CREATE TRIGGER trg_accounting_lock_payments BEFORE INSERT OR DELETE OR UPDATE ON public.pagos FOR EACH ROW EXECUTE FUNCTION public.hl_accounting_guard_closed_period();
CREATE TRIGGER trg_cash_from_cash_payment AFTER INSERT ON public.pagos FOR EACH ROW EXECUTE FUNCTION public.hl_cash_from_cash_payment();
CREATE TRIGGER trg_payment_currency_normalize BEFORE INSERT OR UPDATE OF reserva_id, property_id, moneda, payment_currency, payment_amount, fx_rate ON public.pagos FOR EACH ROW EXECUTE FUNCTION private.hl_normalize_payment_currency();
CREATE TRIGGER reservas_multiroom_consistency BEFORE INSERT OR UPDATE OF habitacion_id, habitaciones_ids, property_id ON public.reservas FOR EACH ROW EXECUTE FUNCTION private.enforce_reserva_multiroom_consistency();
CREATE TRIGGER reservas_property_consistency BEFORE INSERT OR UPDATE OF habitacion_id, property_id ON public.reservas FOR EACH ROW EXECUTE FUNCTION private.enforce_legacy_property_consistency();
CREATE TRIGGER trg_hl_housekeeping_reservation_state AFTER UPDATE OF estado ON public.reservas FOR EACH ROW EXECUTE FUNCTION private.hl_housekeeping_reservation_state_sync();
alter table public.reservas add constraint "reservas_no_room_overlap" EXCLUDE USING gist (habitacion_id WITH =, daterange(public.hl_reservation_room_start_date(habitaciones_detalle, habitacion_id, fecha_entrada), public.hl_reservation_room_effective_end_date(habitaciones_detalle, room_checkout_dates, habitacion_id, fecha_salida), '[)'::text) WITH &&) WHERE (estado <> 'cancelada'::text AND COALESCE(no_show, false) = false);
