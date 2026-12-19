-- Starter. Mantener los permisos, firmas y controles vigentes. Sin actualización del histórico.
-- Cada fragmento debe existir una sola vez en la versión instalada.
do $migration$
declare definition text; original text; replacement text;
begin
  definition:=pg_get_functiondef('public.hl_checkout_reservation_room_atomic(bigint,bigint)'::regprocedure);
  original:=$old$select count(*) into v_active_total from public.hotel_reservation_guests x where x.reservation_id=v.id and x.checked_out_at is null;$old$;
  replacement:=$new$-- El titular puede ser la única ficha cargada. Respetar la ocupación que
 -- queda en otras habitaciones, aunque aún falte completar su nómina.
 select count(*) into v_active_total
 from public.hotel_reservation_guests x
 where x.property_id=v.property_id and x.reservation_id=v.id and x.checked_out_at is null;
 select greatest(v_active_total,coalesce(sum(active.pax),0))::integer into v_active_total
 from (
   select room->>'habitacion_id' as unit, max((room->>'huespedes')::integer) as pax
   from jsonb_array_elements(v_details) room
   where room->>'habitacion_id'=any(v_room_ids::text[])
     and not (v.room_checkout_dates ? (room->>'habitacion_id'))
     and coalesce(room->>'segment_role','active_room') not in
       ('previous_room','transient_room','cancelled_room','scheduled_room')
     and room->>'huespedes' ~ '^[0-9]{1,6}$'
   group by room->>'habitacion_id'
 ) active;$new$;
  if (length(definition)-length(replace(definition,original,'')))<>length(original) then
    raise exception 'Revisar la versión instalada de public.hl_checkout_reservation_room_atomic';
  end if;
  definition:=replace(definition,original,replacement);
  execute definition;
  definition:=pg_get_functiondef('private.hl_add_folio_products_v2(uuid,uuid,jsonb,numeric,text)'::regprocedure);
  original:=$old$net numeric; tax numeric; net_sum numeric$old$;
  replacement:=$new$net numeric; tax numeric; line_gross numeric; net_sum numeric$new$;
  if (length(definition)-length(replace(definition,original,'')))<>length(original) then
    raise exception 'Revisar la versión instalada de private.hl_add_folio_products_v2';
  end if;
  definition:=replace(definition,original,replacement);
  original:=$old$net:=round(c.amount*qty*factor,2);tax:=round(net*vat/100,2);$old$;
  replacement:=$new$-- El catálogo cotiza el precio final por unidad. Desglosar el IVA una sola vez.
  line_gross:=round(c.amount*(1+vat/100),2)*qty*factor;
  net:=round(line_gross/(1+vat/100),2);
  tax:=line_gross-net;$new$;
  if (length(definition)-length(replace(definition,original,'')))<>length(original) then
    raise exception 'Revisar la versión instalada de private.hl_add_folio_products_v2';
  end if;
  definition:=replace(definition,original,replacement);
  original:=$old$'precio_comercial',case when mode='tax_included' then round(c.amount*(1+vat/100),2) else round(c.amount,2) end$old$;
  replacement:=$new$'pricing_version','catalog_final_v1','precio_comercial',round(c.amount*(1+vat/100),2)$new$;
  if (length(definition)-length(replace(definition,original,'')))<>length(original) then
    raise exception 'Revisar la versión instalada de private.hl_add_folio_products_v2';
  end if;
  definition:=replace(definition,original,replacement);
  execute definition;
  definition:=pg_get_functiondef('private.hl_reconcile_reservation_service_tax_totals()'::regprocedure);
  original:=$old$  if abs(v_new_net-v_old_net) < 0.005 then$old$;
  replacement:=$new$  -- Para altas y anulaciones de productos nuevos, solo aceptar la suma de
  -- líneas verificadas y el desglose explícito del mismo movimiento.
  if abs((v_new_net-v_old_net)-v_delta)<0.005 and
     (new.servicios @> '[{"pricing_version":"catalog_final_v1"}]'::jsonb
      or old.servicios @> '[{"pricing_version":"catalog_final_v1"}]'::jsonb) then
    declare batch_net numeric; batch_total numeric;
    begin
      with changes as (
        select e,1 as signum from jsonb_array_elements(coalesce(new.servicios,'[]')) e
        union all
        select e,-1 from jsonb_array_elements(coalesce(old.servicios,'[]')) e
      )
      select sum(signum*(e->>'total')::numeric),sum(signum*(e->>'total_final')::numeric)
        into batch_net,batch_total from changes
       where e->>'pricing_version'='catalog_final_v1'
         and e->>'id' like 'batch-%'
         and (e->>'total')::numeric=round((e->>'total_final')::numeric/(1+v_rate/100),2)
         and (e->>'total_final')::numeric=round((e->>'precio')::numeric*(1+v_rate/100),2)
             *(e->>'cantidad')::integer*coalesce((e->>'noches')::integer,1);
      if batch_net=v_delta and round(new.precio_total-old.precio_total,2)=batch_total
         and round(new.iva_importe-v_old_tax,2)=batch_total-batch_net
         and round(v_new_net+new.iva_importe,2)=new.precio_total then
        new.subtotal:=round(v_new_net+greatest(0,coalesce(new.descuento_importe,0)),2);
        new.precio_sin_impuestos_nacionales:=round(v_new_net,2);
        return new;
      end if;
    end;
  end if;

  if abs(v_new_net-v_old_net) < 0.005 then$new$;
  if (length(definition)-length(replace(definition,original,'')))<>length(original) then
    raise exception 'Revisar la versión instalada de private.hl_reconcile_reservation_service_tax_totals';
  end if;
  definition:=replace(definition,original,replacement);
  execute definition;
  definition:=pg_get_functiondef('private.hl_sync_reservation_folios_internal(bigint)'::regprocedure);
  original:=$old$  if coalesce(r.descuento_importe,0)>0 then$old$;
  replacement:=$new$  -- Conservar el precio de las nuevas líneas de catálogo en cada resincronización.
  -- IVA por diferencia. No modificar documentos emitidos ni cargos anteriores.
  if r.impuestos_desglosados and r.servicios @> '[{"pricing_version":"catalog_final_v1"}]'::jsonb then
    update public.hotel_folio_items i
       set total=(s->>'total_final')::numeric, tax=(s->>'total_final')::numeric-i.subtotal
      from jsonb_array_elements(r.servicios) s
     where i.property_id=r.property_id and i.reservation_id=r.id
       and i.source_key='service:'||(s->>'id') and i.status='active'
       and i.invoice_document_id is null and i.metadata->>'auto_synced'='true'
       and s->>'pricing_version'='catalog_final_v1' and s->>'id' like 'batch-%'
       and i.subtotal=(s->>'total')::numeric
       and i.subtotal=round((s->>'total_final')::numeric/(1+coalesce(r.iva_porcentaje,0)/100),2)
       and (s->>'total_final')::numeric=round((s->>'precio')::numeric*(1+coalesce(r.iva_porcentaje,0)/100),2)
           *(s->>'cantidad')::integer*coalesce((s->>'noches')::integer,1)
       and i.total is distinct from (s->>'total_final')::numeric;
  end if;

  if coalesce(r.descuento_importe,0)>0 then$new$;
  if (length(definition)-length(replace(definition,original,'')))<>length(original) then
    raise exception 'Revisar la versión instalada de private.hl_sync_reservation_folios_internal';
  end if;
  definition:=replace(definition,original,replacement);
  execute definition;
end;
$migration$;
