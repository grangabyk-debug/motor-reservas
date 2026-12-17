create table public.hl_reception_child_policy(
 property_id uuid primary key references public.properties(id) on delete cascade,
 free_through_months smallint not null check (free_through_months between -1 and 215)
);
alter table public.hl_reception_child_policy enable row level security;
revoke all on public.hl_reception_child_policy from public,anon,authenticated;
grant select, insert, update(free_through_months,property_id) on public.hl_reception_child_policy to authenticated;
create policy child_policy_view on public.hl_reception_child_policy for select to authenticated using (private.hl_operational_property_access(property_id));
create policy child_policy_insert on public.hl_reception_child_policy for insert to authenticated with check (private.hl_operational_property_access(property_id) and private.user_has_property_role(property_id,array['owner','manager']));
create policy child_policy_update on public.hl_reception_child_policy for update to authenticated using (private.hl_operational_property_access(property_id) and private.user_has_property_role(property_id,array['owner','manager'])) with check (private.hl_operational_property_access(property_id) and private.user_has_property_role(property_id,array['owner','manager']));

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
  if n is distinct from new.cantidad_huespedes then raise exception 'El total de pasajeros no coincide.';end if;
  n:=0;
 end if;
 if not exists(select from jsonb_array_elements(new.habitaciones_detalle) x where x->'direct_rate_plan_snapshot'->>'id' is not null) then return new;end if;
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
  if plan_id is null then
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
end $function$
;
notify pgrst,'reload schema';