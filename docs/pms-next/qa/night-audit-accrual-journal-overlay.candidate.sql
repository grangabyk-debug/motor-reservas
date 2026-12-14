-- Candidate, private only: prospective service accrual integrated into the protected journal.
-- Exact item/document links required. Unknown charges, credits, pre-cutover balances and
-- missing accounts fail closed. Never enable for properties with unreconciled opening balances.
create function private.hl_night_audit_accrual_lines(p_property_id uuid,p_date date)
returns jsonb language plpgsql stable set search_path='' as $fn$
declare
 v_first date; v_zone text; e record; d record; f record;
 v_unbilled text; v_deferred text; v_lodging text; v_other text; v_account text;
 v_issued date; v_before jsonb:='[]'; v_earned numeric; v_remaining numeric;
 v_sum_net numeric;v_sum_tax numeric;v_sum_gross numeric;v_count int;
 v_result jsonb:='[]';v_lines jsonb;v_full jsonb;
begin
 select first_date into v_first from private.hl_night_audit_journal_start where property_id=p_property_id;
 if not found or p_date<v_first then return '[]'::jsonb;end if;
 select coalesce(nullif(settings->'preferences'->>'timezone',''),'America/Argentina/Buenos_Aires') into v_zone from public.property_settings where property_id=p_property_id;
 v_zone:=coalesce(v_zone,'America/Argentina/Buenos_Aires');
 -- Existing balances are not reconstructed from a later snapshot.
 if exists(select 1 from public.hotel_folio_items i join public.reservas r on r.property_id=i.property_id and r.id=i.reservation_id where i.property_id=p_property_id and i.status='active' and i.source_type='lodging' and i.service_date<v_first and r.fecha_salida>v_first and r.estado in ('alojado','finalizada') and not coalesce(r.no_show,false)) then
  raise exception using errcode='22023',message='Hay estadías que atraviesan la fecha inicial sin saldo de apertura conciliado.';
 end if;
 -- Notes are supported only against a fully earned, linked lodging invoice, after all services.
 -- An early cancellation or partial allocation requires a separate verified reclassification.
 for d in select * from public.hotel_finance_documents x where x.property_id=p_property_id and x.status in ('issued','paid','partial') and x.document_type in ('credit_note','debit_note') and (coalesce(x.issued_at,x.created_at) at time zone v_zone)::date=p_date loop
  if d.total is null or d.total<=0 or d.subtotal is null or d.tax is null or d.tax<0 or d.subtotal<0 or round(d.subtotal,2)+round(d.tax,2)<>round(d.total,2) or cardinality(d.folio_item_ids)>0 then raise exception using errcode='22023',message='Nota sin importes conciliados o con cargos vinculados indebidamente.';end if;
  select i.* into f from public.hotel_finance_documents i where i.property_id=p_property_id and i.id=case when d.document_type='credit_note' then d.related_document_id else (select n.related_document_id from public.hotel_finance_documents n where n.property_id=p_property_id and n.id=d.related_document_id and n.document_type='credit_note' and n.status in ('issued','paid','partial') and n.currency=d.currency and (coalesce(n.issued_at,n.created_at) at time zone v_zone)::date<=p_date) end and i.document_type='invoice' and i.status in ('issued','paid','partial') and i.currency=d.currency and i.reservation_id is not distinct from d.reservation_id and i.folio_id is not distinct from d.folio_id;
  if not found or cardinality(f.folio_item_ids)=0 or (coalesce(f.issued_at,f.created_at) at time zone v_zone)::date not between v_first and p_date then raise exception using errcode='22023',message='Nota sin factura original conciliable desde el inicio contable.';end if;
  if exists(select 1 from unnest(f.folio_item_ids) item_id where not exists(select 1 from public.hotel_folio_items i where i.property_id=p_property_id and i.id=item_id and i.invoice_document_id=f.id and i.status='active' and i.source_type='lodging' and i.currency=f.currency)) then raise exception using errcode='22023',message='La nota requiere asignación explícita a servicios no conciliados.';end if;
  select coalesce(sum(s.net),0),coalesce(sum(s.tax),0),coalesce(sum(s.gross),0) into v_sum_net,v_sum_tax,v_sum_gross from private.hl_night_audit_folio_service_events(p_property_id,v_first,p_date)s where s.item_id=any(f.folio_item_ids);
  if v_sum_net<>round(f.total-f.tax,2) or v_sum_tax<>round(f.tax,2) or v_sum_gross<>round(f.total,2) then raise exception using errcode='22023',message='La factura original todavía no está completamente devengada.';end if;
  if not exists(select 1 from private.hl_night_audit_canonical_source l where l.property_id=p_property_id and l.entry_key='doc:'||d.id::text and l.currency=d.currency) then raise exception using errcode='22023',message='Nota sin asiento contable.';end if;
 end loop;
 select max(code) filter(where system_key='unbilled_receivable' and kind='asset'),max(code) filter(where system_key='deferred_revenue' and kind='liability'),max(code) filter(where system_key='lodging_revenue' and kind='revenue'),max(code) filter(where system_key='other_revenue' and kind='revenue')
 into v_unbilled,v_deferred,v_lodging,v_other from public.hotel_chart_accounts where property_id=p_property_id and active;
 -- Realized services on this date, never future nights.
 for e in select * from private.hl_night_audit_folio_service_events(p_property_id,p_date,p_date) loop
  v_account:=case when e.source_type='lodging' then v_lodging else v_other end;
  v_issued:=null;
  if e.invoice_id is not null then
   select (coalesce(x.issued_at,x.created_at) at time zone v_zone)::date into v_issued
   from public.hotel_finance_documents x where x.property_id=p_property_id and x.id=e.invoice_id and x.status in ('issued','paid','partial') and x.document_type='invoice' and x.currency=e.currency and e.item_id=any(x.folio_item_ids);
   if not found or v_issued<v_first then raise exception using errcode='22023',message='Cargo con factura no conciliada o anterior a la fecha inicial.';end if;
  end if;
  v_lines:=private.hl_night_audit_service_entry('service:'||e.item_id::text||':'||p_date::text,e.item_id,e.currency,e.net,case when v_issued<=p_date then v_deferred else v_unbilled end,v_account);
  select coalesce(jsonb_agg(l||jsonb_build_object('reservation_id',e.reservation_id,'reference',e.item_id::text,'description','Servicio prestado')), '[]'::jsonb) into v_full from jsonb_array_elements(v_lines) l;
  v_result:=v_result||v_full;
 end loop;
 -- On invoice issuance, move the original document's revenue into earned/unearned balances.
 for d in select * from public.hotel_finance_documents x where x.property_id=p_property_id and x.status in ('issued','paid','partial') and x.document_type='invoice' and (coalesce(x.issued_at,x.created_at) at time zone v_zone)::date=p_date loop
  if cardinality(d.folio_item_ids)=0 or cardinality(d.folio_item_ids)<>(select count(distinct x) from unnest(d.folio_item_ids)x) or d.currency is null or d.total is null or d.tax is null then raise exception using errcode='22023',message='Factura sin vínculo de cargos único y completo.';end if;
  select count(*),coalesce(sum(round(i.subtotal,2)),0),coalesce(sum(round(i.tax,2)),0),coalesce(sum(round(i.total,2)),0)
  into v_count,v_sum_net,v_sum_tax,v_sum_gross from public.hotel_folio_items i where i.property_id=p_property_id and i.id=any(d.folio_item_ids) and i.invoice_document_id=d.id and i.status='active' and i.currency=d.currency and i.service_date>=v_first and (d.reservation_id is null or i.reservation_id=d.reservation_id) and (d.folio_id is null or i.folio_id=d.folio_id);
  if v_count<>cardinality(d.folio_item_ids) or v_sum_gross<>round(d.total,2) or v_sum_tax<>round(d.tax,2) or v_sum_net<>round(d.total-d.tax,2) then raise exception using errcode='22023',message='Importes y vínculos de factura no concilian con sus cargos.';end if;
  if p_date>v_first and v_before='[]'::jsonb then select coalesce(jsonb_agg(to_jsonb(s)),'[]') into v_before from private.hl_night_audit_folio_service_events(p_property_id,v_first,p_date-1)s;end if;
  for f in select * from public.hotel_folio_items i where i.property_id=p_property_id and i.id=any(d.folio_item_ids) loop
   if f.source_type not in ('lodging','extra','fee','minibar','parking','pet','restaurant','service') or f.subtotal<0 or abs(f.total-f.subtotal-f.tax)>0.005 then raise exception using errcode='22023',message='Factura con cargo no clasificado.';end if;
   select coalesce(sum(s.net),0) into v_earned from jsonb_to_recordset(v_before)s(item_id uuid,net numeric) where s.item_id=f.id;
   v_remaining:=round(f.subtotal,2)-v_earned;
   if v_remaining<0 then raise exception using errcode='22023',message='Devengamiento supera el neto facturado.';end if;
   v_lines:=private.hl_night_audit_invoice_accrual_offset(d.id,f.id,f.currency,v_earned,v_unbilled,v_lodging);
   if v_remaining>0 then
    if nullif(v_deferred,'') is null or nullif(v_lodging,'') is null or v_deferred=v_lodging then raise exception using errcode='22023',message='Faltan cuentas de ingresos diferidos.';end if;
    v_lines:=v_lines||jsonb_build_array(
     jsonb_build_object('entry_key','invoice-deferral:'||d.id::text||':'||f.id::text,'source_type','invoice_deferral','source_id',f.id::text,'account_code',v_lodging,'currency',f.currency,'debit',v_remaining,'credit',0),
     jsonb_build_object('entry_key','invoice-deferral:'||d.id::text||':'||f.id::text,'source_type','invoice_deferral','source_id',f.id::text,'account_code',v_deferred,'currency',f.currency,'debit',0,'credit',v_remaining));
   end if;
   select coalesce(jsonb_agg(l||jsonb_build_object('reservation_id',f.reservation_id,'reference',d.id::text,'description','Compensación de factura y servicio')), '[]') into v_full from jsonb_array_elements(v_lines) l;
   v_result:=v_result||v_full;
  end loop;
 end loop;
 -- Attach the real property account name and fail if an account code is absent or duplicated.
 if exists(select 1 from jsonb_array_elements(v_result) l where (select count(*) from public.hotel_chart_accounts a where a.property_id=p_property_id and a.active and a.code=l->>'account_code')<>1) then raise exception using errcode='22023',message='Cuenta contable de devengamiento no inequívoca.';end if;
 select coalesce(jsonb_agg(l||jsonb_build_object('account_name',a.name) order by l->>'entry_key',a.code),'[]') into v_result from jsonb_array_elements(v_result) l join public.hotel_chart_accounts a on a.property_id=p_property_id and a.active and a.code=l->>'account_code';
 perform private.hl_night_audit_ledger_delta(v_result,v_result);
 return v_result;
end $fn$;
revoke all on function private.hl_night_audit_accrual_lines(uuid,date) from public,anon,authenticated,service_role;

create or replace function private.hl_night_audit_source_lines(p_property_id uuid,p_date date)
returns jsonb language sql stable set search_path='' as $fn$
 select coalesce(jsonb_agg(jsonb_build_object(
 'entry_key',l.entry_key,'source_type',l.source_type,'source_id',l.source_id,
 'account_code',l.account_code,'account_name',l.account_name,'currency',l.currency,
 'debit',l.debit,'credit',l.credit,'reservation_id',l.reservation_id,
 'reference',l.reference,'description',l.description)
 order by l.entry_key,l.source_type,l.source_id,l.account_code,l.currency,l.debit,l.credit),'[]'::jsonb)
 ||private.hl_night_audit_accrual_lines(p_property_id,p_date)
 from private.hl_night_audit_canonical_source l where l.property_id=p_property_id and l.entry_date=p_date
$fn$;
revoke all on function private.hl_night_audit_source_lines(uuid,date) from public,anon,authenticated,service_role;
