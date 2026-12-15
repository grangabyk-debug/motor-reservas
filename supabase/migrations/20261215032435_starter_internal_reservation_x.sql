-- Non-fiscal, immutable internal reservation statements; isolated from ARCA, folios and payments.
create table if not exists private.hotel_reservation_internal_x (
 id uuid primary key default gen_random_uuid(),
 property_id uuid not null references public.properties(id) on delete restrict,
 reservation_id bigint not null references public.reservas(id) on delete restrict,
 number bigint not null check(number>0),
 request_id uuid not null,
 snapshot jsonb not null,
 created_by uuid references auth.users(id) on delete set null,
 issued_at timestamptz not null default clock_timestamp(),
 unique(property_id,number),
 unique(property_id,request_id)
);
create index if not exists hotel_reservation_internal_x_reservation_idx on private.hotel_reservation_internal_x(property_id,reservation_id,number desc);
alter table private.hotel_reservation_internal_x enable row level security;
revoke all on private.hotel_reservation_internal_x from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.hl_issue_reservation_internal_x(p_property_id uuid, p_reservation_id bigint, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare r public.reservas%rowtype; x private.hotel_reservation_internal_x%rowtype; v_lines jsonb; v_sum numeric;
 v_paid numeric; v_total numeric; v_net numeric; v_vat numeric; v_hotel text; v_number bigint; v_snapshot jsonb;
begin
 if auth.uid() is null or p_request_id is null or not private.hl_operational_property_access(p_property_id)
 or not private.user_has_property_role(p_property_id,array['owner','admin','manager','reception','night_audit']::text[])
 then raise exception using errcode='42501',message='No autorizado para emitir este comprobante.';end if;
 select * into r from public.reservas where property_id=p_property_id and id=p_reservation_id for share;
 if not found then raise exception using errcode='42501',message='Reserva no disponible.';end if;
 perform pg_advisory_xact_lock(hashtextextended('hl-internal-x:'||p_property_id::text,0));
 select * into x from private.hotel_reservation_internal_x where property_id=p_property_id and request_id=p_request_id;
 if found then
   if x.reservation_id<>p_reservation_id then raise exception using errcode='22023',message='Solicitud de comprobante inválida.';end if;
   return to_jsonb(x)-'request_id'-'created_by';
 end if;
 if coalesce(r.estado,'') in ('cancelada','fusionada') then raise exception 'La reserva no admite un nuevo estado de cuenta.';end if;
 v_total:=round(coalesce(r.precio_total,0),2);
 if v_total<0 then raise exception 'La reserva tiene un total inválido.';end if;
 select coalesce(jsonb_agg(jsonb_build_object('description',i.description,'quantity',i.quantity,'total',round(i.total,2),'service_date',i.service_date) order by i.service_date,i.created_at,i.id),'[]'::jsonb),
 coalesce(sum(round(i.total,2)),0) into v_lines,v_sum
 from public.hotel_folio_items i where i.property_id=p_property_id and i.reservation_id=p_reservation_id and i.status='active';
 if jsonb_array_length(v_lines)=0 or v_sum<>v_total then raise exception 'Los cargos no coinciden con el total de la reserva. Revisá los folios antes de emitir.';end if;
 v_vat:=case when coalesce(r.impuestos_desglosados,false) then round(coalesce(r.iva_importe,0),2) else 0 end;
 v_net:=case when coalesce(r.impuestos_desglosados,false) then round(coalesce(r.precio_sin_impuestos_nacionales,v_total-v_vat),2) else v_total end;
 if v_net+v_vat<>v_total then raise exception 'El desglose de impuestos no coincide con el total. Revisá la cuenta.';end if;
 select round(coalesce(sum(greatest(0,coalesce(p.monto,0)-coalesce(p.refunded_amount,0))),0),2) into v_paid from public.pagos p
 where p.property_id=p_property_id and p.reserva_id=p_reservation_id and lower(trim(coalesce(p.estado,''))) not in ('anulado','anulada','cancelado','cancelada','void','rechazado','rechazada','rejected','cancelled');
 select coalesce(nullif(trim(s.hotel_name),''),nullif(trim(p.name),''),'Alojamiento') into v_hotel from public.properties p left join public.hotel_os_settings s on s.property_id=p.id where p.id=p_property_id;
 v_snapshot:=jsonb_build_object('hotel',v_hotel,'reservation',coalesce(r.numero_reserva,r.id::text),'guest',r.nombre_huesped,'arrival',r.fecha_entrada,'departure',r.fecha_salida,'currency',coalesce(r.moneda,'ARS'),'lines',v_lines,'subtotal',v_net,'tax',v_vat,'total',v_total,'paid',v_paid,'pending',greatest(0,v_total-v_paid),'credit',greatest(0,v_paid-v_total));
 select coalesce(max(number),0)+1 into v_number from private.hotel_reservation_internal_x where property_id=p_property_id;
 insert into private.hotel_reservation_internal_x(property_id,reservation_id,number,request_id,snapshot,created_by) values(p_property_id,p_reservation_id,v_number,p_request_id,v_snapshot,auth.uid()) returning * into x;
 return to_jsonb(x)-'request_id'-'created_by';
end $function$;

CREATE OR REPLACE FUNCTION public.hl_list_reservation_internal_x(p_property_id uuid, p_reservation_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
begin
 if auth.uid() is null or not private.hl_operational_property_access(p_property_id)
 or not private.user_has_property_role(p_property_id,array['owner','admin','manager','reception','night_audit']::text[])
 or not exists(select 1 from public.reservas r where r.property_id=p_property_id and r.id=p_reservation_id)
 then raise exception using errcode='42501',message='No autorizado para consultar estos comprobantes.';end if;
 return coalesce((select jsonb_agg(to_jsonb(x)-'request_id'-'created_by' order by x.number desc)
 from private.hotel_reservation_internal_x x where x.property_id=p_property_id and x.reservation_id=p_reservation_id),'[]'::jsonb);
end $function$;
revoke all on function public.hl_list_reservation_internal_x(uuid,bigint),public.hl_issue_reservation_internal_x(uuid,bigint,uuid) from public,anon,authenticated;
grant execute on function public.hl_list_reservation_internal_x(uuid,bigint),public.hl_issue_reservation_internal_x(uuid,bigint,uuid) to authenticated;
