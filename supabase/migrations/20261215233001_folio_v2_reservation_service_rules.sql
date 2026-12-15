create table private.hl_reservation_folio_rules_v2(
 property_id uuid not null,
 reservation_id bigint not null,
 category text not null check(category in('parking','pet','service','extra','fee')),
 folio_id uuid not null references public.hotel_folios(id),
 updated_by uuid not null,
 updated_at timestamptz not null default now(),
 primary key(property_id,reservation_id,category)
);
alter table private.hl_reservation_folio_rules_v2 enable row level security;
revoke all on private.hl_reservation_folio_rules_v2 from public,anon,authenticated;
create or replace function private.hl_folio_rules_v2(p_reservation_id bigint,p_rules jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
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
 select coalesce(jsonb_object_agg(a.category,a.folio_id),'{}') into result from private.hl_reservation_folio_rules_v2 a join public.hotel_folios f on f.id=a.folio_id and f.property_id=a.property_id and f.reservation_id=a.reservation_id and f.status='open' and f.currency=r.moneda and f.payer_type='guest' and f.room_id is null and coalesce(nullif(trim(f.payer_name),''),r.nombre_huesped)=r.nombre_huesped where a.property_id=r.property_id and a.reservation_id=r.id;
 return jsonb_build_object('rules',result,'can_manage',admin_access,'property_name',(select name from public.properties where id=r.property_id));
end $$;
revoke all on function private.hl_folio_rules_v2(bigint,jsonb) from public,anon,authenticated;
grant execute on function private.hl_folio_rules_v2(bigint,jsonb) to authenticated;
create or replace function public.hl_folio_rules_v2(p_reservation_id bigint,p_rules jsonb default null) returns jsonb language sql security invoker set search_path='' as $$select private.hl_folio_rules_v2(p_reservation_id,p_rules)$$;
revoke all on function public.hl_folio_rules_v2(bigint,jsonb) from public,anon,authenticated;
grant execute on function public.hl_folio_rules_v2(bigint,jsonb) to authenticated;
create or replace function private.hl_route_unassigned_service_rule_v2() returns trigger language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 if new.status<>'active' or new.invoice_document_id is not null or new.source_key not like 'service:%' or coalesce(new.metadata->>'auto_synced','false')<>'true' or nullif(new.metadata->'source_payload'->>'folio_id','') is not null or nullif(new.metadata->'source_payload'->>'habitacion_id','') is not null or nullif(new.metadata->'source_payload'->>'room_id','') is not null then return new;end if;
 if exists(select 1 from public.pagos where property_id=new.property_id and reserva_id=new.reservation_id) then return new;end if;
 select f.id into target from private.hl_reservation_folio_rules_v2 a join public.hotel_folios f on f.id=a.folio_id and f.property_id=a.property_id and f.reservation_id=a.reservation_id join public.reservas r on r.id=a.reservation_id and r.property_id=a.property_id where a.property_id=new.property_id and a.reservation_id=new.reservation_id and a.category=new.source_type and f.status='open' and f.currency=new.currency and f.room_id is null and f.payer_type='guest' and coalesce(nullif(trim(f.payer_name),''),r.nombre_huesped)=r.nombre_huesped and r.estado in('confirmada','alojado','pendiente') and not coalesce(r.no_show,false);
 if target is not null then new.folio_id:=target;end if;
 return new;
end $$;
revoke all on function private.hl_route_unassigned_service_rule_v2() from public,anon,authenticated;
create trigger ab_hl_route_unassigned_service_rule_v2 before insert on public.hotel_folio_items for each row execute function private.hl_route_unassigned_service_rule_v2();