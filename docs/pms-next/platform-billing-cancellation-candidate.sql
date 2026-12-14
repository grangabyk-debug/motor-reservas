-- Only audit columns; no existing contract or payment updates.
begin;
alter table public.hl_platform_billing_orders add column cancel_requested_at timestamptz,add column cancel_requested_by uuid;
alter table public.hl_platform_billing_orders add constraint hl_platform_cancel_consent_complete check((cancel_requested_at is null)=(cancel_requested_by is null));
commit;
