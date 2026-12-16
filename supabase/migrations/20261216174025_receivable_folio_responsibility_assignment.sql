-- Operational AR responsibility assignment, not a payment or general ledger transfer.
create table public.hotel_receivable_assignments (
 id uuid primary key default extensions.gen_random_uuid(),
 property_id uuid not null references public.properties(id),
 folio_id uuid not null references public.hotel_folios(id),
 account_id uuid not null,
 currency text not null check(currency in ('ARS','USD')),
 assigned_balance numeric(16,2) not null check(assigned_balance>0),
 note text not null check(char_length(note) between 1 and 250),
 assigned_at timestamptz not null default now(),
 assigned_by uuid not null,
 unique(property_id,folio_id),
 foreign key(account_id,property_id) references public.hotel_financial_accounts(id,property_id)
);
alter table public.hotel_receivable_assignments enable row level security;
revoke all on public.hotel_receivable_assignments from public,anon,authenticated;
grant select on public.hotel_receivable_assignments to authenticated;
create policy hl_receivable_assignment_read on public.hotel_receivable_assignments for select to authenticated using(private.hl_operational_property_role(property_id,array['owner','admin','manager','night_audit']) and private.property_has_module(property_id,'finance'));
create function private.hl_assign_receivable_folio(p_property_id uuid,p_folio_id uuid,p_account_id uuid,p_expected_balance numeric,p_note text)
returns uuid language plpgsql security definer set search_path to '' as $$
declare f public.hotel_folios%rowtype; a public.hotel_financial_accounts%rowtype; e public.hotel_receivable_assignments%rowtype; v_balance numeric; v_state text;
begin
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager']),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then raise exception using errcode='42501',message='No tenés permiso para asignar deudas.';end if;
 if p_note is null or char_length(trim(p_note)) not between 1 and 250 or p_expected_balance is null or p_expected_balance<=0 then raise exception 'Completá el motivo y el saldo.';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_night_audit_ledger:'||p_property_id::text,0));
 select * into a from public.hotel_financial_accounts where property_id=p_property_id and id=p_account_id and kind='receivable' and active for share;
 if not found then raise exception 'Seleccioná una cuenta por cobrar activa.';end if;
 select * into f from public.hotel_folios where property_id=p_property_id and id=p_folio_id for update;
 if not found or f.currency not in ('ARS','USD') then raise exception 'Folio no disponible.';end if;
 select * into e from public.hotel_receivable_assignments where property_id=p_property_id and folio_id=p_folio_id;
 if found then
 if e.account_id=p_account_id and e.assigned_balance=p_expected_balance and e.note=trim(p_note) then return e.id;end if;
 raise exception 'Este folio ya tiene un responsable asignado.';end if;
 select estado into v_state from public.reservas where property_id=p_property_id and id=f.reservation_id for update;
 if v_state is distinct from 'finalizada' then raise exception 'La reserva debe estar finalizada.';end if;
 if exists(select 1 from public.hotel_folio_items where property_id=p_property_id and folio_id=f.id and status='active' and currency is distinct from f.currency) or exists(select 1 from public.hotel_folio_payment_allocations where property_id=p_property_id and folio_id=f.id and currency is distinct from f.currency) then raise exception 'Revisá las monedas del folio.';end if;
 select round(coalesce((select sum(total) from public.hotel_folio_items where property_id=p_property_id and folio_id=f.id and status='active' and currency=f.currency),0)-coalesce((select sum(amount) from public.hotel_folio_payment_allocations where property_id=p_property_id and folio_id=f.id and currency=f.currency),0),2) into v_balance;
 if v_balance<=0 or v_balance is distinct from p_expected_balance then raise exception 'El saldo cambió. Actualizá el folio antes de asignarlo.';end if;
 insert into public.hotel_receivable_assignments(property_id,folio_id,account_id,currency,assigned_balance,note,assigned_by) values(p_property_id,f.id,a.id,f.currency,v_balance,trim(p_note),auth.uid()) returning * into e;
 return e.id;
end $$;
revoke all on function private.hl_assign_receivable_folio(uuid,uuid,uuid,numeric,text) from public,anon,authenticated;
grant execute on function private.hl_assign_receivable_folio(uuid,uuid,uuid,numeric,text) to authenticated;
create function public.hl_assign_receivable_folio(p_property_id uuid,p_folio_id uuid,p_account_id uuid,p_expected_balance numeric,p_note text)
returns uuid language sql security invoker set search_path to '' as $$select private.hl_assign_receivable_folio(p_property_id,p_folio_id,p_account_id,p_expected_balance,p_note)$$;
revoke all on function public.hl_assign_receivable_folio(uuid,uuid,uuid,numeric,text) from public,anon,authenticated;
grant execute on function public.hl_assign_receivable_folio(uuid,uuid,uuid,numeric,text) to authenticated;
CREATE OR REPLACE FUNCTION private.hl_receivable_candidates(p_property_id uuid, p_offset integer, p_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_rows jsonb;
begin
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then
 raise exception using errcode='42501',message='No tenés acceso a cuentas por cobrar.';end if;
 if p_offset is null or p_offset<0 or p_limit is null or p_limit not between 1 and 100 then raise exception using errcode='22023',message='Paginación inválida.';end if;
 with candidates as (
 select f.id as folio_id,r.id as reservation_id,r.numero_reserva,r.nombre_huesped,r.fecha_salida,f.label,f.payer_name,f.currency,
 ar.account_id, ar.assigned_at, ar.assigned_balance, ar.note as assignment_note, ar.currency as assigned_currency, fa.name as account_name,
 coalesce(ch.amount,0) charges,coalesce(pa.amount,0) allocated,
 round(coalesce(ch.amount,0)-coalesce(pa.amount,0),2) balance,
 not exists(select 1 from public.hotel_folio_items i where i.property_id=p_property_id and i.folio_id=f.id and i.status='active' and i.currency is distinct from f.currency)
 and not exists(select 1 from public.hotel_folio_payment_allocations a where a.property_id=p_property_id and a.folio_id=f.id and a.currency is distinct from f.currency) currency_consistent
 from public.hotel_folios f join public.reservas r on r.id=f.reservation_id and r.property_id=f.property_id
 left join lateral (select sum(i.total) amount from public.hotel_folio_items i where i.property_id=f.property_id and i.folio_id=f.id and i.status='active' and i.currency=f.currency) ch on true
 left join lateral (select sum(a.amount) amount from public.hotel_folio_payment_allocations a where a.property_id=f.property_id and a.folio_id=f.id and a.currency=f.currency) pa on true
 left join public.hotel_receivable_assignments ar on ar.property_id=f.property_id and ar.folio_id=f.id
 left join public.hotel_financial_accounts fa on fa.property_id=ar.property_id and fa.id=ar.account_id
 where f.property_id=p_property_id and (r.estado='finalizada' or ar.id is not null) and f.currency in ('ARS','USD')
 )
 select coalesce(jsonb_agg(to_jsonb(t) order by t.fecha_salida desc nulls last,t.reservation_id,t.folio_id),'[]') into v_rows from
 (select * from candidates where balance>0 or not currency_consistent or account_id is not null order by fecha_salida desc nulls last,reservation_id,folio_id offset p_offset limit p_limit+1) t;
 return jsonb_build_object('property_id',p_property_id,'rows',v_rows,'offset',p_offset,'limit',p_limit,'source','current_folio_allocations','formal_receivables',false,'assignment_model','linked_folio');
end $function$
;