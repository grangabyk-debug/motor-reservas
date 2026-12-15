create or replace function private.hl_manage_custom_folio_v2(p_folio_id uuid,p_action text,p_label text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare f public.hotel_folios%rowtype; v_property uuid; v_reservation bigint;
begin
 select property_id,reservation_id into v_property,v_reservation from public.hotel_folios where id=p_folio_id;
 if auth.uid() is null or v_property is null or not private.hl_operational_property_role(v_property,array['owner','manager','reception','admin','night_audit']) then raise exception 'No autorizado';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_night_audit_ledger:'||v_property::text,0));
 perform 1 from public.reservas where id=v_reservation and property_id=v_property for update;
 select * into f from public.hotel_folios where id=p_folio_id and property_id=v_property and reservation_id=v_reservation for update;
 if not found or f.status<>'open' or f.is_primary or f.room_id is not null or f.folio_type not in ('custom','guest','company','agency') then raise exception 'Sólo se pueden administrar folios adicionales abiertos';end if;
 if p_action='rename' then
  if nullif(trim(p_label),'') is null or char_length(trim(p_label))>100 then raise exception 'Ingresá un nombre de hasta 100 caracteres';end if;
  update public.hotel_folios set label=trim(p_label),updated_at=now() where id=f.id;
 elsif p_action='remove' then
  if (select count(*) from public.hotel_folios where reservation_id=v_reservation and property_id=v_property and status<>'void')<2 then raise exception 'Debe quedar un folio';end if;
  if exists(select 1 from public.hotel_folio_items where folio_id=f.id) or exists(select 1 from public.hotel_folio_payment_allocations where folio_id=f.id) or exists(select 1 from public.hotel_folio_item_payment_allocations where folio_id=f.id) or exists(select 1 from public.pagos where folio_id=f.id) or exists(select 1 from public.hotel_finance_documents where folio_id=f.id) or exists(select 1 from private.hl_folio_item_assignments where folio_id=f.id) or exists(select 1 from public.reservas where id=v_reservation and strpos(coalesce(servicios::text,''),f.id::text)>0) then raise exception 'El folio tiene movimientos o referencias y no puede retirarse';end if;
  update public.hotel_folios set status='void',updated_at=now() where id=f.id;
 else raise exception 'Acción inválida';end if;
 insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id) values(v_property,v_reservation,'folio_updated',case when p_action='rename' then 'Folio renombrado' else 'Folio vacío retirado' end,f.label,jsonb_build_object('folio_id',f.id,'action',p_action,'previous_label',f.label,'new_label',case when p_action='rename' then trim(p_label) else null end),auth.uid());
 return f.id;
end $$;
revoke all on function private.hl_manage_custom_folio_v2(uuid,text,text) from public,anon,authenticated;
grant execute on function private.hl_manage_custom_folio_v2(uuid,text,text) to authenticated;
create or replace function public.hl_manage_custom_folio_v2(p_folio_id uuid,p_action text,p_label text default null)
returns uuid language sql security invoker set search_path='' as $$select private.hl_manage_custom_folio_v2(p_folio_id,p_action,p_label)$$;
revoke all on function public.hl_manage_custom_folio_v2(uuid,text,text) from public,anon,authenticated;
grant execute on function public.hl_manage_custom_folio_v2(uuid,text,text) to authenticated;

create or replace function private.hl_move_unpaid_folio_items_v2(p_source_folio_id uuid,p_target_folio_id uuid,p_item_ids uuid[])
returns integer language plpgsql security definer set search_path='' as $$
declare f public.hotel_folios%rowtype; target public.hotel_folios%rowtype; i public.hotel_folio_items%rowtype; v_property uuid; v_reservation bigint; n integer:=0;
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
 if exists(select 1 from public.pagos where property_id=v_property and reserva_id=v_reservation) or exists(select 1 from public.hotel_folio_payment_allocations where property_id=v_property and reservation_id=v_reservation) or exists(select 1 from public.hotel_folio_item_payment_allocations where property_id=v_property and reservation_id=v_reservation) then raise exception 'La reserva tiene historial de pagos; requiere conciliación de cargos y pagos';end if;
 for i in select * from public.hotel_folio_items where id=any(p_item_ids) and folio_id=f.id and property_id=v_property and reservation_id=v_reservation order by id for update loop
  if i.status<>'active' or i.invoice_document_id is not null or i.currency<>target.currency or i.total<=0 or i.source_type in ('discount','adjustment') or (target.room_id is not null and target.room_id is distinct from i.room_id) or exists(select 1 from public.hotel_finance_documents d where d.property_id=v_property and d.reservation_id=v_reservation and d.status<>'void' and (d.folio_id=f.id or d.folio_id=target.id)) then raise exception 'Hay cargos protegidos o incompatibles en la selección';end if;
  n:=n+1;
 end loop;
 if n<>cardinality(p_item_ids) then raise exception 'La selección cambió';end if;
 insert into private.hl_folio_item_assignments(item_id,property_id,reservation_id,folio_id,assignment_source,assigned_by) select id,property_id,reservation_id,target.id,'manual',auth.uid() from public.hotel_folio_items where id=any(p_item_ids) and folio_id=f.id
 on conflict(item_id) do update set folio_id=excluded.folio_id,assignment_source='manual',assigned_by=excluded.assigned_by,updated_at=now();
 update public.hotel_folio_items set folio_id=target.id,updated_at=now() where id=any(p_item_ids) and folio_id=f.id and property_id=v_property and reservation_id=v_reservation;
 insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id) values(v_property,v_reservation,'folio_item_moved','Cargos redistribuidos',f.label||' → '||target.label,jsonb_build_object('item_ids',p_item_ids,'from_folio_id',f.id,'to_folio_id',target.id,'count',n),auth.uid());
 return n;
end $$;
revoke all on function private.hl_move_unpaid_folio_items_v2(uuid,uuid,uuid[]) from public,anon,authenticated;
grant execute on function private.hl_move_unpaid_folio_items_v2(uuid,uuid,uuid[]) to authenticated;
create or replace function public.hl_move_unpaid_folio_items_v2(p_source_folio_id uuid,p_target_folio_id uuid,p_item_ids uuid[])
returns integer language sql security invoker set search_path='' as $$select private.hl_move_unpaid_folio_items_v2(p_source_folio_id,p_target_folio_id,p_item_ids)$$;
revoke all on function public.hl_move_unpaid_folio_items_v2(uuid,uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.hl_move_unpaid_folio_items_v2(uuid,uuid,uuid[]) to authenticated;
