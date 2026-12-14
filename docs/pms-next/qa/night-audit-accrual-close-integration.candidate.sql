create or replace function private.hl_night_audit_journal_blockers(p_property_id uuid,p_date date) returns jsonb
language plpgsql stable set search_path='' as $fn$
declare v_start date; v_result jsonb; v_error int:=0;
begin
 select first_date into v_start from private.hl_night_audit_journal_start where property_id=p_property_id;
 begin perform private.hl_night_audit_accrual_lines(p_property_id,p_date);exception when invalid_parameter_value then v_error:=1;end;
 select jsonb_build_object(
 'accrual_unverified',v_error,
 'active_folio_items_without_daily_posting',(
  select count(*) from public.hotel_folio_items f left join public.reservas r on r.property_id=f.property_id and r.id=f.reservation_id where f.property_id=p_property_id and f.status='active'
  and (f.service_date is null or (f.service_date between v_start and p_date and (r.id is null or r.estado not in ('alojado','finalizada') or coalesce(r.no_show,false))))
 ),
 'deposit_refund_or_release_requires_evidence',(
  select count(*) from public.hotel_deposits d where d.property_id=p_property_id and d.status in ('refunded','released','forfeited','cancelled')
 ),
 'deposit_missing_receipt',(
  select count(*) from public.hotel_deposits d where d.property_id=p_property_id and d.status in ('held','applied')
  and (d.held_at is null or not exists(select 1 from private.hl_night_audit_canonical_source l where l.property_id=d.property_id and l.entry_key='deposit-hold:'||d.id::text))
 ),
 'confirmed_payment_missing_journal',(
  select count(*) from public.pagos p where p.property_id=p_property_id and lower(trim(coalesce(p.estado,''))) in ('confirmado','approved') and p.monto>coalesce(p.refunded_amount,0)
  and (p.created_at at time zone coalesce((select nullif(ps.settings->'preferences'->>'timezone','') from public.property_settings ps where ps.property_id=p_property_id),'America/Argentina/Buenos_Aires'))::date<=p_date
  and not exists(select 1 from private.hl_night_audit_canonical_source l where l.property_id=p.property_id and l.entry_key='pay:'||p.id::text)
 )) into v_result;
 return v_result;
end $fn$;

revoke all on function private.hl_night_audit_journal_blockers(uuid,date) from public,anon,authenticated,service_role;