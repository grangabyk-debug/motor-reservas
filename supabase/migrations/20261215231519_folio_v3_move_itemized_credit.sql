CREATE OR REPLACE FUNCTION private.hl_move_folio_items_v3(p_source_folio_id uuid, p_target_folio_id uuid, p_item_ids uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f public.hotel_folios%rowtype; target public.hotel_folios%rowtype; i public.hotel_folio_items%rowtype; v_property uuid; v_reservation bigint; n integer:=0; p public.pagos%rowtype; before_credit numeric; before_items jsonb; after_items jsonb; has_payments boolean;
begin
 select property_id,reservation_id into v_property,v_reservation from public.hotel_folios where id=p_source_folio_id;
 if auth.uid() is null or v_property is null or not private.hl_operational_property_role(v_property,array['owner','manager','reception','admin','night_audit']) then raise exception 'No autorizado';end if;
 if p_source_folio_id=p_target_folio_id or coalesce(cardinality(p_item_ids),0) not between 1 and 200 or cardinality(p_item_ids)<>(select count(distinct x) from unnest(p_item_ids) x) then raise exception 'Selección inválida';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_night_audit_ledger:'||v_property::text,0));
 perform 1 from public.reservas where id=v_reservation and property_id=v_property for update;
 perform 1 from public.hotel_folios where id in(p_source_folio_id,p_target_folio_id) and property_id=v_property and reservation_id=v_reservation order by id for update;
 select * into f from public.hotel_folios where id=p_source_folio_id and property_id=v_property and reservation_id=v_reservation;
 select * into target from public.hotel_folios where id=p_target_folio_id and property_id=v_property and reservation_id=v_reservation;
 if f.id is null or target.id is null or f.status<>'open' or target.status<>'open' or f.currency<>target.currency then raise exception 'Folios incompatibles o cerrados';end if;
 has_payments:=exists(select 1 from public.pagos where property_id=v_property and reserva_id=v_reservation);
 if has_payments then
  if f.payer_type<>target.payer_type or coalesce(nullif(trim(f.payer_name),''),(select nombre_huesped from public.reservas where id=v_reservation)) is distinct from coalesce(nullif(trim(target.payer_name),''),(select nombre_huesped from public.reservas where id=v_reservation)) then raise exception 'Los folios tienen pagadores distintos';end if;
  if exists(select 1 from public.hotel_finance_documents where property_id=v_property and reservation_id=v_reservation and status<>'void') then raise exception 'Hay documentación financiera protegida';end if;
  for p in select * from public.pagos where property_id=v_property and reserva_id=v_reservation order by id for update loop
    if lower(coalesce(p.estado,'')) not in ('confirmado','aprobado') or coalesce(p.refunded_amount,0)<>0 or p.moneda<>f.currency or coalesce(p.monto,0)<=0 or jsonb_typeof(p.charge_allocations) is distinct from 'array' or coalesce(jsonb_array_length(p.charge_allocations),0)=0 then raise exception 'Pago histórico o devolución requiere conciliación';end if;
    if (select coalesce(sum(a.amount),0) from public.hotel_folio_item_payment_allocations a where a.payment_id=p.id)<>p.monto or (select coalesce(sum(a.amount),0) from public.hotel_folio_payment_allocations a where a.payment_id=p.id)<>p.monto then raise exception 'Pago sin imputación completa';end if;
    if exists(select 1 from jsonb_array_elements(p.charge_allocations) e left join public.hotel_folio_item_payment_allocations a on a.payment_id=p.id and a.folio_item_id=(e->>'folio_item_id')::uuid left join public.hotel_folio_items i on i.id=a.folio_item_id where a.id is null or i.id is null or i.status<>'active' or i.property_id<>v_property or i.reservation_id<>v_reservation or i.currency<>f.currency or a.folio_id<>i.folio_id or a.amount<>(e->>'amount')::numeric) then raise exception 'Imputaciones históricas no coinciden';end if;
    if exists(select 1 from public.hotel_folio_item_payment_allocations a where a.payment_id=p.id and not exists(select 1 from jsonb_array_elements(p.charge_allocations) e where (e->>'folio_item_id')::uuid=a.folio_item_id)) then raise exception 'Imputaciones adicionales no coinciden';end if;
    if exists(select 1 from public.hotel_folio_item_payment_allocations a where a.payment_id=p.id group by a.folio_id having sum(a.amount) is distinct from (select b.amount from public.hotel_folio_payment_allocations b where b.payment_id=p.id and b.folio_id=a.folio_id)) then raise exception 'Pago y folio no concilian';end if;
  end loop;
 else
  if exists(select 1 from public.hotel_folio_payment_allocations where property_id=v_property and reservation_id=v_reservation) or exists(select 1 from public.hotel_folio_item_payment_allocations where property_id=v_property and reservation_id=v_reservation) then raise exception 'Imputaciones sin pago';end if;
 end if;
 select coalesce(jsonb_agg(jsonb_build_array(payment_id,folio_item_id,amount,currency) order by payment_id,folio_item_id),'[]') into before_items from public.hotel_folio_item_payment_allocations where property_id=v_property and reservation_id=v_reservation;

 for i in select * from public.hotel_folio_items where id=any(p_item_ids) and folio_id=f.id and property_id=v_property and reservation_id=v_reservation order by id for update loop
  if i.status<>'active' or i.invoice_document_id is not null or i.currency<>target.currency or i.total<=0 or i.source_type in ('discount','adjustment') or (target.room_id is not null and target.room_id is distinct from i.room_id) or exists(select 1 from public.hotel_finance_documents d where d.property_id=v_property and d.reservation_id=v_reservation and d.status<>'void' and (d.folio_id=f.id or d.folio_id=target.id)) then raise exception 'Hay cargos protegidos o incompatibles en la selección';end if;
  n:=n+1;
 end loop;
 if n<>cardinality(p_item_ids) then raise exception 'La selección cambió';end if;
 insert into private.hl_folio_item_assignments(item_id,property_id,reservation_id,folio_id,assignment_source,assigned_by) select id,property_id,reservation_id,target.id,'manual',auth.uid() from public.hotel_folio_items where id=any(p_item_ids) and folio_id=f.id
 on conflict(item_id) do update set folio_id=excluded.folio_id,assignment_source='manual',assigned_by=excluded.assigned_by,updated_at=now();
 update public.hotel_folio_items set folio_id=target.id,updated_at=now() where id=any(p_item_ids) and folio_id=f.id and property_id=v_property and reservation_id=v_reservation;
 if has_payments then
  for p in select * from public.pagos where property_id=v_property and reserva_id=v_reservation and exists(select 1 from jsonb_array_elements(charge_allocations) e where (e->>'folio_item_id')::uuid=any(p_item_ids)) order by id loop
   update public.pagos set charge_allocations=p.charge_allocations where id=p.id and property_id=v_property;
  end loop;
  select coalesce(jsonb_agg(jsonb_build_array(payment_id,folio_item_id,amount,currency) order by payment_id,folio_item_id),'[]') into after_items from public.hotel_folio_item_payment_allocations where property_id=v_property and reservation_id=v_reservation;
  if after_items is distinct from before_items or exists(select 1 from public.hotel_folio_item_payment_allocations a join public.hotel_folio_items i on i.id=a.folio_item_id where a.property_id=v_property and a.reservation_id=v_reservation and a.folio_id<>i.folio_id) then raise exception 'La imputación cambió; operación revertida';end if;
 end if;
 insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id) values(v_property,v_reservation,'folio_item_moved','Cargos redistribuidos',f.label||' → '||target.label,jsonb_build_object('item_ids',p_item_ids,'from_folio_id',f.id,'to_folio_id',target.id,'count',n),auth.uid());
 return n;
end $function$
;
revoke all on function private.hl_move_folio_items_v3(uuid,uuid,uuid[]) from public,anon,authenticated;
grant execute on function private.hl_move_folio_items_v3(uuid,uuid,uuid[]) to authenticated;
create or replace function public.hl_move_folio_items_v3(p_source_folio_id uuid,p_target_folio_id uuid,p_item_ids uuid[]) returns integer language sql security invoker set search_path='' as $$select private.hl_move_folio_items_v3(p_source_folio_id,p_target_folio_id,p_item_ids)$$;
revoke all on function public.hl_move_folio_items_v3(uuid,uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.hl_move_folio_items_v3(uuid,uuid,uuid[]) to authenticated;