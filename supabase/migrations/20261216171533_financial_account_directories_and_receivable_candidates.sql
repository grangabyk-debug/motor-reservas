-- 06F: financial account directories. No transfers, receipts or journal mutations in this migration.
create table public.hotel_financial_accounts (
 id uuid primary key default extensions.gen_random_uuid(),
 property_id uuid not null references public.properties(id) on delete restrict,
 kind text not null check(kind in ('internal','receivable')),
 name text not null check(name=trim(name) and char_length(name) between 1 and 120),
 description text not null default '' check(char_length(description)<=1000),
 active boolean not null default true,
 created_by uuid not null default auth.uid(),
 created_at timestamptz not null default now(),
 unique(id,property_id)
);
create unique index hl_financial_account_name_uq on public.hotel_financial_accounts(property_id,kind,lower(name));
alter table public.hotel_financial_accounts enable row level security;
revoke all on public.hotel_financial_accounts from public,anon,authenticated;
grant select on public.hotel_financial_accounts to authenticated;
grant insert(property_id,kind,name,description) on public.hotel_financial_accounts to authenticated;
grant update(name,description,active) on public.hotel_financial_accounts to authenticated;
grant select,insert,update on public.hotel_financial_accounts to service_role;
create policy financial_accounts_read on public.hotel_financial_accounts for select to authenticated using(private.hl_operational_property_role(property_id,array['owner','admin','manager','night_audit']) and private.property_has_module(property_id,'finance'));
create policy financial_accounts_create on public.hotel_financial_accounts for insert to authenticated with check(auth.uid()=created_by and private.hl_operational_property_role(property_id,array['owner','admin','manager']) and private.property_has_module(property_id,'finance'));
create policy financial_accounts_update on public.hotel_financial_accounts for update to authenticated using(private.hl_operational_property_role(property_id,array['owner','admin','manager']) and private.property_has_module(property_id,'finance')) with check(private.hl_operational_property_role(property_id,array['owner','admin','manager']) and private.property_has_module(property_id,'finance'));
create function public.hl_financial_accounts_can_manage(p_property_id uuid)
returns boolean language sql stable security invoker set search_path to '' as $$
 select auth.uid() is not null and coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager']),false) and coalesce(private.property_has_module(p_property_id,'finance'),false)
$$;
revoke all on function public.hl_financial_accounts_can_manage(uuid) from public,anon,authenticated;
grant execute on function public.hl_financial_accounts_can_manage(uuid) to authenticated;

-- Identify candidate balances only. Do not create AR entries, move folio balances or mark payments.
create function private.hl_receivable_candidates(p_property_id uuid,p_offset integer,p_limit integer)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_rows jsonb;
begin
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then
 raise exception using errcode='42501',message='No tenés acceso a cuentas por cobrar.';end if;
 if p_offset is null or p_offset<0 or p_limit is null or p_limit not between 1 and 100 then raise exception using errcode='22023',message='Paginación inválida.';end if;
 with candidates as (
 select f.id as folio_id,r.id as reservation_id,r.numero_reserva,r.nombre_huesped,r.fecha_salida,f.label,f.payer_name,f.currency,
 coalesce(ch.amount,0) charges,coalesce(pa.amount,0) allocated,
 round(coalesce(ch.amount,0)-coalesce(pa.amount,0),2) balance,
 not exists(select 1 from public.hotel_folio_items i where i.property_id=p_property_id and i.folio_id=f.id and i.status='active' and i.currency is distinct from f.currency)
 and not exists(select 1 from public.hotel_folio_payment_allocations a where a.property_id=p_property_id and a.folio_id=f.id and a.currency is distinct from f.currency) currency_consistent
 from public.hotel_folios f join public.reservas r on r.id=f.reservation_id and r.property_id=f.property_id
 left join lateral (select sum(i.total) amount from public.hotel_folio_items i where i.property_id=f.property_id and i.folio_id=f.id and i.status='active' and i.currency=f.currency) ch on true
 left join lateral (select sum(a.amount) amount from public.hotel_folio_payment_allocations a where a.property_id=f.property_id and a.folio_id=f.id and a.currency=f.currency) pa on true
 where f.property_id=p_property_id and r.estado='finalizada' and f.currency in ('ARS','USD')
 )
 select coalesce(jsonb_agg(to_jsonb(t) order by t.fecha_salida desc nulls last,t.reservation_id,t.folio_id),'[]') into v_rows from
 (select * from candidates where balance>0 or not currency_consistent order by fecha_salida desc nulls last,reservation_id,folio_id offset p_offset limit p_limit+1) t;
 return jsonb_build_object('property_id',p_property_id,'rows',v_rows,'offset',p_offset,'limit',p_limit,'source','current_folio_allocations','formal_receivables',false);
end $$;
revoke all on function private.hl_receivable_candidates(uuid,integer,integer) from public,anon,authenticated;
grant execute on function private.hl_receivable_candidates(uuid,integer,integer) to authenticated;
create function public.hl_receivable_candidates(p_property_id uuid,p_offset integer default 0,p_limit integer default 50)
returns jsonb language sql stable security invoker set search_path to '' as $$
 select private.hl_receivable_candidates(p_property_id,p_offset,p_limit)
$$;
revoke all on function public.hl_receivable_candidates(uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.hl_receivable_candidates(uuid,integer,integer) to authenticated;
