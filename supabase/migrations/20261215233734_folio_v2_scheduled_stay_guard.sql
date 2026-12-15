CREATE OR REPLACE FUNCTION private.hl_folio_rules_v2(p_reservation_id bigint, p_rules jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.reservas%rowtype; rule record; f public.hotel_folios%rowtype; admin_access boolean; result jsonb;
begin
 select * into r from public.reservas where id=p_reservation_id;
 if auth.uid() is null or r.id is null or not private.hl_operational_property_role(r.property_id,array['owner','manager','reception','admin','night_audit']) then raise exception 'No autorizado';end if;
 admin_access:=private.hl_operational_property_role(r.property_id,array['owner','manager','admin']);
 if p_rules is not null then
  if not admin_access or jsonb_typeof(p_rules)<>'object' or r.estado not in('confirmada','alojado','pendiente') or coalesce(r.no_show,false) then raise exception 'No autorizado para configurar reglas';end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_night_audit_ledger:'||r.property_id::text,0));
  select * into r from public.reservas where id=p_reservation_id and property_id=r.property_id for update;
  if not found or r.estado not in('confirmada','alojado','pendiente') or coalesce(r.no_show,false) then raise exception 'Reserva protegida';end if;
  for rule in select key,value from jsonb_each_text(p_rules) loop
   if rule.key not in('parking','pet','service','extra','fee') then raise exception 'Categoría inválida';end if;
   select * into f from public.hotel_folios where id=rule.value::uuid and property_id=r.property_id and reservation_id=r.id and status='open' and currency=r.moneda for update;
   if not found or f.room_id is not null or f.payer_type<>'guest' or coalesce(nullif(trim(f.payer_name),''),r.nombre_huesped) is distinct from r.nombre_huesped then raise exception 'Sólo se admite un folio adicional abierto del mismo titular y moneda';end if;
  end loop;
  delete from private.hl_reservation_folio_rules_v2 where property_id=r.property_id and reservation_id=r.id;
  insert into private.hl_reservation_folio_rules_v2(property_id,reservation_id,category,folio_id,updated_by) select r.property_id,r.id,key,value::uuid,auth.uid() from jsonb_each_text(p_rules);
  insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id) values(r.property_id,r.id,'folio_rules','Reglas de distribución actualizadas','Sólo cargos nuevos sin destino explícito',p_rules,auth.uid());
 end if;
 select coalesce(jsonb_object_agg(a.category,a.folio_id),'{}') into result from private.hl_reservation_folio_rules_v2 a join public.hotel_folios ff on ff.id=a.folio_id and ff.property_id=a.property_id and ff.reservation_id=a.reservation_id and ff.status='open' and ff.currency=r.moneda and ff.payer_type='guest' and ff.room_id is null and coalesce(nullif(trim(ff.payer_name),''),r.nombre_huesped)=r.nombre_huesped where a.property_id=r.property_id and a.reservation_id=r.id;
 return jsonb_build_object('rules',result,'can_manage',admin_access,'operational_date',public.hl_operational_date(r.property_id,now()),'property_name',(select name from public.properties where id=r.property_id));
end $function$
;
create or replace function private.hl_guard_scheduled_service_stay_v2() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from private.hl_scheduled_service_charges_v2 q where q.property_id=old.property_id and q.reservation_id=old.id and (q.service_date<new.fecha_entrada or q.service_date>new.fecha_salida) and exists(select 1 from jsonb_array_elements(coalesce(new.servicios,'[]')) e where 'service:'||(e->>'id')=q.service_key)) then raise exception 'La estadía propuesta deja un producto programado fuera de sus fechas. Anulalo o corregí la estadía.';end if;
 return new;
end $$;
revoke all on function private.hl_guard_scheduled_service_stay_v2() from public,anon,authenticated;
create trigger hl_guard_scheduled_service_stay_v2 before update of fecha_entrada,fecha_salida on public.reservas for each row when (old.fecha_entrada is distinct from new.fecha_entrada or old.fecha_salida is distinct from new.fecha_salida) execute function private.hl_guard_scheduled_service_stay_v2();