create or replace function private.hl_add_folio_products_v2(p_folio_id uuid,p_batch_id uuid,p_lines jsonb,p_expected_total numeric,p_note text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare f public.hotel_folios%rowtype; r public.reservas%rowtype; c public.hotel_charge_catalog%rowtype; v_property uuid; v_reservation bigint; line jsonb; svc jsonb; added jsonb:='[]'; qty integer; nights integer; factor integer; net numeric; tax numeric; net_sum numeric:=0; tax_sum numeric:=0; vat numeric; mode text; base_net numeric; next_total numeric; existing jsonb; req jsonb; v_id text; count_items int;
begin
 select property_id,reservation_id into v_property,v_reservation from public.hotel_folios where id=p_folio_id;
 if auth.uid() is null or v_property is null or not private.hl_operational_property_role(v_property,array['owner','manager','reception','admin','night_audit']) then raise exception 'No autorizado';end if;
 if p_batch_id is null or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 30 or p_expected_total is null or p_expected_total<=0 or char_length(coalesce(p_note,''))>500 then raise exception 'Selección inválida';end if;
 req:=jsonb_build_object('folio_id',p_folio_id,'lines',p_lines,'expected_total',p_expected_total,'note',coalesce(p_note,''));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_night_audit_ledger:'||v_property::text,0));
 select * into r from public.reservas where id=v_reservation and property_id=v_property for update;
 if not found then raise exception 'Reserva no disponible';end if;
 select e into existing from jsonb_array_elements(coalesce(r.servicios,'[]')) e where e->>'batch_id'=p_batch_id::text limit 1;
 if existing is not null then
  if existing->'batch_request' is distinct from req then raise exception 'El identificador del lote ya se utilizó con otros datos';end if;
  return jsonb_build_object('batch_id',p_batch_id,'total',p_expected_total,'replayed',true);
 end if;
 select * into f from public.hotel_folios where id=p_folio_id and reservation_id=r.id and property_id=v_property for update;
 if not found or f.status<>'open' or f.currency is distinct from r.moneda or r.estado not in('confirmada','alojado','pendiente') or coalesce(r.no_show,false) then raise exception 'La reserva o el folio no admiten nuevos cargos';end if;
 if exists(select 1 from public.pagos where property_id=v_property and reserva_id=v_reservation) or exists(select 1 from public.hotel_finance_documents where property_id=v_property and reservation_id=v_reservation and status<>'void') then raise exception 'La carga múltiple aún requiere una reserva sin historial de pagos ni documentos financieros';end if;
 if (select count(distinct e->>'catalog_id') from jsonb_array_elements(p_lines) e)<>jsonb_array_length(p_lines) then raise exception 'Productos repetidos o inválidos';end if;
 nights:=greatest(1,r.fecha_salida-r.fecha_entrada);vat:=case when coalesce(r.impuestos_desglosados,false) then coalesce(r.iva_porcentaje,0) else 0 end;
 select coalesce(settings->'taxes'->>'price_tax_mode','tax_included') into mode from public.property_settings where property_id=v_property;
 mode:=case when mode='tax_excluded' then 'tax_excluded' else 'tax_included' end;
 for line in select value from jsonb_array_elements(p_lines) loop
  if coalesce(line->>'quantity','') !~ '^[0-9]{1,3}$' then raise exception 'Cantidad inválida';end if;
  qty:=(line->>'quantity')::integer;
  select * into c from public.hotel_charge_catalog where id=(line->>'catalog_id')::uuid and property_id=v_property and active for share;
  if not found or qty not between 1 and 999 or c.amount<=0 or c.charge_mode not in('per_unit','per_stay','per_night','per_person','per_person_night') or c.category not in('parking','pet','service','extra','fee') then raise exception 'Producto no disponible';end if;
  factor:=case when c.charge_mode in('per_night','per_person_night') then nights else 1 end;
  net:=round(c.amount*qty*factor,2);tax:=round(net*vat/100,2);
  v_id:='batch-'||p_batch_id::text||'-'||c.id::text;
  svc:=jsonb_build_object('id',v_id,'batch_id',p_batch_id,'batch_request',req,'catalog_id',c.id,'nombre',c.name,'categoria',c.category,'modo_cobro',c.charge_mode,'precio',c.amount,'precio_comercial',case when mode='tax_included' then round(c.amount*(1+vat/100),2) else round(c.amount,2) end,'cantidad',qty,'noches',case when factor>1 or c.charge_mode in('per_night','per_person_night') then nights else null end,'desde',case when c.charge_mode in('per_night','per_person_night') then r.fecha_entrada else null end,'hasta',case when c.charge_mode in('per_night','per_person_night') then r.fecha_salida else null end,'toda_estadia',case when c.charge_mode in('per_night','per_person_night') then true else null end,'folio_id',f.id,'habitacion_id',f.room_id,'detalle',concat_ws(' · ',qty||' unidad(es)',case when c.charge_mode in('per_night','per_person_night') then nights||' noche(s)' else null end,nullif(trim(p_note),'')),'total',net,'total_final',net+tax,'price_tax_mode',mode,'created_at',now());
  added:=added||jsonb_build_array(svc);net_sum:=net_sum+net;tax_sum:=tax_sum+tax;
 end loop;
 if round(p_expected_total,2)<>net_sum+tax_sum then raise exception 'El precio cambió; revisá el catálogo antes de guardar';end if;
 base_net:=greatest(0,coalesce(r.precio_sin_impuestos_nacionales,r.precio_total-coalesce(r.iva_importe,0),0));
 next_total:=round(coalesce(r.precio_total,0)+net_sum+tax_sum,2);
 update public.reservas set servicios=coalesce(r.servicios,'[]')||added,precio_total=next_total,subtotal=case when coalesce(r.impuestos_desglosados,false) then base_net+net_sum else r.subtotal end,precio_sin_impuestos_nacionales=case when coalesce(r.impuestos_desglosados,false) then base_net+net_sum else r.precio_sin_impuestos_nacionales end,iva_importe=case when coalesce(r.impuestos_desglosados,false) then coalesce(r.iva_importe,0)+tax_sum else r.iva_importe end where id=r.id and property_id=v_property;
 perform private.hl_sync_reservation_folios_internal(r.id);
 select count(*) into count_items from public.hotel_folio_items i join jsonb_array_elements(added) a on i.source_key='service:'||(a->>'id') where i.property_id=v_property and i.reservation_id=r.id and i.status='active' and i.folio_id=f.id and i.currency=f.currency and i.total=(a->>'total_final')::numeric;
 if count_items<>jsonb_array_length(added) or abs((select coalesce(sum(total),0) from public.hotel_folio_items where reservation_id=r.id and property_id=v_property and status='active')-next_total)>.009 then raise exception 'Los cargos no concilian con la reserva; operación revertida';end if;
 insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id) values(v_property,r.id,'charge','Productos agregados',jsonb_array_length(added)||' conceptos · '||f.label,jsonb_build_object('batch_id',p_batch_id,'folio_id',f.id,'count',jsonb_array_length(added),'amount',net_sum+tax_sum,'currency',f.currency),auth.uid());
 return jsonb_build_object('batch_id',p_batch_id,'total',net_sum+tax_sum,'replayed',false);
end $$;
revoke all on function private.hl_add_folio_products_v2(uuid,uuid,jsonb,numeric,text) from public,anon,authenticated;
grant execute on function private.hl_add_folio_products_v2(uuid,uuid,jsonb,numeric,text) to authenticated;
create or replace function public.hl_add_folio_products_v2(p_folio_id uuid,p_batch_id uuid,p_lines jsonb,p_expected_total numeric,p_note text default null)
returns jsonb language sql security invoker set search_path='' as $$select private.hl_add_folio_products_v2(p_folio_id,p_batch_id,p_lines,p_expected_total,p_note)$$;
revoke all on function public.hl_add_folio_products_v2(uuid,uuid,jsonb,numeric,text) from public,anon,authenticated;
grant execute on function public.hl_add_folio_products_v2(uuid,uuid,jsonb,numeric,text) to authenticated;
