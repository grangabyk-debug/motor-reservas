-- Internal account journal: immutable charges, receipts and explicit reversals.
create table public.hotel_internal_account_entries (
 id uuid primary key default extensions.gen_random_uuid(),
 property_id uuid not null,
 account_id uuid not null,
 operation_key uuid not null,
 kind text not null check(kind in ('charge','payment','reverse_charge','reverse_payment')),
 currency text not null check(currency in ('ARS','USD')),
 amount numeric(16,2) not null check(amount>0),
 tax numeric(16,2) not null default 0 check(tax>=0 and tax<=amount),
 asset_key text check(asset_key in ('cash','bank','wallets')),
 cash_session_id uuid,
 reversal_of uuid,
 concept text not null check(char_length(concept) between 1 and 250),
 posting_date date not null,
 created_at timestamptz not null default now(),
 created_by uuid not null,
 lines jsonb not null check(jsonb_typeof(lines)='array'),
 unique(property_id,operation_key),unique(id,property_id,account_id),
 foreign key(account_id,property_id) references public.hotel_financial_accounts(id,property_id),
 foreign key(cash_session_id,property_id) references public.hotel_cash_sessions(id,property_id),
 foreign key(reversal_of,property_id,account_id) references public.hotel_internal_account_entries(id,property_id,account_id)
);
create unique index hl_internal_entry_reversal_uq on public.hotel_internal_account_entries(reversal_of) where reversal_of is not null;
create index hl_internal_entry_account_idx on public.hotel_internal_account_entries(property_id,account_id,created_at desc);
create index hl_internal_entry_day_idx on public.hotel_internal_account_entries(property_id,posting_date);
alter table public.hotel_internal_account_entries enable row level security;
revoke all on public.hotel_internal_account_entries from public,anon,authenticated;
grant select on public.hotel_internal_account_entries to authenticated;
create policy internal_entries_read on public.hotel_internal_account_entries for select to authenticated using(private.hl_operational_property_role(property_id,array['owner','admin','manager','night_audit']) and private.property_has_module(property_id,'finance'));
create trigger hl_audit_internal_account_write before insert on public.hotel_internal_account_entries for each row execute function private.hl_night_audit_lock_financial_write();
create function private.hl_internal_account_line(p_property uuid,p_key text,p_debit numeric,p_credit numeric) returns jsonb language plpgsql stable set search_path to '' as $$
declare a public.hotel_chart_accounts%rowtype;
begin
 select * into strict a from public.hotel_chart_accounts where property_id=p_property and system_key=p_key and active;
 return jsonb_build_object('account_code',a.code,'account_name',a.name,'debit',p_debit,'credit',p_credit);
