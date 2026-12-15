CREATE OR REPLACE FUNCTION private.hl_route_unassigned_service_rule_v2()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target uuid;
begin
 if new.status<>'active' or new.invoice_document_id is not null or new.source_key not like 'service:%' or coalesce(new.metadata->>'auto_synced','false')<>'true' or nullif(new.metadata->'source_payload'->>'folio_id','') is not null or nullif(new.metadata->'source_payload'->>'habitacion_id','') is not null or nullif(new.metadata->'source_payload'->>'room_id','') is not null then return new;end if;
 if exists(select 1 from public.pagos where property_id=new.property_id and reserva_id=new.reservation_id) then return new;end if;
 select f.id into target from private.hl_reservation_folio_rules_v2 a join public.hotel_folios f on f.id=a.folio_id and f.property_id=a.property_id and f.reservation_id=a.reservation_id join public.reservas r on r.id=a.reservation_id and r.property_id=a.property_id where a.property_id=new.property_id and a.reservation_id=new.reservation_id and a.category=new.source_type and f.status='open' and f.currency=new.currency and f.room_id is null and f.payer_type='guest' and coalesce(nullif(trim(f.payer_name),''),r.nombre_huesped)=r.nombre_huesped and r.estado in('confirmada','alojado','pendiente') and not coalesce(r.no_show,false);
 if target is not null then new.folio_id:=target;new.room_id:=null;end if;
 return new;
end $function$
;