-- Optional concurrent cash drawers. Existing hotels retain the single-turn behaviour.
create table public.hotel_cash_drawer_modes (
 property_id uuid primary key references public.properties(id),
 concurrent_enabled boolean not null default false,
 updated_at timestamptz not null default now(),
 updated_by uuid not null
);
alter table public.hotel_cash_drawer_modes enable row level security;
revoke all on public.hotel_cash_drawer_modes from public,anon,authenticated;
grant select on public.hotel_cash_drawer_modes to authenticated;
create policy hl_cash_drawer_modes_read on public.hotel_cash_drawer_modes for select to authenticated
 using(private.hl_operational_property_role(property_id,array['owner','manager','admin','reception','night_audit']) and private.property_has_module(property_id,'finance'));
create function private.hl_set_cash_drawer_mode(p_property_id uuid,p_enabled boolean)
returns boolean language plpgsql security definer set search_path to '' as $$
begin
 if auth.uid() is null or p_enabled is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','manager','admin']),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then raise exception using errcode='42501',message='No tenés permiso para configurar las cajas.';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_cash_drawer_mode:'||p_property_id::text,0));
 if p_enabled and exists(select 1 from public.hotel_cash_sessions where property_id=p_property_id and status='open' and drawer_id is null) then raise exception 'Cerrá el turno histórico antes de activar multicaja.';end if;
 if not p_enabled and (select count(*) from public.hotel_cash_sessions where property_id=p_property_id and status='open')>1 then raise exception 'Cerrá las cajas adicionales antes de desactivar multicaja.';end if;
 insert into public.hotel_cash_drawer_modes(property_id,concurrent_enabled,updated_by) values(p_property_id,p_enabled,auth.uid()) on conflict(property_id) do update set concurrent_enabled=excluded.concurrent_enabled,updated_by=excluded.updated_by,updated_at=now();
 return p_enabled;
end $$;
revoke all on function private.hl_set_cash_drawer_mode(uuid,boolean) from public,anon,authenticated;
grant execute on function private.hl_set_cash_drawer_mode(uuid,boolean) to authenticated;
create function public.hl_set_cash_drawer_mode(p_property_id uuid,p_enabled boolean) returns boolean language sql security invoker set search_path to '' as $$ select private.hl_set_cash_drawer_mode(p_property_id,p_enabled) $$;
revoke all on function public.hl_set_cash_drawer_mode(uuid,boolean) from public,anon,authenticated;
grant execute on function public.hl_set_cash_drawer_mode(uuid,boolean) to authenticated;
create function private.hl_cash_drawer_concurrency_guard() returns trigger language plpgsql security definer set search_path to '' as $$
declare enabled boolean;
begin
 if new.status is distinct from 'open' then return new;end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_cash_drawer_mode:'||new.property_id::text,0));
 select concurrent_enabled into enabled from public.hotel_cash_drawer_modes where property_id=new.property_id;
 if new.drawer_id is null then raise exception 'El turno nuevo requiere una caja identificada.';end if;
 if exists(select 1 from public.hotel_cash_sessions where property_id=new.property_id and status='open' and (drawer_id is null or not coalesce(enabled,false))) then raise exception 'Cerrá el turno anterior o habilitá multicaja.';end if;
 return new;
end $$;
revoke all on function private.hl_cash_drawer_concurrency_guard() from public,anon,authenticated;
create trigger zz_hl_cash_drawer_concurrency_guard before insert on public.hotel_cash_sessions for each row execute function private.hl_cash_drawer_concurrency_guard();
create unique index hl_cash_one_open_per_drawer on public.hotel_cash_sessions(property_id,drawer_id) where status='open' and drawer_id is not null;
create unique index hl_cash_one_legacy_open on public.hotel_cash_sessions(property_id) where status='open' and drawer_id is null;
drop index public.hl_cash_one_open_per_property;

-- Operational subledger balance: one folio belongs to exactly one book.
-- Current snapshot only; it does not reconstruct historical balances or change the general ledger.
create function private.hl_operational_book_balances(p_property_id uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_rows jsonb;v_issues bigint;v_missing bigint;
begin
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then raise exception using errcode='42501',message='No tenés permiso para consultar los libros.';end if;
 with charges as (select folio_id,currency,sum(total) amount from public.hotel_folio_items where property_id=p_property_id and status='active' group by 1,2),
 allocations as (select folio_id,currency,sum(amount) amount from public.hotel_folio_payment_allocations where property_id=p_property_id group by 1,2),
 balances as (
 select f.id,f.currency,case when ar.id is null then 'guest' else 'receivable' end book,coalesce(c.amount,0)-coalesce(a.amount,0) balance,
 f.currency in ('ARS','USD') and not exists(select 1 from charges x where x.folio_id=f.id and x.currency is distinct from f.currency) and not exists(select 1 from allocations x where x.folio_id=f.id and x.currency is distinct from f.currency) and (ar.id is null or ar.currency=f.currency) as consistent
 from public.hotel_folios f left join charges c on c.folio_id=f.id and c.currency=f.currency left join allocations a on a.folio_id=f.id and a.currency=f.currency left join public.hotel_receivable_assignments ar on ar.property_id=f.property_id and ar.folio_id=f.id where f.property_id=p_property_id
 ), entries as (
 select book,currency,balance amount from balances where consistent
 union all select 'internal',currency,case when kind in ('charge','reverse_payment') then amount else -amount end from public.hotel_internal_account_entries where property_id=p_property_id
 union all select 'deposit',currency,amount from public.hotel_deposits where property_id=p_property_id and status='held' and currency in ('ARS','USD')
 ), totals as (select b.book,c.currency,coalesce(sum(e.amount),0) balance from (values('guest'),('receivable'),('internal'),('deposit')) b(book) cross join (values('ARS'),('USD')) c(currency) left join entries e on e.book=b.book and e.currency=c.currency group by 1,2)
 select (select jsonb_agg(to_jsonb(t) order by currency,book) from totals t),(select count(*) from balances where not consistent) into v_rows,v_issues;
 select count(*) into v_missing from public.reservas r where r.property_id=p_property_id and r.estado in ('alojado','finalizada','confirmada') and not exists(select 1 from public.hotel_folios f where f.property_id=r.property_id and f.reservation_id=r.id);
 return jsonb_build_object('property_id',p_property_id,'as_of',now(),'rows',v_rows,'inconsistent_folios',v_issues,'reservations_without_folio',v_missing,'historical',false,'formal_gl_reclassification',false);
end $$;
revoke all on function private.hl_operational_book_balances(uuid) from public,anon,authenticated;
grant execute on function private.hl_operational_book_balances(uuid) to authenticated;
create function public.hl_operational_book_balances(p_property_id uuid) returns jsonb language sql stable security invoker set search_path to '' as $$select private.hl_operational_book_balances(p_property_id)$$;
revoke all on function public.hl_operational_book_balances(uuid) from public,anon,authenticated;
grant execute on function public.hl_operational_book_balances(uuid) to authenticated;