end $$;
revoke all on function private.hl_internal_account_line(uuid,text,numeric,numeric) from public,anon,authenticated;
create function private.hl_internal_account_post(p_property_id uuid,p_account_id uuid,p_operation_key uuid,p_kind text,p_currency text,p_amount numeric,p_tax numeric,p_asset_key text,p_session_id uuid,p_concept text,p_reverse_id uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare a public.hotel_financial_accounts%rowtype; e public.hotel_internal_account_entries%rowtype; original public.hotel_internal_account_entries%rowtype; v_date date; v_actor uuid:=auth.uid();v_balance numeric;v_lines jsonb;v_session uuid;v_id uuid:=extensions.gen_random_uuid();v_kind text:=p_kind;v_currency text:=p_currency;v_amount numeric:=p_amount;v_tax numeric:=coalesce(p_tax,0);v_asset text:=p_asset_key;
begin
 if v_actor is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','admin','manager']),false) or not coalesce(private.property_has_module(p_property_id,'finance'),false) then raise exception using errcode='42501',message='No tenés permiso para registrar movimientos de cuentas internas.';end if;
 if p_operation_key is null or p_concept is null or char_length(trim(p_concept)) not between 1 and 250 or p_kind is null or p_kind not in ('charge','payment','reverse') then raise exception 'Completá el concepto y la operación.';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl_night_audit_ledger:'||p_property_id::text,0));
 select * into a from public.hotel_financial_accounts where property_id=p_property_id and id=p_account_id and kind='internal' for update;
 if not found then raise exception 'Cuenta interna no encontrada.';end if;
 if p_kind='reverse' then
   select * into original from public.hotel_internal_account_entries where property_id=p_property_id and account_id=p_account_id and id=p_reverse_id;
   if not found or original.kind not in ('charge','payment') then raise exception 'Movimiento no reversible.';end if;
   v_kind:='reverse_'||original.kind;v_currency:=original.currency;v_amount:=original.amount;v_tax:=original.tax;v_asset:=original.asset_key;
 elsif p_reverse_id is not null then raise exception 'La referencia de reversión no corresponde.';end if;
 select * into e from public.hotel_internal_account_entries where property_id=p_property_id and operation_key=p_operation_key;
 if found then
   if (e.account_id,e.kind,e.currency,e.amount,e.tax,e.asset_key,e.cash_session_id,e.concept,e.reversal_of) is not distinct from (p_account_id,v_kind,v_currency,v_amount,v_tax,v_asset,p_session_id,trim(p_concept),p_reverse_id) then return jsonb_build_object('id',e.id,'already_recorded',true);end if;
   raise exception 'La clave de operación ya se utilizó.';
 end if;
 if not a.active and p_kind<>'reverse' then raise exception 'La cuenta está inactiva.';end if;
 v_date:=private.hl_night_audit_local_date(p_property_id);
 if public.hl_accounting_period_closed(p_property_id,v_date) or public.hl_accounting_period_closed(p_property_id,(now() at time zone 'UTC')::date)
 or exists(select 1 from private.hl_night_audit_ledger_days where property_id=p_property_id and ledger_date=v_date)
 or exists(select 1 from private.hl_daily_finance_closes where property_id=p_property_id and report_date=(now() at time zone 'UTC')::date) then raise exception 'La fecha contable está cerrada.';end if;
 if v_currency is null or v_currency not in ('ARS','USD') or v_amount is null or v_amount<=0 or v_amount>999999999999.99 or v_amount<>round(v_amount,2) or v_tax<0 or v_tax>v_amount or v_tax<>round(v_tax,2) then raise exception 'Importe, impuesto o moneda inválidos.';end if;
 select coalesce(sum(case when kind in ('charge','reverse_payment') then amount else -amount end),0) into v_balance from public.hotel_internal_account_entries where property_id=p_property_id and account_id=p_account_id and currency=v_currency;
 if v_kind in ('payment','reverse_charge') and v_amount>v_balance then raise exception 'El importe supera el saldo pendiente de esta moneda.';end if;
 if p_kind='reverse' then
  if exists(select 1 from public.hotel_internal_account_entries where reversal_of=p_reverse_id) then raise exception 'El movimiento ya fue revertido.';end if;
  select jsonb_agg(jsonb_build_object('account_code',x.account_code,'account_name',x.account_name,'debit',x.credit,'credit',x.debit)) into v_lines from jsonb_to_recordset(original.lines) x(account_code text,account_name text,debit numeric,credit numeric);
 elsif v_kind='charge' then
  if v_asset is not null or p_session_id is not null or v_tax=v_amount then raise exception 'Un cargo no recibe dinero ni puede tener impuesto igual al total.';end if;
  v_lines:=jsonb_build_array(private.hl_internal_account_line(p_property_id,'accounts_receivable',v_amount,0),private.hl_internal_account_line(p_property_id,'other_revenue',0,v_amount-v_tax));
  if v_tax>0 then v_lines:=v_lines||jsonb_build_array(private.hl_internal_account_line(p_property_id,'vat_output',0,v_tax));end if;
 else
  if v_tax<>0 or v_asset is null or v_asset not in ('cash','bank','wallets') then raise exception 'Seleccioná el medio de cobro real.';end if;
  v_lines:=jsonb_build_array(private.hl_internal_account_line(p_property_id,v_asset,v_amount,0),private.hl_internal_account_line(p_property_id,'accounts_receivable',0,v_amount));
 end if;
 if v_asset='cash' then
   if p_session_id is null then raise exception 'Seleccioná la caja física abierta.';end if;
   v_session:=private.hl_cash_resolve_operation_session(p_property_id,p_session_id);
   if not exists(select 1 from public.hotel_cash_sessions where id=v_session and property_id=p_property_id and drawer_id is not null) then raise exception 'El turno no tiene una caja física identificada.';end if;
 elsif p_session_id is not null then raise exception 'Sólo el efectivo requiere caja física.';end if;
 insert into public.hotel_internal_account_entries(id,property_id,account_id,operation_key,kind,currency,amount,tax,asset_key,cash_session_id,reversal_of,concept,posting_date,created_by,lines)
 values(v_id,p_property_id,p_account_id,p_operation_key,v_kind,v_currency,v_amount,v_tax,v_asset,v_session,p_reverse_id,trim(p_concept),v_date,v_actor,v_lines);
 if v_asset='cash' then
  insert into public.hotel_cash_movements(property_id,session_id,movement_type,method,amount,currency,concept,reference,created_by)
  values(p_property_id,v_session,case when v_kind='reverse_payment' then 'expense' else 'income' end,'Efectivo',v_amount,v_currency,trim(p_concept),'house-account:'||v_id::text,v_actor);
 end if;
 return jsonb_build_object('id',v_id,'already_recorded',false);
end $$;
revoke all on function private.hl_internal_account_post(uuid,uuid,uuid,text,text,numeric,numeric,text,uuid,text,uuid) from public,anon,authenticated;
grant execute on function private.hl_internal_account_post(uuid,uuid,uuid,text,text,numeric,numeric,text,uuid,text,uuid) to authenticated;
create function public.hl_internal_account_post(p_property_id uuid,p_account_id uuid,p_operation_key uuid,p_kind text,p_currency text,p_amount numeric,p_tax numeric,p_asset_key text,p_session_id uuid,p_concept text,p_reverse_id uuid)
returns jsonb language sql security invoker set search_path to '' as $$select private.hl_internal_account_post(p_property_id,p_account_id,p_operation_key,p_kind,p_currency,p_amount,p_tax,p_asset_key,p_session_id,p_concept,p_reverse_id)$$;
revoke all on function public.hl_internal_account_post(uuid,uuid,uuid,text,text,numeric,numeric,text,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.hl_internal_account_post(uuid,uuid,uuid,text,text,numeric,numeric,text,uuid,text,uuid) to authenticated;
-- Reserve the physical-mirror reference, including legacy shifts.
create function private.hl_guard_internal_cash_reference() returns trigger language plpgsql set search_path to '' as $$
begin
 if lower(trim(coalesce(new.reference,''))) like 'house-account:%' then
  if current_user in ('authenticated','anon') then raise exception 'Referencia reservada para cuenta interna.';end if;
  if not exists(select 1 from public.hotel_internal_account_entries e where e.property_id=new.property_id and e.cash_session_id=new.session_id and new.reference='house-account:'||e.id::text and e.amount=new.amount and e.currency=new.currency and e.asset_key='cash' and new.movement_type=case when e.kind='reverse_payment' then 'expense' else 'income' end) then raise exception 'El movimiento no coincide con la operación interna.';end if;
 end if;
 return new;
end $$;
revoke all on function private.hl_guard_internal_cash_reference() from public,anon,authenticated;
create trigger hl_guard_internal_cash_reference before insert or update on public.hotel_cash_movements for each row execute function private.hl_guard_internal_cash_reference();
create unique index hl_internal_cash_mirror_uq on public.hotel_cash_movements(property_id,reference) where reference like 'house-account:%';

create or replace view public.hotel_accounting_ledger with (security_invoker=true) as
select old.* from (WITH issued_docs AS (
         SELECT d.id,
            d.property_id,
            d.reservation_id,
            d.group_id,
            d.partner_id,
            d.document_type,
            d.number,
            d.status,
            d.currency,
            d.subtotal,
            d.tax,
            d.total,
            d.balance,
            d.billing_to,
            d.items,
            d.issued_at,
            d.due_at,
            d.external_ref,
            d.notes,
            d.created_by,
            d.created_at,
            d.updated_at,
            GREATEST(COALESCE(d.total, 0::numeric) - COALESCE(d.tax, 0::numeric), 0::numeric) AS revenue_amount,
            d.document_type = 'credit_note'::text AS is_credit
           FROM hotel_finance_documents d
          WHERE d.status = 'issued'::text AND (d.document_type = ANY (ARRAY['invoice'::text, 'invoice_draft'::text, 'fiscal_invoice'::text, 'credit_note'::text]))
        ), payment_base AS (
         SELECT p.id,
            p.user_id,
            p.reserva_id,
            p.monto,
            p.metodo,
            p.created_at,
            p.nota,
            p.moneda,
            p.property_id,
            p.estado,
            p.source,
            p.provider,
            p.external_ref,
            p.referencia,
            p.refunded_amount,
            p.updated_at,
            p.created_by,
            p.payment_request_id,
            GREATEST(COALESCE(p.monto, 0::numeric) - COALESCE(p.refunded_amount, 0::numeric), 0::numeric) AS net_amount,
            (EXISTS ( SELECT 1
                   FROM issued_docs d
                  WHERE d.property_id = p.property_id AND d.reservation_id = p.reserva_id AND COALESCE(d.issued_at, d.created_at) <= p.created_at AND NOT d.is_credit)) AS invoiced_before
           FROM pagos p
          WHERE lower(COALESCE(p.estado, 'confirmado'::text)) <> ALL (ARRAY['anulado'::text, 'cancelado'::text, 'reembolsado'::text, 'refunded'::text])
        ), ledger AS (
         SELECT d.property_id,
            'doc:'::text || d.id::text AS entry_key,
            'document'::text AS source_type,
            d.id::text AS source_id,
            COALESCE(d.issued_at, d.created_at)::date AS entry_date,
            COALESCE(d.number, d.external_ref, 'Documento'::text) AS reference,
                CASE
                    WHEN d.is_credit THEN 'Nota de crédito'::text
                    ELSE 'Documento emitido'::text
                END AS description,
            a.code AS account_code,
            a.name AS account_name,
                CASE
                    WHEN d.is_credit THEN 0::numeric
                    ELSE d.total
                END AS debit,
                CASE
                    WHEN d.is_credit THEN d.total
                    ELSE 0::numeric
                END AS credit,
            d.reservation_id,
            d.currency
           FROM issued_docs d
             JOIN hotel_chart_accounts a ON a.property_id = d.property_id AND a.system_key = 'accounts_receivable'::text
        UNION ALL
         SELECT d.property_id,
            'doc:'::text || d.id::text,
            'document'::text AS text,
            d.id::text AS id,
            COALESCE(d.issued_at, d.created_at)::date AS "coalesce",
            COALESCE(d.number, d.external_ref, 'Documento'::text) AS "coalesce",
                CASE
                    WHEN d.is_credit THEN 'Reversión de ingreso'::text
                    ELSE 'Ingreso por alojamiento y servicios'::text
                END AS "case",
            a.code,
            a.name,
                CASE
                    WHEN d.is_credit THEN d.revenue_amount
                    ELSE 0::numeric
                END AS "case",
                CASE
                    WHEN d.is_credit THEN 0::numeric
                    ELSE d.revenue_amount
                END AS revenue_amount,
            d.reservation_id,
            d.currency
           FROM issued_docs d
             JOIN hotel_chart_accounts a ON a.property_id = d.property_id AND a.system_key = 'lodging_revenue'::text
          WHERE d.revenue_amount <> 0::numeric
        UNION ALL
         SELECT d.property_id,
            'doc:'::text || d.id::text,
            'document'::text AS text,
            d.id::text AS id,
            COALESCE(d.issued_at, d.created_at)::date AS "coalesce",
            COALESCE(d.number, d.external_ref, 'Documento'::text) AS "coalesce",
                CASE
                    WHEN d.is_credit THEN 'Reversión IVA débito fiscal'::text
                    ELSE 'IVA débito fiscal'::text
                END AS "case",
            a.code,
            a.name,
                CASE
                    WHEN d.is_credit THEN d.tax
                    ELSE 0::numeric
                END AS "case",
                CASE
                    WHEN d.is_credit THEN 0::numeric
                    ELSE d.tax
                END AS tax,
            d.reservation_id,
            d.currency
           FROM issued_docs d
             JOIN hotel_chart_accounts a ON a.property_id = d.property_id AND a.system_key = 'vat_output'::text
          WHERE COALESCE(d.tax, 0::numeric) > 0::numeric
        UNION ALL
         SELECT p.property_id,
            'pay:'::text || p.id::text,
            'payment'::text AS text,
            p.id::text AS id,
            p.created_at::date AS created_at,
            COALESCE(p.referencia, p.external_ref, 'Pago '::text || p.id::text) AS "coalesce",
            'Cobro · '::text || COALESCE(p.metodo, 'Sin medio'::text),
            a.code,
            a.name,
            p.net_amount,
            0::numeric AS "numeric",
            p.reserva_id,
            p.moneda
           FROM payment_base p
             JOIN hotel_chart_accounts a ON a.property_id = p.property_id AND a.system_key =
                CASE
                    WHEN lower(COALESCE(p.metodo, ''::text)) = ANY (ARRAY['efectivo'::text, 'cash'::text]) THEN 'cash'::text
                    WHEN lower(COALESCE(p.metodo, ''::text)) ~~ '%mercado pago%'::text OR lower(COALESCE(p.metodo, ''::text)) ~~ '%tarjeta%'::text OR lower(COALESCE(p.metodo, ''::text)) ~~ '%crédito%'::text OR lower(COALESCE(p.metodo, ''::text)) ~~ '%credito%'::text OR lower(COALESCE(p.metodo, ''::text)) ~~ '%débito%'::text OR lower(COALESCE(p.metodo, ''::text)) ~~ '%debito%'::text THEN 'wallets'::text
                    ELSE 'bank'::text
                END
          WHERE p.net_amount > 0::numeric
        UNION ALL
         SELECT p.property_id,
            'pay:'::text || p.id::text,
            'payment'::text AS text,
            p.id::text AS id,
            p.created_at::date AS created_at,
            COALESCE(p.referencia, p.external_ref, 'Pago '::text || p.id::text) AS "coalesce",
                CASE
                    WHEN p.invoiced_before THEN 'Cancelación de cuenta a cobrar'::text
                    ELSE 'Anticipo de huésped'::text
                END AS "case",
            a.code,
            a.name,
            0::numeric AS "numeric",
            p.net_amount,
            p.reserva_id,
            p.moneda
           FROM payment_base p
             JOIN hotel_chart_accounts a ON a.property_id = p.property_id AND a.system_key =
                CASE
                    WHEN p.invoiced_before THEN 'accounts_receivable'::text
                    ELSE 'guest_advances'::text
                END
          WHERE p.net_amount > 0::numeric
        UNION ALL
         SELECT d.property_id,
            'advance-clear:'::text || d.id::text,
            'advance_clear'::text AS text,
            d.id::text AS id,
            COALESCE(d.issued_at, d.created_at)::date AS "coalesce",
            COALESCE(d.number, d.external_ref, 'Documento'::text) AS "coalesce",
            'Aplicación de anticipos previos'::text AS text,
            a.code,
            a.name,
            LEAST(d.total, COALESCE(( SELECT sum(p.net_amount) AS sum
                   FROM payment_base p
                  WHERE p.property_id = d.property_id AND p.reserva_id = d.reservation_id AND p.created_at < COALESCE(d.issued_at, d.created_at)), 0::numeric)) AS "least",
            0::numeric AS "numeric",
            d.reservation_id,
            d.currency
           FROM issued_docs d
             JOIN hotel_chart_accounts a ON a.property_id = d.property_id AND a.system_key = 'guest_advances'::text
          WHERE NOT d.is_credit AND d.reservation_id IS NOT NULL AND NOT (EXISTS ( SELECT 1
                   FROM issued_docs earlier
                  WHERE earlier.property_id = d.property_id AND earlier.reservation_id = d.reservation_id AND NOT earlier.is_credit AND COALESCE(earlier.issued_at, earlier.created_at) < COALESCE(d.issued_at, d.created_at))) AND COALESCE(( SELECT sum(p.net_amount) AS sum
                   FROM payment_base p
                  WHERE p.property_id = d.property_id AND p.reserva_id = d.reservation_id AND p.created_at < COALESCE(d.issued_at, d.created_at)), 0::numeric) > 0::numeric
        UNION ALL
         SELECT d.property_id,
            'advance-clear:'::text || d.id::text,
            'advance_clear'::text AS text,
            d.id::text AS id,
            COALESCE(d.issued_at, d.created_at)::date AS "coalesce",
            COALESCE(d.number, d.external_ref, 'Documento'::text) AS "coalesce",
            'Aplicación de anticipos a la cuenta'::text AS text,
            a.code,
            a.name,
            0::numeric AS "numeric",
            LEAST(d.total, COALESCE(( SELECT sum(p.net_amount) AS sum
                   FROM payment_base p
                  WHERE p.property_id = d.property_id AND p.reserva_id = d.reservation_id AND p.created_at < COALESCE(d.issued_at, d.created_at)), 0::numeric)) AS "least",
            d.reservation_id,
            d.currency
           FROM issued_docs d
             JOIN hotel_chart_accounts a ON a.property_id = d.property_id AND a.system_key = 'accounts_receivable'::text
          WHERE NOT d.is_credit AND d.reservation_id IS NOT NULL AND NOT (EXISTS ( SELECT 1
                   FROM issued_docs earlier
                  WHERE earlier.property_id = d.property_id AND earlier.reservation_id = d.reservation_id AND NOT earlier.is_credit AND COALESCE(earlier.issued_at, earlier.created_at) < COALESCE(d.issued_at, d.created_at))) AND COALESCE(( SELECT sum(p.net_amount) AS sum
                   FROM payment_base p
                  WHERE p.property_id = d.property_id AND p.reserva_id = d.reservation_id AND p.created_at < COALESCE(d.issued_at, d.created_at)), 0::numeric) > 0::numeric
        UNION ALL
         SELECT m.property_id,
            'cash:'::text || m.id::text,
            'cash_movement'::text AS text,
            m.id::text AS id,
            m.created_at::date AS created_at,
            COALESCE(m.reference, 'Caja'::text) AS "coalesce",
            m.concept,
            a.code,
            a.name,
            m.amount,
            0::numeric AS "numeric",
            m.reservation_id,
            m.currency
           FROM hotel_cash_movements m
             JOIN hotel_chart_accounts a ON a.property_id = m.property_id AND a.system_key =
                CASE
                    WHEN m.movement_type = 'expense'::text THEN 'operating_expense'::text
                    ELSE 'cash'::text
                END
          WHERE COALESCE(m.reference, ''::text) !~~ 'pago:%'::text
        UNION ALL
         SELECT m.property_id,
            'cash:'::text || m.id::text,
            'cash_movement'::text AS text,
            m.id::text AS id,
            m.created_at::date AS created_at,
            COALESCE(m.reference, 'Caja'::text) AS "coalesce",
            m.concept,
            a.code,
            a.name,
            0::numeric AS "numeric",
            m.amount,
            m.reservation_id,
            m.currency
           FROM hotel_cash_movements m
             JOIN hotel_chart_accounts a ON a.property_id = m.property_id AND a.system_key =
                CASE
                    WHEN m.movement_type = 'expense'::text THEN 'cash'::text
                    ELSE 'other_revenue'::text
                END
          WHERE COALESCE(m.reference, ''::text) !~~ 'pago:%'::text
        UNION ALL
         SELECT e.property_id,
            'expense:'::text || e.id::text,
            'expense'::text AS text,
            e.id::text AS id,
            e.occurred_on,
            COALESCE(e.document_number, e.reference, 'Gasto'::text) AS "coalesce",
            COALESCE(e.supplier_name || ' · '::text, ''::text) || e.concept,
            a.code,
            a.name,
            GREATEST(e.amount - e.tax_amount, 0::numeric) AS "greatest",
            0::numeric AS "numeric",
            NULL::bigint AS int8,
            e.currency
           FROM hotel_accounting_expenses e
             JOIN hotel_chart_accounts a ON a.id = COALESCE(e.account_id, ( SELECT x.id
                   FROM hotel_chart_accounts x
                  WHERE x.property_id = e.property_id AND x.system_key = 'operating_expense'::text
                 LIMIT 1))
          WHERE e.status = 'posted'::text AND (e.amount - e.tax_amount) > 0::numeric
        UNION ALL
         SELECT e.property_id,
            'expense:'::text || e.id::text,
            'expense'::text AS text,
            e.id::text AS id,
            e.occurred_on,
            COALESCE(e.document_number, e.reference, 'Gasto'::text) AS "coalesce",
            'IVA crédito fiscal · '::text || e.concept,
            a.code,
            a.name,
            e.tax_amount,
            0::numeric AS "numeric",
            NULL::bigint AS int8,
            e.currency
           FROM hotel_accounting_expenses e
             JOIN hotel_chart_accounts a ON a.property_id = e.property_id AND a.system_key = 'vat_input'::text
          WHERE e.status = 'posted'::text AND e.tax_amount > 0::numeric
        UNION ALL
         SELECT e.property_id,
            'expense:'::text || e.id::text,
            'expense'::text AS text,
            e.id::text AS id,
            e.occurred_on,
            COALESCE(e.document_number, e.reference, 'Gasto'::text) AS "coalesce",
            COALESCE(e.supplier_name || ' · '::text, ''::text) || e.concept,
            a.code,
            a.name,
            0::numeric AS "numeric",
            e.amount,
            NULL::bigint AS int8,
            e.currency
           FROM hotel_accounting_expenses e
             JOIN hotel_chart_accounts a ON a.property_id = e.property_id AND a.system_key =
                CASE
                    WHEN lower(COALESCE(e.payment_method, ''::text)) = ANY (ARRAY['efectivo'::text, 'cash'::text]) THEN 'cash'::text
                    WHEN lower(COALESCE(e.payment_method, ''::text)) ~~ '%mercado pago%'::text OR lower(COALESCE(e.payment_method, ''::text)) ~~ '%tarjeta%'::text THEN 'wallets'::text
                    WHEN lower(COALESCE(e.payment_method, ''::text)) ~~ '%a pagar%'::text OR lower(COALESCE(e.payment_method, ''::text)) ~~ '%cuenta corriente%'::text THEN 'accounts_payable'::text
                    ELSE 'bank'::text
                END
          WHERE e.status = 'posted'::text
        )
 SELECT property_id,
    entry_key,
    source_type,
    source_id,
    entry_date,
    reference,
    description,
    account_code,
    account_name,
    debit,
    credit,
    reservation_id,
    currency
   FROM ledger) old
where not (old.source_type='cash_movement' and old.reference like 'house-account:%')
union all select e.property_id,'house:'||e.id::text,'house_account',e.id::text,(e.created_at at time zone 'UTC')::date,'house-account:'||e.id::text,e.concept,x.account_code,x.account_name,x.debit,x.credit,null::bigint,e.currency
from public.hotel_internal_account_entries e cross join lateral jsonb_to_recordset(e.lines) x(account_code text,account_name text,debit numeric,credit numeric);

create or replace view private.hl_night_audit_canonical_source with (security_invoker=true) as
select old.* from (WITH issued_docs AS (
         SELECT d.id,
            d.property_id,
            d.reservation_id,
            d.group_id,
            d.partner_id,
            d.document_type,
            d.number,
            d.status,
            d.currency,
            d.subtotal,
            d.tax,
            d.total,
            d.balance,
            d.billing_to,
            d.items,
            d.issued_at,
            d.due_at,
            d.external_ref,
            d.notes,
            d.created_by,
            d.created_at,
            d.updated_at,
            GREATEST(COALESCE(d.total, 0::numeric) - COALESCE(d.tax, 0::numeric), 0::numeric) AS revenue_amount,
            d.document_type = 'credit_note'::text AS is_credit
           FROM hotel_finance_documents d
          WHERE (d.status = ANY (ARRAY['issued'::text, 'paid'::text, 'partial'::text])) AND (d.document_type = ANY (ARRAY['invoice'::text, 'invoice_draft'::text, 'fiscal_invoice'::text, 'credit_note'::text, 'debit_note'::text]))
        ), deposit_receipts AS (
         SELECT d.id,
            d.property_id,
            d.reserva_id,
            d.amount,
            d.currency,
            d.status,
            d.method,
            d.reference,
            d.notes,
            d.held_at,
            d.applied_at,
            d.refunded_at,
            d.created_by,
            d.created_at,
            d.updated_at,
            d.released_at,
                CASE
                    WHEN lower(TRIM(BOTH FROM COALESCE(d.method, ''::text))) = ANY (ARRAY['efectivo'::text, 'cash'::text]) THEN 'cash'::text
                    WHEN lower(TRIM(BOTH FROM COALESCE(d.method, ''::text))) = ANY (ARRAY['transferencia'::text, 'transferencia bancaria'::text, 'bank transfer'::text]) THEN 'bank'::text
                    WHEN lower(TRIM(BOTH FROM COALESCE(d.method, ''::text))) = ANY (ARRAY['mercado pago'::text, 'tarjeta'::text, 'tarjeta de crédito'::text, 'tarjeta de débito'::text]) THEN 'wallets'::text
                    ELSE NULL::text
                END AS asset_key
           FROM hotel_deposits d
          WHERE (d.status = ANY (ARRAY['held'::text, 'applied'::text, 'refunded'::text, 'released'::text])) AND d.held_at IS NOT NULL AND d.amount > 0::numeric
        ), payment_base AS (
         SELECT p.id,
            p.user_id,
            p.reserva_id,
            p.monto,
            p.metodo,
            p.created_at,
            p.nota,
            p.moneda,
            p.property_id,
            p.estado,
            p.source,
            p.provider,
            p.external_ref,
            p.referencia,
            p.refunded_amount,
            p.updated_at,
            p.created_by,
            p.payment_request_id,
            GREATEST(COALESCE(p.monto, 0::numeric) - COALESCE(p.refunded_amount, 0::numeric), 0::numeric) AS net_amount,
            (EXISTS ( SELECT 1
                   FROM issued_docs d
                  WHERE d.property_id = p.property_id AND d.reservation_id = p.reserva_id AND d.currency = p.moneda AND COALESCE(d.issued_at, d.created_at) <= p.created_at AND NOT d.is_credit AND d.document_type <> 'debit_note'::text)) AS invoiced_before
           FROM pagos p
          WHERE (lower(TRIM(BOTH FROM COALESCE(p.estado, ''::text))) = ANY (ARRAY['confirmado'::text, 'approved'::text])) AND (p.source IS DISTINCT FROM 'deposit'::text OR (EXISTS ( SELECT 1
                   FROM deposit_receipts d
                  WHERE d.property_id = p.property_id AND d.reserva_id = p.reserva_id AND d.currency = p.moneda AND p.external_ref = ('deposit:'::text || d.id::text) AND p.provider = 'internal'::text AND d.status = 'applied'::text AND d.amount = p.monto AND d.asset_key IS NOT NULL)))
        ), advance_applications AS (
         SELECT d.id,
            d.property_id,
            d.reservation_id,
            d.group_id,
            d.partner_id,
            d.document_type,
            d.number,
            d.status,
            d.currency,
            d.subtotal,
            d.tax,
            d.total,
            d.balance,
            d.billing_to,
            d.items,
            d.issued_at,
            d.due_at,
            d.external_ref,
            d.notes,
            d.created_by,
            d.created_at,
            d.updated_at,
            d.revenue_amount,
            d.is_credit,
            LEAST(GREATEST(COALESCE(d.total, 0::numeric), 0::numeric), GREATEST(COALESCE(( SELECT sum(p.net_amount) AS sum
                   FROM payment_base p
                  WHERE p.property_id = d.property_id AND p.reserva_id = d.reservation_id AND p.moneda = d.currency AND NOT p.invoiced_before AND p.created_at < COALESCE(d.issued_at, d.created_at)), 0::numeric) - COALESCE(sum(GREATEST(COALESCE(d.total, 0::numeric), 0::numeric)) OVER (PARTITION BY d.property_id, d.reservation_id, d.currency ORDER BY (COALESCE(d.issued_at, d.created_at)), d.id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0::numeric), 0::numeric)) AS applied_advance
           FROM issued_docs d
          WHERE NOT d.is_credit AND d.document_type <> 'debit_note'::text AND d.reservation_id IS NOT NULL
        ), ledger AS (
         SELECT d.property_id,
            'doc:'::text || d.id::text AS entry_key,
            'document'::text AS source_type,
            d.id::text AS source_id,
            (COALESCE(d.issued_at, d.created_at) AT TIME ZONE COALESCE(( SELECT NULLIF((ps.settings -> 'preferences'::text) ->> 'timezone'::text, ''::text) AS "nullif"
                   FROM property_settings ps
                  WHERE ps.property_id = d.property_id), 'America/Argentina/Buenos_Aires'::text))::date AS entry_date,
            COALESCE(d.number, d.external_ref, 'Documento'::text) AS reference,
                CASE
                    WHEN d.is_credit THEN 'Nota de crédito'::text
                    ELSE 'Documento emitido'::text
                END AS description,
            a.code AS account_code,
            a.name AS account_name,
                CASE
                    WHEN d.is_credit THEN 0::numeric
                    ELSE d.total
                END AS debit,
                CASE
                    WHEN d.is_credit THEN d.total
                    ELSE 0::numeric
                END AS credit,
            d.reservation_id,
            d.currency
           FROM issued_docs d
             JOIN hotel_chart_accounts a ON a.property_id = d.property_id AND a.system_key = 'accounts_receivable'::text
        UNION ALL
         SELECT d.property_id,
            'doc:'::text || d.id::text,
            'document'::text AS text,
            d.id::text AS id,
            (COALESCE(d.issued_at, d.created_at) AT TIME ZONE COALESCE(( SELECT NULLIF((ps.settings -> 'preferences'::text) ->> 'timezone'::text, ''::text) AS "nullif"
                   FROM property_settings ps
                  WHERE ps.property_id = d.property_id), 'America/Argentina/Buenos_Aires'::text))::date AS "coalesce",
            COALESCE(d.number, d.external_ref, 'Documento'::text) AS "coalesce",
                CASE
                    WHEN d.is_credit THEN 'Reversión de ingreso'::text
                    ELSE 'Ingreso por alojamiento y servicios'::text
                END AS "case",
            a.code,
            a.name,
                CASE
                    WHEN d.is_credit THEN d.revenue_amount
                    ELSE 0::numeric
                END AS "case",
                CASE
                    WHEN d.is_credit THEN 0::numeric
                    ELSE d.revenue_amount
                END AS revenue_amount,
            d.reservation_id,
            d.currency
           FROM issued_docs d
             JOIN hotel_chart_accounts a ON a.property_id = d.property_id AND a.system_key = 'lodging_revenue'::text
          WHERE d.revenue_amount <> 0::numeric
        UNION ALL
         SELECT d.property_id,
            'doc:'::text || d.id::text,
            'document'::text AS text,
            d.id::text AS id,
            (COALESCE(d.issued_at, d.created_at) AT TIME ZONE COALESCE(( SELECT NULLIF((ps.settings -> 'preferences'::text) ->> 'timezone'::text, ''::text) AS "nullif"
                   FROM property_settings ps
                  WHERE ps.property_id = d.property_id), 'America/Argentina/Buenos_Aires'::text))::date AS "coalesce",
            COALESCE(d.number, d.external_ref, 'Documento'::text) AS "coalesce",
                CASE
                    WHEN d.is_credit THEN 'Reversión IVA débito fiscal'::text
                    ELSE 'IVA débito fiscal'::text
                END AS "case",
            a.code,
            a.name,
                CASE
                    WHEN d.is_credit THEN d.tax
                    ELSE 0::numeric
                END AS "case",
                CASE
                    WHEN d.is_credit THEN 0::numeric
                    ELSE d.tax
                END AS tax,
            d.reservation_id,
            d.currency
           FROM issued_docs d
             JOIN hotel_chart_accounts a ON a.property_id = d.property_id AND a.system_key = 'vat_output'::text
          WHERE COALESCE(d.tax, 0::numeric) > 0::numeric
        UNION ALL
         SELECT p.property_id,
            'pay:'::text || p.id::text,
            'payment'::text AS text,
            p.id::text AS id,
            (p.created_at AT TIME ZONE COALESCE(( SELECT NULLIF((ps.settings -> 'preferences'::text) ->> 'timezone'::text, ''::text) AS "nullif"
                   FROM property_settings ps
                  WHERE ps.property_id = p.property_id), 'America/Argentina/Buenos_Aires'::text))::date AS created_at,
            COALESCE(p.referencia, p.external_ref, 'Pago '::text || p.id::text) AS "coalesce",
            'Cobro · '::text || COALESCE(p.metodo, 'Sin medio'::text),
            a.code,
            a.name,
            p.net_amount,
            0::numeric AS "numeric",
            p.reserva_id,
            p.moneda
           FROM payment_base p
             JOIN hotel_chart_accounts a ON a.property_id = p.property_id AND a.system_key =
                CASE
                    WHEN p.source = 'deposit'::text AND p.provider = 'internal'::text AND (EXISTS ( SELECT 1
                       FROM deposit_receipts d
                      WHERE d.property_id = p.property_id AND d.reserva_id = p.reserva_id AND d.currency = p.moneda AND p.external_ref = ('deposit:'::text || d.id::text) AND d.status = 'applied'::text AND d.amount = p.monto AND d.asset_key IS NOT NULL)) THEN 'guest_advances'::text
                    WHEN lower(COALESCE(p.metodo, ''::text)) = ANY (ARRAY['efectivo'::text, 'cash'::text]) THEN 'cash'::text
                    WHEN lower(COALESCE(p.metodo, ''::text)) ~~ '%mercado pago%'::text OR lower(COALESCE(p.metodo, ''::text)) ~~ '%tarjeta%'::text OR lower(COALESCE(p.metodo, ''::text)) ~~ '%crédito%'::text OR lower(COALESCE(p.metodo, ''::text)) ~~ '%credito%'::text OR lower(COALESCE(p.metodo, ''::text)) ~~ '%débito%'::text OR lower(COALESCE(p.metodo, ''::text)) ~~ '%debito%'::text THEN 'wallets'::text
                    ELSE 'bank'::text
                END
          WHERE p.net_amount > 0::numeric AND (p.source IS DISTINCT FROM 'deposit'::text OR (EXISTS ( SELECT 1
                   FROM deposit_receipts d
                  WHERE d.property_id = p.property_id AND d.reserva_id = p.reserva_id AND d.currency = p.moneda AND p.external_ref = ('deposit:'::text || d.id::text) AND p.provider = 'internal'::text AND d.status = 'applied'::text AND d.amount = p.monto AND d.asset_key IS NOT NULL)))
        UNION ALL
         SELECT p.property_id,
            'pay:'::text || p.id::text,
            'payment'::text AS text,
            p.id::text AS id,
            (p.created_at AT TIME ZONE COALESCE(( SELECT NULLIF((ps.settings -> 'preferences'::text) ->> 'timezone'::text, ''::text) AS "nullif"
                   FROM property_settings ps
                  WHERE ps.property_id = p.property_id), 'America/Argentina/Buenos_Aires'::text))::date AS created_at,
            COALESCE(p.referencia, p.external_ref, 'Pago '::text || p.id::text) AS "coalesce",
                CASE
                    WHEN p.invoiced_before THEN 'Cancelación de cuenta a cobrar'::text
                    ELSE 'Anticipo de huésped'::text
                END AS "case",
            a.code,
            a.name,
            0::numeric AS "numeric",
            p.net_amount,
            p.reserva_id,
            p.moneda
           FROM payment_base p
             JOIN hotel_chart_accounts a ON a.property_id = p.property_id AND a.system_key =
                CASE
                    WHEN p.invoiced_before THEN 'accounts_receivable'::text
                    ELSE 'guest_advances'::text
                END
          WHERE p.net_amount > 0::numeric AND (p.source IS DISTINCT FROM 'deposit'::text OR (EXISTS ( SELECT 1
                   FROM deposit_receipts d
                  WHERE d.property_id = p.property_id AND d.reserva_id = p.reserva_id AND d.currency = p.moneda AND p.external_ref = ('deposit:'::text || d.id::text) AND p.provider = 'internal'::text AND d.status = 'applied'::text AND d.amount = p.monto AND d.asset_key IS NOT NULL)))
        UNION ALL
         SELECT d.property_id,
            'advance-clear:'::text || d.id::text,
            'advance_clear'::text AS text,
            d.id::text AS id,
            (COALESCE(d.issued_at, d.created_at) AT TIME ZONE COALESCE(( SELECT NULLIF((ps.settings -> 'preferences'::text) ->> 'timezone'::text, ''::text) AS "nullif"
                   FROM property_settings ps
                  WHERE ps.property_id = d.property_id), 'America/Argentina/Buenos_Aires'::text))::date AS "coalesce",
            COALESCE(d.number, d.external_ref, 'Documento'::text) AS "coalesce",
            'Aplicación de anticipos previos'::text AS text,
            a.code,
            a.name,
            d.applied_advance AS "least",
            0::numeric AS "numeric",
            d.reservation_id,
            d.currency
           FROM advance_applications d
             JOIN hotel_chart_accounts a ON a.property_id = d.property_id AND a.system_key = 'guest_advances'::text
          WHERE d.applied_advance > 0::numeric
        UNION ALL
         SELECT d.property_id,
            'advance-clear:'::text || d.id::text,
            'advance_clear'::text AS text,
            d.id::text AS id,
            (COALESCE(d.issued_at, d.created_at) AT TIME ZONE COALESCE(( SELECT NULLIF((ps.settings -> 'preferences'::text) ->> 'timezone'::text, ''::text) AS "nullif"
                   FROM property_settings ps
                  WHERE ps.property_id = d.property_id), 'America/Argentina/Buenos_Aires'::text))::date AS "coalesce",
            COALESCE(d.number, d.external_ref, 'Documento'::text) AS "coalesce",
            'Aplicación de anticipos a la cuenta'::text AS text,
            a.code,
            a.name,
            0::numeric AS "numeric",
            d.applied_advance AS "least",
            d.reservation_id,
            d.currency
           FROM advance_applications d
             JOIN hotel_chart_accounts a ON a.property_id = d.property_id AND a.system_key = 'accounts_receivable'::text
          WHERE d.applied_advance > 0::numeric
        UNION ALL
         SELECT m.property_id,
            'cash:'::text || m.id::text,
            'cash_movement'::text AS text,
            m.id::text AS id,
            (m.created_at AT TIME ZONE COALESCE(( SELECT NULLIF((ps.settings -> 'preferences'::text) ->> 'timezone'::text, ''::text) AS "nullif"
                   FROM property_settings ps
                  WHERE ps.property_id = m.property_id), 'America/Argentina/Buenos_Aires'::text))::date AS created_at,
            COALESCE(m.reference, 'Caja'::text) AS "coalesce",
            m.concept,
            a.code,
            a.name,
            m.amount,
            0::numeric AS "numeric",
            m.reservation_id,
            m.currency
           FROM hotel_cash_movements m
             JOIN hotel_chart_accounts a ON a.property_id = m.property_id AND a.system_key =
                CASE
                    WHEN m.movement_type = 'expense'::text THEN 'operating_expense'::text
                    ELSE 'cash'::text
                END
          WHERE COALESCE(m.reference, ''::text) !~~ 'pago:%'::text
        UNION ALL
         SELECT m.property_id,
            'cash:'::text || m.id::text,
            'cash_movement'::text AS text,
            m.id::text AS id,
            (m.created_at AT TIME ZONE COALESCE(( SELECT NULLIF((ps.settings -> 'preferences'::text) ->> 'timezone'::text, ''::text) AS "nullif"
                   FROM property_settings ps
                  WHERE ps.property_id = m.property_id), 'America/Argentina/Buenos_Aires'::text))::date AS created_at,
            COALESCE(m.reference, 'Caja'::text) AS "coalesce",
            m.concept,
            a.code,
            a.name,
            0::numeric AS "numeric",
            m.amount,
            m.reservation_id,
            m.currency
           FROM hotel_cash_movements m
             JOIN hotel_chart_accounts a ON a.property_id = m.property_id AND a.system_key =
                CASE
                    WHEN m.movement_type = 'expense'::text THEN 'cash'::text
                    ELSE 'other_revenue'::text
                END
          WHERE COALESCE(m.reference, ''::text) !~~ 'pago:%'::text
        UNION ALL
         SELECT e.property_id,
            'expense:'::text || e.id::text,
            'expense'::text AS text,
            e.id::text AS id,
            e.occurred_on,
            COALESCE(e.document_number, e.reference, 'Gasto'::text) AS "coalesce",
            COALESCE(e.supplier_name || ' · '::text, ''::text) || e.concept,
            a.code,
            a.name,
            GREATEST(e.amount - e.tax_amount, 0::numeric) AS "greatest",
            0::numeric AS "numeric",
            NULL::bigint AS int8,
            e.currency
           FROM hotel_accounting_expenses e
             JOIN hotel_chart_accounts a ON a.property_id = e.property_id AND a.id = COALESCE(e.account_id, ( SELECT x.id
                   FROM hotel_chart_accounts x
                  WHERE x.property_id = e.property_id AND x.system_key = 'operating_expense'::text
                 LIMIT 1))
          WHERE e.status = 'posted'::text AND (e.amount - e.tax_amount) > 0::numeric
        UNION ALL
         SELECT e.property_id,
            'expense:'::text || e.id::text,
            'expense'::text AS text,
            e.id::text AS id,
            e.occurred_on,
            COALESCE(e.document_number, e.reference, 'Gasto'::text) AS "coalesce",
            'IVA crédito fiscal · '::text || e.concept,
            a.code,
            a.name,
            e.tax_amount,
            0::numeric AS "numeric",
            NULL::bigint AS int8,
            e.currency
           FROM hotel_accounting_expenses e
             JOIN hotel_chart_accounts a ON a.property_id = e.property_id AND a.system_key = 'vat_input'::text
          WHERE e.status = 'posted'::text AND e.tax_amount > 0::numeric
        UNION ALL
         SELECT e.property_id,
            'expense:'::text || e.id::text,
            'expense'::text AS text,
            e.id::text AS id,
            e.occurred_on,
            COALESCE(e.document_number, e.reference, 'Gasto'::text) AS "coalesce",
            COALESCE(e.supplier_name || ' · '::text, ''::text) || e.concept,
            a.code,
            a.name,
            0::numeric AS "numeric",
            e.amount,
            NULL::bigint AS int8,
            e.currency
           FROM hotel_accounting_expenses e
             JOIN hotel_chart_accounts a ON a.property_id = e.property_id AND a.system_key =
                CASE
                    WHEN lower(COALESCE(e.payment_method, ''::text)) = ANY (ARRAY['efectivo'::text, 'cash'::text]) THEN 'cash'::text
                    WHEN lower(COALESCE(e.payment_method, ''::text)) ~~ '%mercado pago%'::text OR lower(COALESCE(e.payment_method, ''::text)) ~~ '%tarjeta%'::text THEN 'wallets'::text
                    WHEN lower(COALESCE(e.payment_method, ''::text)) ~~ '%a pagar%'::text OR lower(COALESCE(e.payment_method, ''::text)) ~~ '%cuenta corriente%'::text THEN 'accounts_payable'::text
                    ELSE 'bank'::text
                END
          WHERE e.status = 'posted'::text
        UNION ALL
         SELECT d.property_id,
            'deposit-hold:'::text || d.id::text,
            'deposit_hold'::text,
            d.id::text AS id,
            (d.held_at AT TIME ZONE COALESCE(( SELECT NULLIF((ps.settings -> 'preferences'::text) ->> 'timezone'::text, ''::text) AS "nullif"
                   FROM property_settings ps
                  WHERE ps.property_id = d.property_id), 'America/Argentina/Buenos_Aires'::text))::date AS timezone,
            COALESCE(d.reference, 'Depósito'::text) AS "coalesce",
            'Recepción de depósito'::text,
            a.code,
            a.name,
            d.amount,
            0::numeric AS "numeric",
            d.reserva_id,
            d.currency
           FROM deposit_receipts d
             JOIN hotel_chart_accounts a ON a.property_id = d.property_id AND a.system_key = d.asset_key
        UNION ALL
         SELECT d.property_id,
            'deposit-hold:'::text || d.id::text,
            'deposit_hold'::text,
            d.id::text AS id,
            (d.held_at AT TIME ZONE COALESCE(( SELECT NULLIF((ps.settings -> 'preferences'::text) ->> 'timezone'::text, ''::text) AS "nullif"
                   FROM property_settings ps
                  WHERE ps.property_id = d.property_id), 'America/Argentina/Buenos_Aires'::text))::date AS timezone,
            COALESCE(d.reference, 'Depósito'::text) AS "coalesce",
            'Depósito retenido'::text,
            a.code,
            a.name,
            0::numeric AS "numeric",
            d.amount,
            d.reserva_id,
            d.currency
           FROM deposit_receipts d
             JOIN hotel_chart_accounts a ON a.property_id = d.property_id AND a.system_key = 'guest_advances'::text
          WHERE d.asset_key IS NOT NULL
        )
 SELECT property_id,
    entry_key,
    source_type,
    source_id,
    entry_date,
    reference,
    description,
    account_code,
    account_name,
    debit,
    credit,
    reservation_id,
    currency
   FROM ledger) old
where not (old.source_type='cash_movement' and old.reference like 'house-account:%')
union all select e.property_id,'house:'||e.id::text,'house_account',e.id::text,e.posting_date,'house-account:'||e.id::text,e.concept,x.account_code,x.account_name,x.debit,x.credit,null::bigint,e.currency
from public.hotel_internal_account_entries e cross join lateral jsonb_to_recordset(e.lines) x(account_code text,account_name text,debit numeric,credit numeric);
CREATE OR REPLACE FUNCTION private.hl_night_audit_opening_blockers(p_property_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select jsonb_build_object(
 'payments',(select count(*) from public.pagos where property_id=p_property_id),
 'documents',(select count(*) from public.hotel_finance_documents where property_id=p_property_id and status<>'draft'),
 'expenses',(select count(*) from public.hotel_accounting_expenses where property_id=p_property_id),
 'cash_movements',(select count(*) from public.hotel_cash_movements where property_id=p_property_id),
 'cash_sessions',(select count(*) from public.hotel_cash_sessions where property_id=p_property_id),
 'deposits',(select count(*) from public.hotel_deposits where property_id=p_property_id),
 'prior_folio_items',(select count(*) from public.hotel_folio_items where property_id=p_property_id and status='active' and service_date<private.hl_night_audit_local_date(p_property_id)),
 'prior_stays',(select count(*) from public.reservas where property_id=p_property_id and estado in ('alojado','finalizada','confirmada','pendiente') and fecha_entrada<private.hl_night_audit_local_date(p_property_id)),
 'internal_account_entries',(select count(*) from public.hotel_internal_account_entries where property_id=p_property_id),
 'ledger_history',(select count(*) from private.hl_night_audit_ledger_days where property_id=p_property_id))
$function$
;
