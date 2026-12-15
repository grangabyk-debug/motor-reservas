-- Non-fiscal selection preview and immutable issuance. Keep legacy X RPC for backwards compatibility.
create or replace function public.hl_preview_reservation_internal_x(p_property_id uuid,p_reservation_id bigint)
returns jsonb language plpgsql security definer set search_path=public,private,pg_temp as $$
declare r public.reservas%rowtype; lines jsonb; sum_total numeric; v_total numeric; v_net numeric; v_tax numeric; v_paid numeric; hotel text; result jsonb;
begin
 if auth.uid() is null or not private.hl_operational_property_access(p_property_id)
 or not private.user_has_property_role(p_property_id,array['owner','admin','manager','reception','night_audit']::text[])
 then raise exception using errcode='42501',message='No autorizado para consultar estos comprobantes.';end if;
 select * into r from public.reservas where property_id=p_property_id and id=p_reservation_id;
 if not found then raise exception using errcode='42501',message='Reserva no disponible.';end if;
 if coalesce(r.estado,'') in ('cancelada','fusionada') then raise exception 'La reserva no admite un nuevo estado de cuenta.';end if;
 v_total:=round(coalesce(r.precio_total,0),2);
 select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'description',i.description,'quantity',i.quantity,'total',round(i.total,2),'tax',round(coalesce(i.tax,0),2),'service_date',i.service_date,'folio',f.label,'room_id',i.room_id,'detail',i.detail) order by f.sort_order,i.service_date,i.created_at,i.id),'[]'::jsonb),coalesce(sum(round(i.total,2)),0)
 into lines,sum_total from public.hotel_folio_items i left join public.hotel_folios f on f.id=i.folio_id and f.property_id=i.property_id and f.reservation_id=i.reservation_id
 where i.property_id=p_property_id and i.reservation_id=p_reservation_id and i.status='active';
 if jsonb_array_length(lines)=0 or sum_total<>v_total or v_total<0 then raise exception 'Los cargos no coinciden con el total de la reserva. Revisá los folios antes de emitir.';end if;
 if exists(select 1 from public.hotel_folio_items i where i.property_id=p_property_id and i.reservation_id=p_reservation_id and i.status='active' and i.currency is distinct from coalesce(r.moneda,'ARS')) then raise exception 'La cuenta contiene cargos en otra moneda. Revisá los folios.';end if;
 v_tax:=case when coalesce(r.impuestos_desglosados,false) then round(coalesce(r.iva_importe,0),2) else 0 end;
 v_net:=case when coalesce(r.impuestos_desglosados,false) then round(coalesce(r.precio_sin_impuestos_nacionales,v_total-v_tax),2) else v_total end;
 if v_net+v_tax<>v_total then raise exception 'El desglose de impuestos no coincide con el total.';end if;
 select round(coalesce(sum(greatest(0,coalesce(p.monto,0)-coalesce(p.refunded_amount,0))),0),2) into v_paid from public.pagos p
 where p.property_id=p_property_id and p.reserva_id=p_reservation_id and lower(trim(coalesce(p.estado,''))) not in ('anulado','anulada','cancelado','cancelada','void','rechazado','rechazada','rejected','cancelled');
 select coalesce(nullif(trim(s.hotel_name),''),nullif(trim(p.name),''),'Alojamiento') into hotel from public.properties p left join public.hotel_os_settings s on s.property_id=p.id where p.id=p_property_id;
 result:=jsonb_build_object('hotel',hotel,'reservation',coalesce(r.numero_reserva,r.id::text),'guest',r.nombre_huesped,'arrival',r.fecha_entrada,'departure',r.fecha_salida,'currency',coalesce(r.moneda,'ARS'),'lines',lines,'subtotal',v_net,'tax',v_tax,'total',v_total,'paid',v_paid,'pending',greatest(0,v_total-v_paid),'credit',greatest(0,v_paid-v_total));
 return result||jsonb_build_object('version',md5(result::text));
