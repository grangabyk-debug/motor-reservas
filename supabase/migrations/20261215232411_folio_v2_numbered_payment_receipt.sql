create table private.hl_payment_receipts_v2 (
 id uuid primary key default gen_random_uuid(),
 property_id uuid not null references public.properties(id),
 reservation_id bigint not null,
 payment_id bigint not null,
 sequence_number bigint not null check(sequence_number>0),
 snapshot jsonb not null,
 issued_at timestamptz not null default now(),
 issued_by uuid not null,
 unique(property_id,sequence_number),
 unique(property_id,payment_id)
);
alter table private.hl_payment_receipts_v2 enable row level security;
revoke all on private.hl_payment_receipts_v2 from public,anon,authenticated;
create or replace function private.hl_payment_receipt_v2(p_payment_id bigint,p_issue boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.pagos%rowtype; r public.reservas%rowtype; rec private.hl_payment_receipts_v2%rowtype; v_property uuid; v_reservation bigint; v_seq bigint; v_snapshot jsonb; v_alloc jsonb;
begin
 select property_id,reserva_id into v_property,v_reservation from public.pagos where id=p_payment_id;
 if auth.uid() is null or v_property is null or not private.hl_operational_property_role(v_property,array['owner','manager','reception','admin','night_audit']) then raise exception 'No autorizado';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_night_audit_ledger:'||v_property::text,0));
 select * into r from public.reservas where id=v_reservation and property_id=v_property for update;
 select * into p from public.pagos where id=p_payment_id and property_id=v_property and reserva_id=v_reservation for update;
 if p.id is null or r.id is null then raise exception 'Pago inexistente';end if;
 select * into rec from private.hl_payment_receipts_v2 where property_id=v_property and payment_id=p.id and reservation_id=r.id;
 if rec.id is null then
  if not p_issue then return null;end if;
  if lower(coalesce(p.estado,'')) not in ('confirmado','aprobado') or p.source is null or p.source='accounts_receivable' or lower(trim(coalesce(p.metodo,'')))='cuenta corriente' or coalesce(p.refunded_amount,0)<>0 or p.monto<=0 or p.payment_amount<=0 or (select coalesce(sum(amount),0) from public.hotel_folio_payment_allocations where property_id=v_property and reservation_id=r.id and payment_id=p.id and currency=p.moneda)<>p.monto then raise exception 'Sólo se emiten constancias de pagos efectivos confirmados y asignados, sin devoluciones';end if;
  select coalesce(jsonb_agg(jsonb_build_object('folio_id',a.folio_id,'label',f.label,'amount',a.amount,'currency',a.currency) order by a.folio_id),'[]') into v_alloc from public.hotel_folio_payment_allocations a join public.hotel_folios f on f.id=a.folio_id and f.property_id=a.property_id and f.reservation_id=a.reservation_id where a.payment_id=p.id and a.property_id=v_property and a.reservation_id=r.id;
  select coalesce(max(sequence_number),0)+1 into v_seq from private.hl_payment_receipts_v2 where property_id=v_property;
  v_snapshot:=jsonb_build_object('property_name',(select name from public.properties where id=v_property),'reservation_number',coalesce(r.numero_reserva,r.id::text),'guest',r.nombre_huesped,'payment_id',p.id,'registered_at',p.created_at,'method',p.metodo,'reference',p.referencia,'amount',p.monto,'currency',p.moneda,'received_amount',p.payment_amount,'received_currency',p.payment_currency,'fx_rate',p.fx_rate,'allocations',v_alloc);
  insert into private.hl_payment_receipts_v2(property_id,reservation_id,payment_id,sequence_number,snapshot,issued_by) values(v_property,r.id,p.id,v_seq,v_snapshot,auth.uid()) returning * into rec;
  insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id) values(v_property,r.id,'payment_receipt','Constancia interna emitida','R-'||lpad(v_seq::text,greatest(6,length(v_seq::text)),'0'),jsonb_build_object('payment_id',p.id,'receipt_id',rec.id,'number',v_seq),auth.uid());
 end if;
 if p_issue then insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id) values(v_property,r.id,'payment_receipt_copy','Copia de constancia solicitada','R-'||lpad(rec.sequence_number::text,greatest(6,length(rec.sequence_number::text)),'0'),jsonb_build_object('payment_id',p.id,'receipt_id',rec.id),auth.uid());end if;
 return jsonb_build_object('id',rec.id,'number','R-'||lpad(rec.sequence_number::text,greatest(6,length(rec.sequence_number::text)),'0'),'issued_at',rec.issued_at,'snapshot',rec.snapshot,'current_status',p.estado,'current_refunded',p.refunded_amount);
end $$;
revoke all on function private.hl_payment_receipt_v2(bigint,boolean) from public,anon,authenticated;
grant execute on function private.hl_payment_receipt_v2(bigint,boolean) to authenticated;
create or replace function public.hl_payment_receipt_v2(p_payment_id bigint,p_issue boolean default false) returns jsonb language sql security invoker set search_path='' as $$select private.hl_payment_receipt_v2(p_payment_id,p_issue)$$;
revoke all on function public.hl_payment_receipt_v2(bigint,boolean) from public,anon,authenticated;
grant execute on function public.hl_payment_receipt_v2(bigint,boolean) to authenticated;