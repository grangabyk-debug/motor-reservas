create or replace function private.hl_reverse_manual_payment_v2(p_payment_id bigint,p_expected_refunded numeric,p_amount numeric,p_action text,p_reason text)
returns bigint language plpgsql security definer set search_path='' as $$
declare p public.pagos%rowtype; v_property uuid; v_reservation bigint; v_session uuid; v_new numeric; v_remaining numeric; v_cash boolean;
begin
 select property_id,reserva_id into v_property,v_reservation from public.pagos where id=p_payment_id;
 if auth.uid() is null or v_property is null or not private.hl_operational_property_role(v_property,array['owner','manager','admin']) then raise exception 'Se requiere autorización de administración';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_night_audit_ledger:'||v_property::text,0));
 perform 1 from public.reservas where id=v_reservation and property_id=v_property and estado in ('confirmada','alojado','pendiente') and not coalesce(no_show,false) for update;
 if not found then raise exception 'Estado de reserva protegido';end if;
 select * into p from public.pagos where id=p_payment_id and property_id=v_property and reserva_id=v_reservation for update;
 if not found or p.source is distinct from 'manual' or p.provider is not null or lower(coalesce(p.estado,'')) not in('confirmado','aprobado') or p.moneda is distinct from p.payment_currency or p.payment_amount is distinct from p.monto or p.fx_rate<>1 or lower(trim(p.metodo)) not in('efectivo','cash','transferencia','transferencia bancaria','cheque','tarjeta de débito','tarjeta de crédito','debito','credito') then raise exception 'Pago no elegible para reversión manual';end if;
 if p_expected_refunded is distinct from coalesce(p.refunded_amount,0) or p_action not in ('refund','void') or p_amount is null or p_amount<=0 or round(p_amount,2)<>p_amount or char_length(trim(coalesce(p_reason,''))) not between 8 and 500 then raise exception 'Importe, motivo o versión inválidos';end if;
 v_remaining:=p.monto-coalesce(p.refunded_amount,0);v_new:=coalesce(p.refunded_amount,0)+p_amount;
 if p_amount>v_remaining or (p_action='void' and (p_amount<>p.monto or coalesce(p.refunded_amount,0)<>0)) then raise exception 'Importe supera el disponible o anulación incompatible';end if;
 if exists(select 1 from public.hotel_finance_documents where property_id=v_property and reservation_id=v_reservation and status<>'void') then raise exception 'Hay documentación financiera protegida';end if;
 if jsonb_typeof(p.charge_allocations) is distinct from 'array' or coalesce(jsonb_array_length(p.charge_allocations),0)=0 or (p_amount<v_remaining and jsonb_array_length(p.charge_allocations)<>1) or (select coalesce(sum(amount),0) from public.hotel_folio_item_payment_allocations where payment_id=p.id)<>v_remaining or (select coalesce(sum(amount),0) from public.hotel_folio_payment_allocations where payment_id=p.id)<>v_remaining then raise exception 'El pago requiere conciliación; la devolución parcial sólo admite un concepto';end if;
 if exists(select 1 from public.hotel_folio_item_payment_allocations a left join public.hotel_folio_items i on i.id=a.folio_item_id left join public.hotel_folios f on f.id=a.folio_id where a.payment_id=p.id and (i.id is null or i.status<>'active' or i.invoice_document_id is not null or i.folio_id<>a.folio_id or f.status<>'open' or i.currency<>p.moneda or a.currency<>p.moneda)) then raise exception 'Cargos protegidos o incompatibles';end if;
 v_cash:=lower(trim(p.metodo)) in('efectivo','cash');
 if v_cash then
  select s.id into v_session from public.hotel_cash_movements m join public.hotel_cash_sessions s on s.id=m.session_id and s.property_id=m.property_id where m.property_id=v_property and m.reservation_id=v_reservation and m.reference='pago:'||p.id::text and m.movement_type='income' and m.currency=p.moneda and m.amount=p.monto and s.status='open' for update of s;
  if v_session is null then raise exception 'La caja original debe estar abierta para esta reversión';end if;
 end if;
 update public.pagos set refunded_amount=case when p_action='refund' then v_new else p.refunded_amount end,estado=case when p_action='void' then 'anulado' else p.estado end where id=p.id and property_id=v_property;
 if (select coalesce(sum(amount),0) from public.hotel_folio_payment_allocations where payment_id=p.id)<>v_remaining-p_amount or (select coalesce(sum(amount),0) from public.hotel_folio_item_payment_allocations where payment_id=p.id)<>v_remaining-p_amount then raise exception 'La reversión no concilia';end if;
 if v_cash then insert into public.hotel_cash_movements(property_id,session_id,reservation_id,movement_type,method,amount,currency,concept,reference,created_by) values(v_property,v_session,v_reservation,'refund','Efectivo',p_amount,p.moneda,case when p_action='void' then 'Reversión de registro de efectivo' else 'Devolución de efectivo registrada' end,'pago-reversion:'||p.id::text||':'||v_new::text,auth.uid());end if;
 insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id) values(v_property,v_reservation,'payment_reversal',case when p_action='void' then 'Registro de pago anulado' else 'Devolución manual registrada' end,trim(p_reason),jsonb_build_object('payment_id',p.id,'amount',p_amount,'currency',p.moneda,'action',p_action,'previous_refunded',p_expected_refunded,'cash_session_id',v_session),auth.uid());
 return p.id;
end $$;
revoke all on function private.hl_reverse_manual_payment_v2(bigint,numeric,numeric,text,text) from public,anon,authenticated;
grant execute on function private.hl_reverse_manual_payment_v2(bigint,numeric,numeric,text,text) to authenticated;
create or replace function public.hl_reverse_manual_payment_v2(p_payment_id bigint,p_expected_refunded numeric,p_amount numeric,p_action text,p_reason text) returns bigint language sql security invoker set search_path='' as $$select private.hl_reverse_manual_payment_v2(p_payment_id,p_expected_refunded,p_amount,p_action,p_reason)$$;
revoke all on function public.hl_reverse_manual_payment_v2(bigint,numeric,numeric,text,text) from public,anon,authenticated;
grant execute on function public.hl_reverse_manual_payment_v2(bigint,numeric,numeric,text,text) to authenticated;