end $$;
create or replace function public.hl_issue_reservation_internal_x_selected(p_property_id uuid,p_reservation_id bigint,p_request_id uuid,p_item_ids uuid[],p_version text)
returns jsonb language plpgsql security definer set search_path=public,private,pg_temp as $$
declare x private.hotel_reservation_internal_x%rowtype; preview jsonb; selected jsonb; v_total numeric; v_tax numeric; n int; v_number bigint; snap jsonb; ids jsonb;
begin
 if auth.uid() is null or p_request_id is null or not private.hl_operational_property_access(p_property_id)
 or not private.user_has_property_role(p_property_id,array['owner','admin','manager','reception','night_audit']::text[])
 or not exists(select 1 from public.reservas r where r.property_id=p_property_id and r.id=p_reservation_id)
 then raise exception using errcode='42501',message='No autorizado para emitir este comprobante.';end if;
 if cardinality(coalesce(p_item_ids,array[]::uuid[]))=0 or p_version is null then raise exception 'Seleccioná al menos un concepto.';end if;
 select jsonb_agg(id order by id) into ids from (select distinct unnest(p_item_ids) id) q;
 if jsonb_array_length(ids)<>cardinality(p_item_ids) or array_position(p_item_ids,null) is not null then raise exception 'Selección inválida.';end if;
 perform 1 from public.reservas where property_id=p_property_id and id=p_reservation_id for share;
 perform pg_advisory_xact_lock(hashtextextended('hl-internal-x:'||p_property_id::text,0));
 select * into x from private.hotel_reservation_internal_x where property_id=p_property_id and request_id=p_request_id;
 if found then
   if x.reservation_id<>p_reservation_id or x.snapshot->'selected_ids' is distinct from ids then raise exception 'Solicitud de comprobante inválida.';end if;
   return to_jsonb(x)-'request_id'-'created_by';
 end if;
 preview:=public.hl_preview_reservation_internal_x(p_property_id,p_reservation_id);
 if preview->>'version' is distinct from p_version then raise exception 'La cuenta cambió. Actualizá los conceptos y revisá la selección antes de emitir.';end if;
 select coalesce(jsonb_agg(line order by ord),'[]'::jsonb),coalesce(sum((line->>'total')::numeric),0),coalesce(sum((line->>'tax')::numeric),0),count(*) into selected,v_total,v_tax,n
 from jsonb_array_elements(preview->'lines') with ordinality as l(line,ord) where (line->>'id')::uuid=any(p_item_ids);
 if n<>cardinality(p_item_ids) or v_total<0 then raise exception 'La selección contiene cargos no disponibles o un total negativo.';end if;
 if n=jsonb_array_length(preview->'lines') then
   snap:=(preview-'version')||jsonb_build_object('scope','full','selected_ids',ids);
 else
   -- Do not attribute general reservation payments to an arbitrary subset.
   snap:=(preview-'version'-'paid'-'pending'-'credit')||jsonb_build_object('scope','partial','selected_ids',ids,'lines',selected,'subtotal',v_total-v_tax,'tax',v_tax,'total',v_total);
 end if;
 select coalesce(max(number),0)+1 into v_number from private.hotel_reservation_internal_x where property_id=p_property_id;
 insert into private.hotel_reservation_internal_x(property_id,reservation_id,number,request_id,snapshot,created_by) values(p_property_id,p_reservation_id,v_number,p_request_id,snap,auth.uid()) returning * into x;
 return to_jsonb(x)-'request_id'-'created_by';
end $$;
revoke all on function public.hl_preview_reservation_internal_x(uuid,bigint),public.hl_issue_reservation_internal_x_selected(uuid,bigint,uuid,uuid[],text) from public,anon,authenticated;
grant execute on function public.hl_preview_reservation_internal_x(uuid,bigint),public.hl_issue_reservation_internal_x_selected(uuid,bigint,uuid,uuid[],text) to authenticated;
