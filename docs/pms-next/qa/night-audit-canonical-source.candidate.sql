-- Candidate: private canonical audit source, NOT a replacement of the public ledger.
-- Generated from the production ledger definition reviewed 14/12/2026.
-- Confirmed/approved payments only, advances restricted to matching accounting currency,
-- property-local posting calendar and tenant-safe expense account lookup.
-- Historical documents, split advance application, FX settlement and late posting semantics
-- still require fixture coverage. Do not expose as final accounting ledger or install yet.
create view private.hl_night_audit_canonical_source with (security_invoker=true) as
WITH issued_docs AS (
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
           FROM public.hotel_finance_documents d
          WHERE d.status in ('issued','paid','partial') AND (d.document_type = ANY (ARRAY['invoice'::text, 'invoice_draft'::text, 'fiscal_invoice'::text, 'credit_note'::text, 'debit_note'::text]))
        ), deposit_receipts AS (
 SELECT d.*, case when lower(trim(coalesce(d.method,''))) in ('efectivo','cash') then 'cash'
 when lower(trim(coalesce(d.method,''))) in ('transferencia','transferencia bancaria','bank transfer') then 'bank'
 when lower(trim(coalesce(d.method,''))) in ('mercado pago','tarjeta','tarjeta de crédito','tarjeta de débito') then 'wallets' end asset_key
 FROM public.hotel_deposits d
 WHERE d.status in ('held','applied','refunded','released') and d.held_at is not null and d.amount>0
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
                  WHERE d.property_id = p.property_id AND d.reservation_id = p.reserva_id AND d.currency = p.moneda AND COALESCE(d.issued_at, d.created_at) <= p.created_at AND NOT d.is_credit AND d.document_type<>'debit_note')) AS invoiced_before
           FROM public.pagos p
          WHERE lower(trim(coalesce(p.estado,''))) in ('confirmado','approved')
 AND (p.source IS DISTINCT FROM 'deposit' OR EXISTS (select 1 from deposit_receipts d where d.property_id=p.property_id and d.reserva_id=p.reserva_id and d.currency=p.moneda and p.external_ref='deposit:'||d.id::text and p.provider='internal' and d.status='applied' and d.amount=p.monto and d.asset_key is not null))
        ), advance_applications AS (
 SELECT d.*, least(greatest(coalesce(d.total,0),0), greatest(
  coalesce((select sum(p.net_amount) from payment_base p where p.property_id=d.property_id and p.reserva_id=d.reservation_id and p.moneda=d.currency and not p.invoiced_before and p.created_at<coalesce(d.issued_at,d.created_at)),0)
  -coalesce(sum(greatest(coalesce(d.total,0),0)) over(partition by d.property_id,d.reservation_id,d.currency order by coalesce(d.issued_at,d.created_at),d.id rows between unbounded preceding and 1 preceding),0),0)) as applied_advance
 FROM issued_docs d where not d.is_credit and d.document_type<>'debit_note' and d.reservation_id is not null
 ), ledger AS (
         SELECT d.property_id,
            'doc:'::text || d.id::text AS entry_key,
            'document'::text AS source_type,
            d.id::text AS source_id,
            (COALESCE(d.issued_at,d.created_at) at time zone coalesce((select nullif(ps.settings->'preferences'->>'timezone','') from public.property_settings ps where ps.property_id=d.property_id),'America/Argentina/Buenos_Aires'))::date AS entry_date,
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
             JOIN public.hotel_chart_accounts a ON a.property_id = d.property_id AND a.system_key = 'accounts_receivable'::text
        UNION ALL
         SELECT d.property_id,
            'doc:'::text || d.id::text,
            'document'::text,
            d.id::text AS id,
            (COALESCE(d.issued_at,d.created_at) at time zone coalesce((select nullif(ps.settings->'preferences'->>'timezone','') from public.property_settings ps where ps.property_id=d.property_id),'America/Argentina/Buenos_Aires'))::date AS "coalesce",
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
             JOIN public.hotel_chart_accounts a ON a.property_id = d.property_id AND a.system_key = 'lodging_revenue'::text
          WHERE d.revenue_amount <> 0::numeric
        UNION ALL
         SELECT d.property_id,
            'doc:'::text || d.id::text,
            'document'::text,
            d.id::text AS id,
            (COALESCE(d.issued_at,d.created_at) at time zone coalesce((select nullif(ps.settings->'preferences'->>'timezone','') from public.property_settings ps where ps.property_id=d.property_id),'America/Argentina/Buenos_Aires'))::date AS "coalesce",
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
             JOIN public.hotel_chart_accounts a ON a.property_id = d.property_id AND a.system_key = 'vat_output'::text
          WHERE COALESCE(d.tax, 0::numeric) > 0::numeric
        UNION ALL
         SELECT p.property_id,
            'pay:'::text || p.id::text,
            'payment'::text,
            p.id::text AS id,
            (p.created_at at time zone coalesce((select nullif(ps.settings->'preferences'->>'timezone','') from public.property_settings ps where ps.property_id=p.property_id),'America/Argentina/Buenos_Aires'))::date AS created_at,
            COALESCE(p.referencia, p.external_ref, 'Pago '::text || p.id::text) AS "coalesce",
            'Cobro · '::text || COALESCE(p.metodo, 'Sin medio'::text),
            a.code,
            a.name,
            p.net_amount,
            0::numeric AS "numeric",
            p.reserva_id,
            p.moneda
           FROM payment_base p
             JOIN public.hotel_chart_accounts a ON a.property_id = p.property_id AND a.system_key =
                CASE
                    WHEN p.source='deposit' AND p.provider='internal' AND EXISTS (select 1 from deposit_receipts d where d.property_id=p.property_id and d.reserva_id=p.reserva_id and d.currency=p.moneda and p.external_ref='deposit:'||d.id::text and d.status='applied' and d.amount=p.monto and d.asset_key is not null) THEN 'guest_advances'::text
                    WHEN lower(COALESCE(p.metodo, ''::text)) = ANY (ARRAY['efectivo'::text, 'cash'::text]) THEN 'cash'::text
                    WHEN lower(COALESCE(p.metodo, ''::text)) ~~ '%mercado pago%'::text OR lower(COALESCE(p.metodo, ''::text)) ~~ '%tarjeta%'::text OR lower(COALESCE(p.metodo, ''::text)) ~~ '%crédito%'::text OR lower(COALESCE(p.metodo, ''::text)) ~~ '%credito%'::text OR lower(COALESCE(p.metodo, ''::text)) ~~ '%débito%'::text OR lower(COALESCE(p.metodo, ''::text)) ~~ '%debito%'::text THEN 'wallets'::text
                    ELSE 'bank'::text
                END
          WHERE p.net_amount > 0::numeric AND (p.source IS DISTINCT FROM 'deposit' OR EXISTS (select 1 from deposit_receipts d where d.property_id=p.property_id and d.reserva_id=p.reserva_id and d.currency=p.moneda and p.external_ref='deposit:'||d.id::text and p.provider='internal' and d.status='applied' and d.amount=p.monto and d.asset_key is not null))
        UNION ALL
         SELECT p.property_id,
            'pay:'::text || p.id::text,
            'payment'::text,
            p.id::text AS id,
            (p.created_at at time zone coalesce((select nullif(ps.settings->'preferences'->>'timezone','') from public.property_settings ps where ps.property_id=p.property_id),'America/Argentina/Buenos_Aires'))::date AS created_at,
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
             JOIN public.hotel_chart_accounts a ON a.property_id = p.property_id AND a.system_key =
                CASE
                    WHEN p.invoiced_before THEN 'accounts_receivable'::text
                    ELSE 'guest_advances'::text
                END
          WHERE p.net_amount > 0::numeric AND (p.source IS DISTINCT FROM 'deposit' OR EXISTS (select 1 from deposit_receipts d where d.property_id=p.property_id and d.reserva_id=p.reserva_id and d.currency=p.moneda and p.external_ref='deposit:'||d.id::text and p.provider='internal' and d.status='applied' and d.amount=p.monto and d.asset_key is not null))
        UNION ALL
         SELECT d.property_id,
            'advance-clear:'::text || d.id::text,
            'advance_clear'::text,
            d.id::text AS id,
            (COALESCE(d.issued_at,d.created_at) at time zone coalesce((select nullif(ps.settings->'preferences'->>'timezone','') from public.property_settings ps where ps.property_id=d.property_id),'America/Argentina/Buenos_Aires'))::date AS "coalesce",
            COALESCE(d.number, d.external_ref, 'Documento'::text) AS "coalesce",
            'Aplicación de anticipos previos'::text,
            a.code,
            a.name,
            d.applied_advance AS "least",
            0::numeric AS "numeric",
            d.reservation_id,
            d.currency
           FROM advance_applications d
             JOIN public.hotel_chart_accounts a ON a.property_id = d.property_id AND a.system_key = 'guest_advances'::text
          WHERE d.applied_advance > 0
        UNION ALL
         SELECT d.property_id,
            'advance-clear:'::text || d.id::text,
            'advance_clear'::text,
            d.id::text AS id,
            (COALESCE(d.issued_at,d.created_at) at time zone coalesce((select nullif(ps.settings->'preferences'->>'timezone','') from public.property_settings ps where ps.property_id=d.property_id),'America/Argentina/Buenos_Aires'))::date AS "coalesce",
            COALESCE(d.number, d.external_ref, 'Documento'::text) AS "coalesce",
            'Aplicación de anticipos a la cuenta'::text,
            a.code,
            a.name,
            0::numeric AS "numeric",
            d.applied_advance AS "least",
            d.reservation_id,
            d.currency
           FROM advance_applications d
             JOIN public.hotel_chart_accounts a ON a.property_id = d.property_id AND a.system_key = 'accounts_receivable'::text
          WHERE d.applied_advance > 0
        UNION ALL
         SELECT m.property_id,
            'cash:'::text || m.id::text,
            'cash_movement'::text,
            m.id::text AS id,
            (m.created_at at time zone coalesce((select nullif(ps.settings->'preferences'->>'timezone','') from public.property_settings ps where ps.property_id=m.property_id),'America/Argentina/Buenos_Aires'))::date AS created_at,
            COALESCE(m.reference, 'Caja'::text) AS "coalesce",
            m.concept,
            a.code,
            a.name,
            m.amount,
            0::numeric AS "numeric",
            m.reservation_id,
            m.currency
           FROM public.hotel_cash_movements m
             JOIN public.hotel_chart_accounts a ON a.property_id = m.property_id AND a.system_key =
                CASE
                    WHEN m.movement_type = 'expense'::text THEN 'operating_expense'::text
                    ELSE 'cash'::text
                END
          WHERE COALESCE(m.reference, ''::text) !~~ 'pago:%'::text
        UNION ALL
         SELECT m.property_id,
            'cash:'::text || m.id::text,
            'cash_movement'::text,
            m.id::text AS id,
            (m.created_at at time zone coalesce((select nullif(ps.settings->'preferences'->>'timezone','') from public.property_settings ps where ps.property_id=m.property_id),'America/Argentina/Buenos_Aires'))::date AS created_at,
            COALESCE(m.reference, 'Caja'::text) AS "coalesce",
            m.concept,
            a.code,
            a.name,
            0::numeric AS "numeric",
            m.amount,
            m.reservation_id,
            m.currency
           FROM public.hotel_cash_movements m
             JOIN public.hotel_chart_accounts a ON a.property_id = m.property_id AND a.system_key =
                CASE
                    WHEN m.movement_type = 'expense'::text THEN 'cash'::text
                    ELSE 'other_revenue'::text
                END
          WHERE COALESCE(m.reference, ''::text) !~~ 'pago:%'::text
        UNION ALL
         SELECT e.property_id,
            'expense:'::text || e.id::text,
            'expense'::text,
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
           FROM public.hotel_accounting_expenses e
             JOIN public.hotel_chart_accounts a ON a.property_id=e.property_id AND a.id = COALESCE(e.account_id, ( SELECT x.id
                   FROM public.hotel_chart_accounts x
                  WHERE x.property_id = e.property_id AND x.system_key = 'operating_expense'::text
                 LIMIT 1))
          WHERE e.status = 'posted'::text AND (e.amount - e.tax_amount) > 0::numeric
        UNION ALL
         SELECT e.property_id,
            'expense:'::text || e.id::text,
            'expense'::text,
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
           FROM public.hotel_accounting_expenses e
             JOIN public.hotel_chart_accounts a ON a.property_id = e.property_id AND a.system_key = 'vat_input'::text
          WHERE e.status = 'posted'::text AND e.tax_amount > 0::numeric
        UNION ALL
         SELECT e.property_id,
            'expense:'::text || e.id::text,
            'expense'::text,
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
           FROM public.hotel_accounting_expenses e
             JOIN public.hotel_chart_accounts a ON a.property_id = e.property_id AND a.system_key =
                CASE
                    WHEN lower(COALESCE(e.payment_method, ''::text)) = ANY (ARRAY['efectivo'::text, 'cash'::text]) THEN 'cash'::text
                    WHEN lower(COALESCE(e.payment_method, ''::text)) ~~ '%mercado pago%'::text OR lower(COALESCE(e.payment_method, ''::text)) ~~ '%tarjeta%'::text THEN 'wallets'::text
                    WHEN lower(COALESCE(e.payment_method, ''::text)) ~~ '%a pagar%'::text OR lower(COALESCE(e.payment_method, ''::text)) ~~ '%cuenta corriente%'::text THEN 'accounts_payable'::text
                    ELSE 'bank'::text
                END
          WHERE e.status = 'posted'::text
UNION ALL
 SELECT d.property_id,'deposit-hold:'||d.id::text,'deposit_hold',d.id::text,
 (d.held_at at time zone coalesce((select nullif(ps.settings->'preferences'->>'timezone','') from public.property_settings ps where ps.property_id=d.property_id),'America/Argentina/Buenos_Aires'))::date,
 coalesce(d.reference,'Depósito'), 'Recepción de depósito',a.code,a.name,d.amount,0::numeric,d.reserva_id,d.currency
 FROM deposit_receipts d join public.hotel_chart_accounts a on a.property_id=d.property_id and a.system_key=d.asset_key
 UNION ALL
 SELECT d.property_id,'deposit-hold:'||d.id::text,'deposit_hold',d.id::text,
 (d.held_at at time zone coalesce((select nullif(ps.settings->'preferences'->>'timezone','') from public.property_settings ps where ps.property_id=d.property_id),'America/Argentina/Buenos_Aires'))::date,
 coalesce(d.reference,'Depósito'), 'Depósito retenido',a.code,a.name,0::numeric,d.amount,d.reserva_id,d.currency
 FROM deposit_receipts d join public.hotel_chart_accounts a on a.property_id=d.property_id and a.system_key='guest_advances' where d.asset_key is not null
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
   FROM ledger;
revoke all on private.hl_night_audit_canonical_source from public,anon,authenticated,service_role;
