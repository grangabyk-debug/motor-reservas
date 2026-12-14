-- Candidate only. Advisory current-state review, never changes reservations or payments.
-- An internal receipt is not proof of a bank transfer; absence is informational, not a financial block.
-- No confirmed net payment is not a missed deposit: do not infer a required deposit from a positive price.
create or replace function public.hl_night_audit_preventive_preview(p_property_id uuid,p_date date)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare p_timezone text; v_result jsonb;
begin
 if auth.uid() is null or not private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']::text[]) or not private.property_has_module(p_property_id,'finance') then
  raise exception using errcode='42501',message='No tenés permisos para consultar la revisión preventiva.';
 end if;
 if p_date is null or p_date<>private.hl_night_audit_local_date(p_property_id) then
  raise exception using errcode='22023',message='La revisión preventiva consulta el estado actual, no reconstruye fechas históricas.';
 end if;
 select coalesce(nullif(settings->'preferences'->>'timezone',''),'America/Argentina/Buenos_Aires') into p_timezone from public.property_settings where property_id=p_property_id;
 p_timezone:=coalesce(p_timezone,'America/Argentina/Buenos_Aires');
 with eligible as (
 select r.id,r.numero_reserva,r.fecha_entrada,r.fecha_salida,r.estado,r.moneda,r.precio_total,r.habitacion_id,r.habitaciones_ids,r.habitaciones_detalle,r.room_checkout_dates
 from public.reservas r where r.property_id=p_property_id and r.estado in ('confirmada','alojado')
 and not coalesce(r.no_show,false) and r.merged_into_id is null
), active as (
 select * from eligible where fecha_entrada<=p_date and (fecha_salida>=p_date or estado='alojado')
), payment_state as (
 select a.id,count(p.id) filter(where lower(trim(p.estado)) in ('confirmado','approved') and p.monto>coalesce(p.refunded_amount,0)) as positive_count,
 count(p.id) filter(where p.estado is null or lower(trim(p.estado)) not in ('confirmado','approved','void','anulado','anulada','cancelado','cancelada','cancelled','rejected','rechazado','rechazada','pending','pendiente','refunded','reembolsado')) as unknown_count
 from active a left join public.pagos p on p.property_id=p_property_id and p.reserva_id=a.id
 group by a.id
), due_rooms as (
 select a.id,a.numero_reserva,a.fecha_entrada,a.fecha_salida,a.moneda,x.room_id,
 private.hl_room_folio_balance(a.id,x.room_id) as balance,
 public.hl_reservation_room_effective_end_date(a.habitaciones_detalle,a.room_checkout_dates,x.room_id,a.fecha_salida) as room_due,
 exists(select 1 from public.hotel_folios f where f.property_id=p_property_id and f.reservation_id=a.id and f.room_id=x.room_id and (f.currency is distinct from a.moneda or f.currency is null)) as currency_mismatch
 from eligible a
 cross join lateral (select distinct u as room_id from unnest(case when cardinality(a.habitaciones_ids)>0 then a.habitaciones_ids else array[a.habitacion_id] end) u where u is not null) x
 where a.estado='alojado' and (not exists(select 1 from jsonb_array_elements(coalesce(a.habitaciones_detalle,'[]'::jsonb)) e where e->>'habitacion_id'=x.room_id::text) or exists(select 1 from jsonb_array_elements(coalesce(a.habitaciones_detalle,'[]'::jsonb)) e where e->>'habitacion_id'=x.room_id::text and lower(coalesce(e->>'segment_role','active_room')) not in ('previous_room','transient_room'))) and not(coalesce(a.room_checkout_dates,'{}'::jsonb) ? x.room_id::text)
 and private.hl_room_is_checked_in(a.habitaciones_detalle,x.room_id)
 and public.hl_reservation_room_effective_end_date(a.habitaciones_detalle,a.room_checkout_dates,x.room_id,a.fecha_salida)<=p_date
), issues as (
 select 'no_confirmed_net_payment'::text kind,a.id reservation_id,a.numero_reserva,a.fecha_entrada,a.fecha_salida,null::bigint payment_id,null::bigint room_id,null::numeric folio_balance,null::text currency
 from active a join payment_state s on s.id=a.id
 where a.precio_total>0 and s.positive_count=0 and s.unknown_count=0
 and not exists(select 1 from public.hotel_deposits d where d.property_id=p_property_id and d.reserva_id=a.id and d.status='held' and d.amount>0)
 union all
 select 'payment_status_needs_review',a.id,a.numero_reserva,a.fecha_entrada,a.fecha_salida,null::bigint,null::bigint,null::numeric,null::text
 from active a join payment_state s on s.id=a.id where s.unknown_count>0
 union all
 select 'no_linked_issued_internal_receipt',a.id,a.numero_reserva,a.fecha_entrada,a.fecha_salida,p.id,null::bigint,null::numeric,null::text
 from active a join public.pagos p on p.property_id=p_property_id and p.reserva_id=a.id
 where lower(trim(p.estado)) in ('confirmado','approved') and p.monto>coalesce(p.refunded_amount,0)
 and (p.created_at at time zone p_timezone)::date=p_date
 and not exists(select 1 from public.hotel_finance_documents d where d.property_id=p_property_id and d.reservation_id=a.id and d.payment_id=p.id and d.document_type='receipt' and d.status in ('issued','paid','partial'))
 union all
 select 'checkout_room_folio_balance',d.id,d.numero_reserva,d.fecha_entrada,d.room_due,null::bigint,d.room_id,d.balance,d.moneda
 from due_rooms d where d.balance>0.01 and not d.currency_mismatch
 union all
 select 'checkout_folio_currency_review',d.id,d.numero_reserva,d.fecha_entrada,d.room_due,null::bigint,d.room_id,null::numeric,null::text
 from due_rooms d where d.currency_mismatch
 union all
 select 'payment_status_checkout_discrepancy',a.id,a.numero_reserva,a.fecha_entrada,a.fecha_salida,p.id,null::bigint,null::numeric,null::text
 from active a join public.pagos p on p.property_id=p_property_id and p.reserva_id=a.id
 where p.monto>coalesce(p.refunded_amount,0)
 and lower(coalesce(p.estado,'')) not in ('void','anulado','anulada','cancelado','cancelada','cancelled','rejected','rechazado','rechazada')
 and coalesce(lower(trim(p.estado)),'') not in ('confirmado','approved')
), counts as (select kind,count(*) n from issues group by kind)
select jsonb_build_object('review_date',p_date,'source','current_state','counts',coalesce((select jsonb_object_agg(kind,n) from counts),'{}'::jsonb),'issues',coalesce((select jsonb_agg(to_jsonb(i) order by i.kind,i.reservation_id,i.payment_id,i.room_id) from (select * from issues order by kind,reservation_id,payment_id,room_id limit 250) i),'[]'::jsonb),'truncated',(select count(*)>250 from issues),'financial_day_closed',false,'advisory_only',true) into v_result;
 return v_result;
end $fn$;
revoke all on function public.hl_night_audit_preventive_preview(uuid,date) from public,anon,authenticated;
grant execute on function public.hl_night_audit_preventive_preview(uuid,date) to authenticated;
