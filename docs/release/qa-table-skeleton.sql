-- QA structural baseline, no data, defaults, keys, policies or functions.
-- Never apply to hosted databases. Disposable PostgreSQL only.
create schema if not exists private;
create table private.hl_channel_dispatch_secrets (name text not null, secret_value text not null, created_at timestamp with time zone not null);


create table private.hl_folio_item_assignments (item_id uuid not null, property_id uuid not null, reservation_id bigint not null, folio_id uuid not null, assignment_source text not null, assigned_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);


create table public.alojamientos (id bigint not null, nombre text not null, tipo text, direccion text, ciudad text, telefono text, email text, created_at timestamp with time zone, user_id uuid, property_id uuid not null);
alter table public."alojamientos" enable row level security;

create table public.bloqueos (id bigint not null, user_id uuid not null, habitacion_id bigint not null, fecha_desde date not null, fecha_hasta date not null, motivo text, created_at timestamp with time zone not null, detalle text, property_id uuid not null, block_group uuid not null, maintenance_ticket_id uuid);
alter table public."bloqueos" enable row level security;

create table public.habitaciones (id bigint not null, alojamiento_id bigint, nombre text not null, tipo text, capacidad integer, precio numeric, activa boolean, created_at timestamp with time zone, user_id uuid, estado text not null, property_id uuid not null, cochera_precio numeric(12,2) not null, early_checkin_tipo text not null, early_checkin_valor numeric(12,2) not null, late_checkout_tipo text not null, late_checkout_valor numeric(12,2) not null, floor_id uuid, sort_order integer not null, descripcion text, housekeeping_zone text, online_bookable boolean not null, room_type_id uuid, color text, bed_configuration text);
alter table public."habitaciones" enable row level security;

create table public.hotel_access_events (id uuid not null, property_id uuid not null, reservation_id bigint, grant_id uuid, access_point_id uuid, event_type text not null, result text not null, source text not null, actor_id uuid, details jsonb not null, created_at timestamp with time zone not null);
alter table public."hotel_access_events" enable row level security;

create table public.hotel_access_grants (id uuid not null, property_id uuid not null, reservation_id bigint not null, primary_point_id uuid not null, pin_code text not null, status text not null, generation_mode text not null, valid_from timestamp with time zone not null, valid_until timestamp with time zone not null, conditions_snapshot jsonb not null, guest_token_hash bytea, guest_token_created_at timestamp with time zone, created_by uuid, activated_at timestamp with time zone, revoked_at timestamp with time zone, revoke_reason text, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_access_grants" enable row level security;

create table public.hotel_access_links (id uuid not null, property_id uuid not null, source_point_id uuid not null, inherited_point_id uuid not null, sequence integer not null, active boolean not null, created_at timestamp with time zone not null);
alter table public."hotel_access_links" enable row level security;

create table public.hotel_access_points (id uuid not null, property_id uuid not null, room_id bigint, name text not null, kind text not null, visibility text not null, zone text, provider text not null, provider_ref text, connection_status text not null, pin_enabled boolean not null, remote_open_enabled boolean not null, linked_service_kind text, active boolean not null, metadata jsonb not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_access_points" enable row level security;

create table public.hotel_access_policies (property_id uuid not null, enabled boolean not null, require_full_payment boolean not null, require_checkin boolean not null, require_room_ready boolean not null, require_arrival_time boolean not null, allow_assisted_override boolean not null, pin_length smallint not null, timezone text not null, arrival_lead_minutes integer not null, checkout_grace_minutes integer not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_access_policies" enable row level security;

create table public.hotel_accounting_expenses (id uuid not null, property_id uuid not null, occurred_on date not null, supplier_name text, supplier_tax_id text, concept text not null, category text not null, account_id uuid, amount numeric(14,2) not null, tax_amount numeric(14,2) not null, currency text not null, payment_method text not null, document_number text, reference text, status text not null, notes text, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_accounting_expenses" enable row level security;

create table public.hotel_accounting_exports (id uuid not null, property_id uuid not null, period_start date not null, period_end date not null, target text not null, format text not null, rows_count integer not null, file_name text, status text not null, metadata jsonb not null, created_by uuid, created_at timestamp with time zone not null);
alter table public."hotel_accounting_exports" enable row level security;

create table public.hotel_accounting_periods (id uuid not null, property_id uuid not null, period_year integer not null, period_month integer not null, status text not null, notes text, closed_at timestamp with time zone, closed_by uuid, reopened_at timestamp with time zone, reopened_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_accounting_periods" enable row level security;

create table public.hotel_ai_action_requests (id uuid not null, property_id uuid not null, requested_by uuid not null, action_type text not null, status text not null, payload jsonb not null, source text not null, target_type text, target_id text, execution_result jsonb not null, approved_by uuid, approved_at timestamp with time zone, executed_by uuid, executed_at timestamp with time zone, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_ai_action_requests" enable row level security;

create table public.hotel_analytics_daily_snapshots (id bigint not null, property_id uuid not null, captured_on date not null, stay_date date not null, currency text not null, sellable_rooms integer not null, rooms_on_books integer not null, reservations_on_books integer not null, room_revenue_on_books numeric not null, total_revenue_on_books numeric not null, occupancy_on_books numeric not null, adr_on_books numeric not null, revpar_on_books numeric not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_analytics_daily_snapshots" enable row level security;

create table public.hotel_api_keys (id uuid not null, property_id uuid not null, name text not null, key_prefix text not null, key_hash text not null, scopes text[] not null, status text not null, rate_limit_per_min integer not null, expires_at timestamp with time zone, last_used_at timestamp with time zone, created_by uuid, created_at timestamp with time zone not null, revoked_at timestamp with time zone);
alter table public."hotel_api_keys" enable row level security;

create table public.hotel_api_request_logs (id bigint not null, property_id uuid not null, api_key_id uuid, method text not null, path text not null, status_code integer not null, duration_ms integer, ip text, created_at timestamp with time zone not null);
alter table public."hotel_api_request_logs" enable row level security;

create table public.hotel_arca_credentials (property_id uuid not null, private_key_secret_id uuid, certificate_secret_id uuid, csr_pem text, certificate_subject text, certificate_expires_at timestamp with time zone, updated_at timestamp with time zone not null);
alter table public."hotel_arca_credentials" enable row level security;

create table public.hotel_arca_invoice_requests (id uuid not null, property_id uuid not null, request_id text not null, reservation_id bigint, finance_document_id uuid, receipt_type integer not null, point_of_sale integer not null, currency text not null, amount numeric not null, net_amount numeric not null, vat_amount numeric not null, exempt_amount numeric not null, recipient_doc_type integer not null, recipient_doc_number text not null, recipient_iva_condition_id integer, status text not null, receipt_number bigint, cae text, cae_expiration date, request_payload jsonb not null, response jsonb, error text, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_arca_invoice_requests" enable row level security;

create table public.hotel_arca_settings (property_id uuid not null, enabled boolean not null, environment text not null, tax_id text not null, legal_name text, trade_name text, fiscal_address text, issuer_iva_condition text not null, point_of_sale integer not null, default_receipt_type integer not null, credential_slot text not null, prices_include_vat boolean not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, gross_income_number text, gross_income_condition text not null, activity_start_date date, invoice_a_variant text not null);
alter table public."hotel_arca_settings" enable row level security;

create table public.hotel_arca_wsaa_cache (property_id uuid not null, service text not null, token text not null, sign text not null, expires_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_arca_wsaa_cache" enable row level security;

create table public.hotel_automation_events (id uuid not null, property_id uuid not null, automation_id uuid, event_type text not null, message text not null, reservation_id bigint, room_id bigint, status text not null, dedupe_key text, created_at timestamp with time zone not null, resolved_at timestamp with time zone);
alter table public."hotel_automation_events" enable row level security;

create table public.hotel_automations (id uuid not null, property_id uuid not null, name text not null, trigger_text text not null, action_text text not null, enabled boolean not null, runs integer not null, created_by uuid not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, trigger_code text, action_code text, config jsonb not null, last_run_at timestamp with time zone);
alter table public."hotel_automations" enable row level security;

create table public.hotel_booking_engines (id uuid not null, property_id uuid not null, slug text not null, enabled boolean not null, display_name text, currency text not null, primary_color text not null, accent_color text not null, logo_url text, hero_url text, booking_message text, confirmation_message text, contact_phone text, contact_email text, allowed_origins text[] not null, min_advance_days integer not null, max_advance_days integer not null, min_nights integer not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, template text not null, cancellation_policy text, terms_url text, privacy_url text, payment_mode text not null, deposit_percent numeric(5,2) not null, room_type_rules jsonb not null, gallery jsonb not null, seo_title text, seo_description text, allow_self_cancel boolean not null, self_cancel_cutoff_hours integer not null);
alter table public."hotel_booking_engines" enable row level security;

create table public.hotel_cancellation_policies (id uuid not null, property_id uuid not null, code text not null, name text not null, description text, policy_type text not null, language text not null, currency text not null, cancellation_rules jsonb not null, no_show_rule jsonb not null, early_checkout_rule jsonb not null, prepayment_required boolean not null, prepayment_percent numeric(7,2) not null, active boolean not null, is_default boolean not null, created_by uuid, updated_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, visible_in_booking_engine boolean not null);
alter table public."hotel_cancellation_policies" enable row level security;

create table public.hotel_cash_movements (id uuid not null, property_id uuid not null, session_id uuid, reservation_id bigint, movement_type text not null, method text, amount numeric(14,2) not null, currency text not null, concept text not null, reference text, created_by uuid, created_at timestamp with time zone not null);
alter table public."hotel_cash_movements" enable row level security;

create table public.hotel_cash_sessions (id uuid not null, property_id uuid not null, opened_by uuid, closed_by uuid, opened_at timestamp with time zone not null, closed_at timestamp with time zone, opening_amount numeric(14,2) not null, closing_amount numeric(14,2), expected_amount numeric(14,2), status text not null, notes text, opening_amount_usd numeric not null, closing_amount_usd numeric, expected_amount_usd numeric);
alter table public."hotel_cash_sessions" enable row level security;

create table public.hotel_channel_actions (id uuid not null, property_id uuid not null, connection_id uuid not null, reservation_id bigint, booking_state_id uuid, booking_id text not null, ota_reservation_code text, action_type text not null, payload jsonb not null, status text not null, attempts integer not null, next_retry_at timestamp with time zone, last_error text, response jsonb, created_by uuid, created_at timestamp with time zone not null, sent_at timestamp with time zone, updated_at timestamp with time zone not null);
alter table public."hotel_channel_actions" enable row level security;

create table public.hotel_channel_booking_rooms (id uuid not null, booking_state_id uuid not null, room_index integer not null, ota_unique_id text, external_room_type_id text, external_rate_plan_id text, local_room_type_id uuid, local_room_type text, local_room_id bigint, arrival_date date, departure_date date, guests integer not null, nightly_rate numeric, lodging_amount numeric, assignment_status text not null, safe_metadata jsonb not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_channel_booking_rooms" enable row level security;

create table public.hotel_channel_booking_state (id uuid not null, property_id uuid not null, connection_id uuid not null, reservation_id bigint, booking_id text, ota_reservation_code text, channel_code text not null, ota_name text, payment_collect text, payment_type text, ota_commission numeric, currency text, room_count integer not null, assignment_status text not null, overbooked boolean not null, last_revision_id text, last_revision_status text, conflict_state text, virtual_card_present boolean not null, refund_review_required boolean not null, safe_metadata jsonb not null, no_show_reported_at timestamp with time zone, invalid_card_reported_at timestamp with time zone, cancel_invalid_card_reported_at timestamp with time zone, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_channel_booking_state" enable row level security;

create table public.hotel_channel_connections (id uuid not null, property_id uuid not null, provider text not null, status text not null, mode text not null, account_ref text, mapping jsonb not null, last_sync_at timestamp with time zone, last_error text, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, transport text not null, adapter text, external_property_id text, credential_secret_id uuid, sync_cursor text, diagnostics jsonb not null);
alter table public."hotel_channel_connections" enable row level security;

create table public.hotel_channel_costs (id uuid not null, property_id uuid not null, channel_name text not null, currency text not null, commission_percent numeric(7,4) not null, fixed_fee_per_reservation numeric not null, notes text, active boolean not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_channel_costs" enable row level security;

create table public.hotel_channel_hub_mappings (id uuid not null, property_id uuid not null, hub_id uuid not null, entity_type text not null, local_key text not null, external_id text not null, metadata jsonb not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_channel_hub_mappings" enable row level security;

create table public.hotel_channel_hubs (id uuid not null, property_id uuid not null, provider text not null, mode text not null, status text not null, external_property_id text, external_group_id text, allowed_channels text[] not null, diagnostics jsonb not null, last_sync_at timestamp with time zone, last_error text, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_channel_hubs" enable row level security;

create table public.hotel_channel_inbox (id uuid not null, property_id uuid not null, connection_id uuid not null, provider_event_id text not null, event_type text not null, external_reservation_id text, channel_code text, payload jsonb not null, status text not null, reservation_id bigint, error text, received_at timestamp with time zone not null, processed_at timestamp with time zone);
alter table public."hotel_channel_inbox" enable row level security;

create table public.hotel_channel_mappings (id uuid not null, property_id uuid not null, connection_id uuid not null, mapping_type text not null, local_key text not null, channel_code text not null, external_id text not null, metadata jsonb not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_channel_mappings" enable row level security;

create table public.hotel_channel_outbox (id uuid not null, property_id uuid not null, connection_id uuid not null, event_type text not null, reason text, date_from date not null, date_to date not null, payload jsonb not null, status text not null, attempts integer not null, next_retry_at timestamp with time zone, last_error text, response jsonb, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, sent_at timestamp with time zone);
alter table public."hotel_channel_outbox" enable row level security;

create table public.hotel_channel_rate_overrides (id uuid not null, property_id uuid not null, connection_id uuid not null, channel_code text not null, room_type text not null, stay_date date not null, price_mode text not null, price_value numeric(14,2), min_stay integer, max_stay integer, stop_sell boolean, closed_to_arrival boolean, closed_to_departure boolean, notes text, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_channel_rate_overrides" enable row level security;

create table public.hotel_channel_sync_runs (id uuid not null, property_id uuid not null, connection_id uuid not null, direction text not null, kind text not null, status text not null, item_count integer not null, summary text, detail jsonb not null, started_at timestamp with time zone not null, finished_at timestamp with time zone);
alter table public."hotel_channel_sync_runs" enable row level security;

create table public.hotel_charge_catalog (id uuid not null, property_id uuid not null, name text not null, category text not null, amount numeric not null, charge_mode text not null, active boolean not null, sort_order integer not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_charge_catalog" enable row level security;

create table public.hotel_chart_accounts (id uuid not null, property_id uuid not null, code text not null, name text not null, kind text not null, system_key text, active boolean not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_chart_accounts" enable row level security;

create table public.hotel_crm_opportunities (id uuid not null, property_id uuid not null, guest_profile_id uuid, stage text not null, priority text not null, name text not null, email text, phone text, source_channel text not null, desired_check_in date, desired_check_out date, adults integer not null, children integer not null, rooms_count integer not null, preferred_room_type text, alternative_room_types text[] not null, flexible_dates boolean not null, flexibility_days integer not null, max_budget numeric, currency text not null, waitlist_until date, next_follow_up_at timestamp with time zone, follow_up_channel text, last_contacted_at timestamp with time zone, quote_id uuid, reservation_id bigint, assigned_to uuid, notes text, lost_reason text, metadata jsonb not null, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_crm_opportunities" enable row level security;

create table public.hotel_crm_opportunity_activities (id uuid not null, property_id uuid not null, opportunity_id uuid not null, activity_type text not null, channel text, summary text not null, metadata jsonb not null, occurred_at timestamp with time zone not null, created_by uuid, created_at timestamp with time zone not null);
alter table public."hotel_crm_opportunity_activities" enable row level security;

create table public.hotel_deposits (id uuid not null, property_id uuid not null, reserva_id bigint not null, amount numeric(14,2) not null, currency text not null, status text not null, method text not null, reference text, notes text, held_at timestamp with time zone not null, applied_at timestamp with time zone, refunded_at timestamp with time zone, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, released_at timestamp with time zone);
alter table public."hotel_deposits" enable row level security;

create table public.hotel_derived_notification_reads (property_id uuid not null, user_id uuid not null, item_id text not null, read_at timestamp with time zone not null);
alter table public."hotel_derived_notification_reads" enable row level security;

create table public.hotel_distribution_calendar (id uuid not null, property_id uuid not null, room_type text not null, stay_date date not null, base_price numeric(14,2), min_stay integer not null, max_stay integer not null, stop_sell boolean not null, closed_to_arrival boolean not null, closed_to_departure boolean not null, notes text, updated_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_distribution_calendar" enable row level security;

create table public.hotel_feature_entitlements (id uuid not null, property_id uuid not null, feature_code text not null, enabled boolean not null, source text not null, metadata jsonb not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_feature_entitlements" enable row level security;

create table public.hotel_finance_documents (id uuid not null, property_id uuid not null, reservation_id bigint, group_id uuid, partner_id uuid, document_type text not null, number text, status text not null, currency text not null, subtotal numeric(14,2) not null, tax numeric(14,2) not null, total numeric(14,2) not null, balance numeric(14,2) not null, billing_to jsonb not null, items jsonb not null, issued_at timestamp with time zone, due_at date, external_ref text, notes text, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, folio_id uuid, payment_id bigint, folio_item_ids uuid[] not null, billing_mode text not null, related_document_id uuid, adjustment_reason text);
alter table public."hotel_finance_documents" enable row level security;

create table public.hotel_floors (id uuid not null, property_id uuid not null, name text not null, sort_order integer not null, active boolean not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_floors" enable row level security;

create table public.hotel_folio_item_payment_allocations (id uuid not null, property_id uuid not null, reservation_id bigint not null, folio_id uuid not null, folio_item_id uuid not null, payment_id bigint not null, amount numeric(14,2) not null, currency text not null, source text not null, created_by uuid, created_at timestamp with time zone not null);
alter table public."hotel_folio_item_payment_allocations" enable row level security;

create table public.hotel_folio_items (id uuid not null, property_id uuid not null, folio_id uuid not null, reservation_id bigint not null, room_id bigint, source_type text not null, source_key text, description text not null, detail text, service_date date not null, quantity numeric not null, unit_price numeric not null, discount numeric not null, tax_rate numeric not null, tax numeric not null, subtotal numeric not null, total numeric not null, currency text not null, status text not null, invoice_document_id uuid, metadata jsonb not null, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_folio_items" enable row level security;

create table public.hotel_folio_payment_allocations (id uuid not null, property_id uuid not null, reservation_id bigint not null, folio_id uuid not null, payment_id bigint not null, amount numeric not null, currency text not null, source text not null, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_folio_payment_allocations" enable row level security;

create table public.hotel_folios (id uuid not null, property_id uuid not null, reservation_id bigint not null, room_id bigint, folio_type text not null, label text not null, payer_type text not null, payer_name text, currency text not null, status text not null, is_primary boolean not null, notes text, sort_order integer not null, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_folios" enable row level security;

create table public.hotel_group_inventory_blocks (id uuid not null, property_id uuid not null, group_id uuid not null, room_type text not null, quantity integer not null, arrival_date date not null, departure_date date not null, status text not null, release_date date, notes text, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_group_inventory_blocks" enable row level security;

create table public.hotel_group_quote_lines (id uuid not null, property_id uuid not null, quote_id uuid not null, category text not null, description text not null, quantity numeric(12,2) not null, unit_price numeric(14,2) not null, total numeric(14,2) not null, sort_order integer not null, metadata jsonb not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_group_quote_lines" enable row level security;

create table public.hotel_group_quotes (id uuid not null, property_id uuid not null, group_id uuid not null, version integer not null, quote_number text, status text not null, valid_until date, currency text not null, accommodation_total numeric(14,2) not null, food_total numeric(14,2) not null, extras_total numeric(14,2) not null, taxes_total numeric(14,2) not null, discount_total numeric(14,2) not null, total numeric(14,2) not null, deposit_percent numeric(7,2) not null, deposit_due_date date, terms text, internal_notes text, sent_at timestamp with time zone, accepted_at timestamp with time zone, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, follow_up_at timestamp with time zone, follow_up_channel text, follow_up_status text not null, follow_up_note text, last_contacted_at timestamp with time zone);
alter table public."hotel_group_quotes" enable row level security;

create table public.hotel_group_rooming (id uuid not null, property_id uuid not null, group_id uuid not null, reservation_id bigint, room_id bigint, guest_name text not null, document text, email text, phone text, role_label text, arrival_date date, departure_date date, status text not null, notes text, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_group_rooming" enable row level security;

create table public.hotel_groups (id uuid not null, property_id uuid not null, partner_id uuid, name text not null, code text, kind text not null, status text not null, arrival_date date, departure_date date, contact_name text, contact_email text, contact_phone text, room_block integer not null, billing_mode text not null, notes text, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, event_type text not null, estimated_pax integer not null, coordinator_name text, coordinator_email text, coordinator_phone text, meal_plan text, release_date date, sales_stage text not null, priority text not null, department_notes jsonb not null, budget_currency text not null, budget_total numeric(14,2) not null);
alter table public."hotel_groups" enable row level security;

create table public.hotel_guarantee_access_events (id uuid not null, property_id uuid not null, reservation_id bigint not null, guarantee_id uuid not null, action text not null, actor_user_id uuid, metadata jsonb not null, created_at timestamp with time zone not null);
alter table public."hotel_guarantee_access_events" enable row level security;

create table public.hotel_guarantee_events (id uuid not null, guarantee_id uuid not null, property_id uuid not null, reserva_id bigint not null, event_type text not null, amount numeric(14,2), currency text, provider_ref text, detail jsonb not null, created_by uuid, created_at timestamp with time zone not null);
alter table public."hotel_guarantee_events" enable row level security;

create table public.hotel_guarantees (id uuid not null, property_id uuid not null, reserva_id bigint not null, provider text not null, guarantee_type text not null, status text not null, customer_id text, card_id text, payment_method_id text, issuer_id text, card_brand text, last_four text, expiration_month integer, expiration_year integer, authorized_payment_id text, authorized_amount numeric(14,2) not null, captured_amount numeric(14,2) not null, currency text not null, authorization_expires_at timestamp with time zone, consent_accepted_at timestamp with time zone, consent_version text, consent_note text, metadata jsonb not null, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, cardholder_name text, source_channel text, source_reference text, secure_reference text, reveal_count integer not null, reveal_window_started_at timestamp with time zone, last_revealed_at timestamp with time zone, secure_access_expires_at timestamp with time zone, purge_at timestamp with time zone, deleted_at timestamp with time zone);
alter table public."hotel_guarantees" enable row level security;

create table public.hotel_guest_feedback (id uuid not null, property_id uuid not null, reservation_id bigint not null, portal_id uuid not null, score smallint not null, comment text, phase text not null, status text not null, guest_request_id uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_guest_feedback" enable row level security;

create table public.hotel_guest_guides (id uuid not null, property_id uuid not null, slug text not null, enabled boolean not null, title text, subtitle text, welcome_message text, accent_color text not null, cover_url text, wifi_name text, wifi_password text, contact_phone text, contact_whatsapp text, checkin_time text, checkout_time text, sections jsonb not null, house_rules jsonb not null, useful_links jsonb not null, published_at timestamp with time zone, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, show_account boolean not null, show_wifi boolean not null, show_guide boolean not null, show_nearby boolean not null, show_requests boolean not null, show_contact boolean not null, enabled_actions jsonb not null, languages text[] not null, default_language text not null, portal_title text, nearby_places jsonb not null, translations jsonb not null, logo_url text, cover_image_url text, nearby_config jsonb not null, room_service_config jsonb not null, feedback_config jsonb not null, guest_ai_config jsonb not null);
alter table public."hotel_guest_guides" enable row level security;

create table public.hotel_guest_phrase_memory (id uuid not null, property_id uuid not null, phrase text not null, intent text not null, examples integer not null, confirmed integer not null, confidence numeric(5,4) not null, last_seen_at timestamp with time zone not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_guest_phrase_memory" enable row level security;

create table public.hotel_guest_portal_events (id uuid not null, property_id uuid not null, reservation_id bigint not null, portal_id uuid not null, event_type text not null, meta jsonb not null, created_at timestamp with time zone not null);
alter table public."hotel_guest_portal_events" enable row level security;

create table public.hotel_guest_poststay_feedback (id uuid not null, property_id uuid not null, reservation_id bigint not null, poststay_link_id uuid not null, score smallint not null, comment text, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_guest_poststay_feedback" enable row level security;

create table public.hotel_guest_poststay_links (id uuid not null, property_id uuid not null, reservation_id bigint not null, token_hash text not null, valid_until timestamp with time zone not null, revoked_at timestamp with time zone, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_guest_poststay_links" enable row level security;

create table public.hotel_guest_profiles (id uuid not null, property_id uuid not null, canonical_key text not null, full_name text not null, email text, phone text, document_type text, document_number text, birth_date date, nationality text, language text, address text, city text, province text, country text, preferences jsonb not null, tags text[] not null, vip_level text not null, status text not null, notes text, last_stay_at date, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, sex text, marital_status text, cuil text, postal_code text, occupation text, travel_reason text, document_front_path text, document_back_path text, merged_into_id uuid, merged_at timestamp with time zone, merged_by uuid, merge_snapshot jsonb);
alter table public."hotel_guest_profiles" enable row level security;

create table public.hotel_guest_requests (id uuid not null, property_id uuid not null, reservation_id bigint, room_id bigint, title text not null, detail text, status text not null, priority text not null, assigned_to uuid, requested_by text not null, due_at timestamp with time zone, created_by uuid, resolved_at timestamp with time zone, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, department text not null, assigned_area text not null);
alter table public."hotel_guest_requests" enable row level security;

create table public.hotel_guest_stay_portal_requests (id uuid not null, portal_id uuid not null, property_id uuid not null, reservation_id bigint not null, room_id bigint, guest_request_id uuid not null, kind text not null, created_at timestamp with time zone not null, decision text, requested_time text, decided_at timestamp with time zone, decided_by uuid);
alter table public."hotel_guest_stay_portal_requests" enable row level security;

create table public.hotel_guest_stay_portals (id uuid not null, property_id uuid not null, reservation_id bigint not null, token_hash text not null, valid_from timestamp with time zone not null, valid_until timestamp with time zone not null, revoked_at timestamp with time zone, created_by uuid, last_opened_at timestamp with time zone, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_guest_stay_portals" enable row level security;

create table public.hotel_guest_tag_catalog (id uuid not null, property_id uuid not null, label text not null, color text not null, sort_order integer not null, active boolean not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_guest_tag_catalog" enable row level security;

create table public.hotel_housekeeping_assignment_rules (id uuid not null, property_id uuid not null, scope_type text not null, scope_value text, assignee_id uuid not null, label text, priority integer not null, active boolean not null, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_housekeeping_assignment_rules" enable row level security;

create table public.hotel_housekeeping_checklist_catalog (id uuid not null, property_id uuid not null, label text not null, required boolean not null, transition text not null, sort_order integer not null, active boolean not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_housekeeping_checklist_catalog" enable row level security;

create table public.hotel_housekeeping_history (id uuid not null, property_id uuid not null, room_id bigint not null, reservation_id bigint, task_id uuid, from_status text, to_status text not null, source text not null, note text, metadata jsonb not null, actor_id uuid, created_at timestamp with time zone not null);
alter table public."hotel_housekeeping_history" enable row level security;

create table public.hotel_housekeeping_room_reports (id uuid not null, property_id uuid not null, room_id bigint not null, reservation_id bigint, kind text not null, title text not null, detail text, priority text not null, status text not null, created_by uuid, resolved_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, resolved_at timestamp with time zone);
alter table public."hotel_housekeeping_room_reports" enable row level security;

create table public.hotel_housekeeping_schedules (id uuid not null, property_id uuid not null, reservation_id bigint not null, mode text not null, every_n_nights integer not null, weekdays smallint[] not null, last_cleaning_date date, next_cleaning_date date, active boolean not null, notes text, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_housekeeping_schedules" enable row level security;

create table public.hotel_housekeeping_tasks (id uuid not null, property_id uuid not null, room_id bigint, reservation_id bigint, task_type text not null, priority text not null, status text not null, assigned_to uuid, scheduled_for timestamp with time zone, started_at timestamp with time zone, completed_at timestamp with time zone, checklist jsonb not null, minibar jsonb not null, linen jsonb not null, notes text, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_housekeeping_tasks" enable row level security;

create table public.hotel_import_batches (id uuid not null, property_id uuid not null, entity_type text not null, source_system text, file_name text, mapping jsonb not null, status text not null, stats jsonb not null, created_by uuid, validated_at timestamp with time zone, imported_at timestamp with time zone, imported_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_import_batches" enable row level security;

create table public.hotel_import_rows (id bigint not null, batch_id uuid not null, property_id uuid not null, row_number integer not null, raw_data jsonb not null, normalized_data jsonb not null, validation jsonb not null, row_hash text, import_status text not null, imported_reservation_id bigint, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_import_rows" enable row level security;

create table public.hotel_key_issues (id uuid not null, property_id uuid not null, reserva_id bigint, habitacion_id bigint, issued_by uuid, guest_name text, encoder_provider text, encoder_ref text, key_count integer not null, valid_from timestamp with time zone, valid_until timestamp with time zone, status text not null, message text, created_at timestamp with time zone not null, revoked_at timestamp with time zone);
alter table public."hotel_key_issues" enable row level security;

create table public.hotel_luggage_items (id uuid not null, property_id uuid not null, reservation_id bigint, code text not null, guest_name text, email text, item_count integer not null, description text, storage_location text, status text not null, stored_at timestamp with time zone not null, expected_pickup_at timestamp with time zone, delivered_at timestamp with time zone, notes text, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_luggage_items" enable row level security;

create table public.hotel_maintenance_assets (id uuid not null, property_id uuid not null, room_id bigint, name text not null, category text not null, brand text, model text, serial_number text, location text, status text not null, purchase_date date, warranty_until date, expected_life_months integer, notes text, metadata jsonb not null, active boolean not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_maintenance_assets" enable row level security;

create table public.hotel_maintenance_events (id bigint not null, property_id uuid not null, ticket_id uuid not null, event_type text not null, from_status text, to_status text, note text, labor_cost numeric not null, material_cost numeric not null, external_cost numeric not null, parts jsonb not null, created_by uuid, created_at timestamp with time zone not null);
alter table public."hotel_maintenance_events" enable row level security;

create table public.hotel_maintenance_plans (id uuid not null, property_id uuid not null, asset_id uuid, room_id bigint, title text not null, description text, frequency_unit text not null, frequency_value integer not null, next_due_date date not null, last_completed_at timestamp with time zone, priority text not null, assigned_to uuid, vendor_id uuid, estimated_minutes integer, checklist jsonb not null, active boolean not null, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_maintenance_plans" enable row level security;

create table public.hotel_maintenance_tickets (id uuid not null, property_id uuid not null, room_id bigint, resource_id uuid, title text not null, description text, priority text not null, status text not null, assigned_to uuid, reported_by uuid, due_at timestamp with time zone, started_at timestamp with time zone, completed_at timestamp with time zone, cost numeric(14,2) not null, photos jsonb not null, notes text, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, reservation_id bigint, asset_id uuid, vendor_id uuid, source text not null, waiting_reason text, resolution_note text, verified_at timestamp with time zone, verified_by uuid, labor_cost numeric not null, material_cost numeric not null, external_cost numeric not null, parts jsonb not null, checklist jsonb not null, blocks_inventory boolean not null, estimated_minutes integer, recurrence_plan_id uuid);
alter table public."hotel_maintenance_tickets" enable row level security;

create table public.hotel_maintenance_vendors (id uuid not null, property_id uuid not null, name text not null, service_type text, contact_name text, phone text, email text, notes text, active boolean not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_maintenance_vendors" enable row level security;

create table public.hotel_message_templates (id uuid not null, property_id uuid not null, code text not null, name text not null, channel text not null, subject text, body text not null, enabled boolean not null, sort_order integer not null, is_system boolean not null, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_message_templates" enable row level security;

create table public.hotel_module_catalog (module_code text not null, label text not null, description text, category text not null, base_required boolean not null, active boolean not null, sort_order integer not null, metadata jsonb not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_module_catalog" enable row level security;

create table public.hotel_no_show_history (id uuid not null, property_id uuid not null, reservation_id bigint not null, action text not null, original_fecha_entrada date not null, original_fecha_salida date not null, original_noches integer, original_tarifa_noche numeric(14,2), original_precio_total numeric(14,2), currency text not null, release_date date, penalty_amount numeric(14,2) not null, penalty_status text not null, had_guarantee boolean not null, guarantee_id uuid, note text, snapshot jsonb not null, created_by uuid, created_at timestamp with time zone not null, scope text not null, room_id bigint);
alter table public."hotel_no_show_history" enable row level security;

create table public.hotel_notification_reads (notification_id uuid not null, user_id uuid not null, read_at timestamp with time zone not null);
alter table public."hotel_notification_reads" enable row level security;

create table public.hotel_olivia_memory (id uuid not null, property_id uuid not null, memory_type text not null, phrase_key text not null, example_text text not null, meaning text not null, action_type text not null, assigned_area text, payload_template jsonb not null, confidence numeric(4,3) not null, positive_count integer not null, negative_count integer not null, is_active boolean not null, learned_from_action uuid, created_by uuid, updated_by uuid, last_seen_at timestamp with time zone not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_olivia_memory" enable row level security;

create table public.hotel_onboarding_projects (property_id uuid not null, source_system text, source_system_version text, target_go_live date, status text not null, migration_mode text not null, responsibles jsonb not null, data_scope jsonb not null, checklist jsonb not null, blockers jsonb not null, notes text, started_at timestamp with time zone not null, went_live_at timestamp with time zone, created_by uuid, updated_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_onboarding_projects" enable row level security;

create table public.hotel_operation_events (id uuid not null, property_id uuid not null, item_type text not null, item_id uuid not null, action text not null, actor_id uuid, note text, metadata jsonb not null, created_at timestamp with time zone not null);
alter table public."hotel_operation_events" enable row level security;

create table public.hotel_operational_events (id uuid not null, property_id uuid not null, entity_type text not null, entity_id uuid not null, event_type text not null, from_status text, to_status text, actor_id uuid, metadata jsonb not null, created_at timestamp with time zone not null);
alter table public."hotel_operational_events" enable row level security;

create table public.hotel_operational_notifications (id uuid not null, property_id uuid not null, connection_id uuid, source_event_id text not null, event_type text not null, channel_code text, provider_name text not null, reservation_id bigint, title text not null, detail text not null, metadata jsonb not null, created_at timestamp with time zone not null);
alter table public."hotel_operational_notifications" enable row level security;

create table public.hotel_os_settings (property_id uuid not null, hotel_name text not null, city text, motto text not null, welcome_message text not null, theme text not null, logo_data_url text, updated_at timestamp with time zone not null, operational_settings jsonb not null);
alter table public."hotel_os_settings" enable row level security;

create table public.hotel_ota_prepayments (id uuid not null, property_id uuid not null, reserva_id bigint not null, channel text not null, external_ref text not null, amount numeric(14,2) not null, currency text not null, status text not null, raw_payload jsonb not null, reported_at timestamp with time zone not null, converted_at timestamp with time zone, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_ota_prepayments" enable row level security;

create table public.hotel_packages (id uuid not null, property_id uuid not null, name text not null, code text, description text, room_type text, meal_plan text, min_nights integer not null, valid_from date, valid_to date, pricing_mode text not null, price numeric not null, currency text not null, included_items jsonb not null, active boolean not null, sort_order integer not null, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_packages" enable row level security;

create table public.hotel_partners (id uuid not null, property_id uuid not null, kind text not null, name text not null, tax_id text, contact_name text, email text, phone text, commission_percent numeric(6,2) not null, credit_limit numeric(14,2) not null, billing_terms text, negotiated_rate_label text, notes text, active boolean not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_partners" enable row level security;

create table public.hotel_payment_connections (id uuid not null, property_id uuid not null, provider text not null, external_user_id text, public_key text, access_token_encrypted text, refresh_token_encrypted text, token_expires_at timestamp with time zone, scope text, live_mode boolean not null, status text not null, metadata jsonb not null, connected_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_payment_connections" enable row level security;

create table public.hotel_payment_requests (id uuid not null, property_id uuid not null, reserva_id bigint not null, amount numeric(14,2) not null, currency text not null, status text not null, provider text not null, provider_preference_id text, provider_payment_id text, init_point text, sandbox_init_point text, payer_email text, expires_at timestamp with time zone, message text, metadata jsonb not null, created_by uuid, approved_at timestamp with time zone, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_payment_requests" enable row level security;

create table public.hotel_plan_catalog (plan_code text not null, label text not null, description text, active boolean not null, sort_order integer not null, metadata jsonb not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_plan_catalog" enable row level security;

create table public.hotel_plan_modules (plan_code text not null, module_code text not null, enabled boolean not null);
alter table public."hotel_plan_modules" enable row level security;

create table public.hotel_planning_operation_log (id uuid not null, operation_group uuid not null, property_id uuid not null, action text not null, reservation_id bigint not null, before_state jsonb not null, after_state jsonb not null, meta jsonb not null, created_by uuid, created_at timestamp with time zone not null, undone_at timestamp with time zone, undone_by uuid);
alter table public."hotel_planning_operation_log" enable row level security;

create table public.hotel_planning_restrictions (id uuid not null, property_id uuid not null, date_from date not null, date_to date not null, action text not null, nights integer, room_type text, room_ids bigint[] not null, channels text[] not null, weekdays smallint[] not null, note text, active boolean not null, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_planning_restrictions" enable row level security;

create table public.hotel_playbook_categories (id uuid not null, property_id uuid not null, name text not null, color text not null, sort_order integer not null, active boolean not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_playbook_categories" enable row level security;

create table public.hotel_playbooks (id uuid not null, property_id uuid not null, category_id uuid, title text not null, description text, audience text[] not null, trigger_text text, active boolean not null, steps jsonb not null, version integer not null, updated_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_playbooks" enable row level security;

create table public.hotel_pricelabs_connections (id uuid not null, property_id uuid not null, user_email text, status text not null, sync_enabled boolean not null, features jsonb not null, last_listing_sync_at timestamp with time zone, last_calendar_push_at timestamp with time zone, last_price_sync_at timestamp with time zone, last_reservation_sync_at timestamp with time zone, last_hook_at timestamp with time zone, last_error text, metadata jsonb not null, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_pricelabs_connections" enable row level security;

create table public.hotel_pricelabs_events (id uuid not null, property_id uuid, listing_id text, request_id text, event_kind text not null, signature_valid boolean, payload_hash text, status text not null, detail jsonb not null, received_at timestamp with time zone not null, processed_at timestamp with time zone);
alter table public."hotel_pricelabs_events" enable row level security;

create table public.hotel_pricelabs_listings (id uuid not null, property_id uuid not null, room_type_id uuid not null, listing_id text not null, status text not null, enabled boolean not null, last_calendar_at timestamp with time zone, last_reservations_at timestamp with time zone, last_price_sync_at timestamp with time zone, last_error text, metadata jsonb not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_pricelabs_listings" enable row level security;

create table public.hotel_product_feedback (id uuid not null, property_id uuid not null, created_by uuid not null, category text not null, title text not null, body text not null, status text not null, support_note text, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_product_feedback" enable row level security;

create table public.hotel_public_booking_rate_limits (engine_id uuid not null, client_key text not null, window_start timestamp with time zone not null, count integer not null);
alter table public."hotel_public_booking_rate_limits" enable row level security;

create table public.hotel_public_booking_requests (id uuid not null, engine_id uuid not null, request_key text not null, reservation_id bigint not null, created_at timestamp with time zone not null, manage_token uuid not null);
alter table public."hotel_public_booking_requests" enable row level security;

create table public.hotel_rate_calendar (id uuid not null, property_id uuid not null, habitacion_id bigint not null, stay_date date not null, price numeric, min_stay integer not null, stop_sell boolean not null, closed_to_arrival boolean not null, closed_to_departure boolean not null, notes text, updated_at timestamp with time zone not null);
alter table public."hotel_rate_calendar" enable row level security;

create table public.hotel_report_sheet_preferences (id uuid not null, property_id uuid not null, report_key text not null, settings jsonb not null, updated_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_report_sheet_preferences" enable row level security;

create table public.hotel_report_sheet_rows (property_id uuid not null, report_key text not null, report_date date not null, row_key text not null, note text not null, hidden boolean not null, updated_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, overrides jsonb not null);
alter table public."hotel_report_sheet_rows" enable row level security;

create table public.hotel_reservation_documents (id uuid not null, property_id uuid not null, reserva_id bigint not null, kind text not null, file_name text not null, storage_path text not null, mime_type text not null, original_size_bytes bigint not null, stored_size_bytes bigint not null, uploaded_by uuid, created_at timestamp with time zone not null, guest_profile_id uuid, holder_role text not null, holder_name text, passenger_index integer, metadata jsonb not null);
alter table public."hotel_reservation_documents" enable row level security;

create table public.hotel_reservation_events (id uuid not null, property_id uuid not null, reservation_id bigint not null, event_type text not null, title text not null, detail text, payload jsonb not null, actor_user_id uuid, actor_name text, created_at timestamp with time zone not null);
alter table public."hotel_reservation_events" enable row level security;

create table public.hotel_reservation_guests (id uuid not null, property_id uuid not null, reservation_id bigint not null, room_id bigint, guest_profile_id uuid, role text not null, full_name text not null, email text, phone text, document_type text, document_number text, birth_date date, sex text, marital_status text, cuil text, nationality text, address text, city text, province text, country text, postal_code text, occupation text, travel_reason text, relationship text, document_front_path text, document_back_path text, notes text, sort_order integer not null, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, checked_out_at timestamp with time zone, checked_out_by uuid, stay_from date, stay_to date, language text);
alter table public."hotel_reservation_guests" enable row level security;

create table public.hotel_reservation_messages (id uuid not null, property_id uuid not null, reservation_id bigint not null, template_id uuid, channel text not null, status text not null, recipient text, subject text, body text not null, metadata jsonb not null, created_by uuid, created_at timestamp with time zone not null);
alter table public."hotel_reservation_messages" enable row level security;

create table public.hotel_reservation_operation_discounts (id uuid not null, property_id uuid not null, reservation_id bigint not null, operation_type text not null, discount_type text not null, discount_value numeric not null, net_amount numeric not null, final_amount numeric not null, reason text, room_ids bigint[] not null, start_date date, end_date date, currency text not null, metadata jsonb not null, status text not null, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_reservation_operation_discounts" enable row level security;

create table public.hotel_resources (id uuid not null, property_id uuid not null, category text not null, name text not null, code text, capacity integer not null, status text not null, price numeric(14,2) not null, charge_mode text not null, location text, metadata jsonb not null, active boolean not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_resources" enable row level security;

create table public.hotel_revenue_recommendations (id uuid not null, property_id uuid not null, recommendation_key text not null, window_start date, window_end date, kind text not null, title text not null, rationale text, suggested_percent numeric(6,2), status text not null, metrics jsonb not null, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_revenue_recommendations" enable row level security;

create table public.hotel_role_permissions (property_id uuid not null, role text not null, permission text not null, allowed boolean not null, updated_at timestamp with time zone not null);
alter table public."hotel_role_permissions" enable row level security;

create table public.hotel_room_block_events (id uuid not null, property_id uuid not null, block_id bigint, block_group uuid, habitacion_id bigint, event_type text not null, actor_id uuid, motivo text, detalle text, fecha_desde date, fecha_hasta date, snapshot jsonb not null, created_at timestamp with time zone not null);
alter table public."hotel_room_block_events" enable row level security;

create table public.hotel_room_types (id uuid not null, property_id uuid not null, name text not null, code text, color text not null, capacity integer not null, adults integer not null, children integer not null, beds integer not null, base_price numeric not null, description text, amenities jsonb not null, active boolean not null, online_bookable boolean not null, sort_order integer not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_room_types" enable row level security;

create table public.hotel_subscription_requests (id uuid not null, property_id uuid not null, requested_by uuid not null, plan_code text not null, billing_cycle text not null, room_tier text not null, status text not null, note text, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, requested_modules text[] not null, trial_requested boolean not null, metadata jsonb not null);
alter table public."hotel_subscription_requests" enable row level security;

create table public.hotel_subscriptions (id uuid not null, property_id uuid not null, plan_code text not null, status text not null, billing_cycle text, room_tier text, room_limit integer, price_amount numeric(12,2), price_currency text not null, started_at timestamp with time zone, renews_at timestamp with time zone, external_customer_ref text, external_subscription_ref text, source text not null, metadata jsonb not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, trial_starts_at timestamp with time zone, trial_ends_at timestamp with time zone, grace_ends_at timestamp with time zone);
alter table public."hotel_subscriptions" enable row level security;

create table public.hotel_support_messages (id uuid not null, thread_id uuid not null, property_id uuid not null, sender_user_id uuid not null, sender_kind text not null, body text not null, created_at timestamp with time zone not null, read_at timestamp with time zone);
alter table public."hotel_support_messages" enable row level security;

create table public.hotel_support_threads (id uuid not null, property_id uuid not null, created_by uuid not null, subject text not null, status text not null, priority text not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, last_message_at timestamp with time zone not null);
alter table public."hotel_support_threads" enable row level security;

create table public.hotel_upsell_catalog (id uuid not null, property_id uuid not null, category text not null, name text not null, description text, price numeric(14,2) not null, charge_mode text not null, active boolean not null, available_from date, available_to date, inventory_limit integer, audience jsonb not null, sort_order integer not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_upsell_catalog" enable row level security;

create table public.hotel_user_preferences (property_id uuid not null, user_id uuid not null, preference_key text not null, value jsonb not null, updated_at timestamp with time zone not null);
alter table public."hotel_user_preferences" enable row level security;

create table public.hotel_vehicles (id uuid not null, property_id uuid not null, reservation_id bigint, plate text not null, vehicle_type text not null, brand text, model text, color text, status text not null, entered_at timestamp with time zone not null, exited_at timestamp with time zone, notes text, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_vehicles" enable row level security;

create table public.hotel_visitors (id uuid not null, property_id uuid not null, reservation_id bigint, full_name text not null, document_type text, document_number text, phone text, photo_path text, notes text, entered_at timestamp with time zone not null, exited_at timestamp with time zone, created_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_visitors" enable row level security;

create table public.hotel_vouchers (id uuid not null, property_id uuid not null, name text not null, slug text not null, language text not null, description text, image_url text, commercial_conditions text, price_mode text not null, price numeric(14,2) not null, currency text not null, tax_included boolean not null, tax_percent numeric(7,4) not null, date_mode text not null, stay_type text not null, nights integer not null, room_type text, inventory_mode text not null, inventory_quantity integer, validity_mode text not null, valid_from date, valid_to date, visibility jsonb not null, active boolean not null, sort_order integer not null, created_by uuid, updated_by uuid, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_vouchers" enable row level security;

create table public.hotel_web_checkins (id uuid not null, property_id uuid not null, reservation_id bigint not null, token_hash text not null, status text not null, expires_at timestamp with time zone not null, opened_at timestamp with time zone, completed_at timestamp with time zone, payload jsonb not null, consent_at timestamp with time zone, signature_name text, signature_data text, created_by uuid, created_at timestamp with time zone not null);
alter table public."hotel_web_checkins" enable row level security;

create table public.hotel_web_events (id bigint not null, property_id uuid not null, event_name text not null, source text not null, session_id text, metadata jsonb not null, created_at timestamp with time zone not null);
alter table public."hotel_web_events" enable row level security;

create table public.hotel_website_ai_actions (id uuid not null, property_id uuid not null, prompt text not null, summary text, changes jsonb not null, before_snapshot jsonb not null, proposal jsonb not null, status text not null, created_by uuid, created_at timestamp with time zone not null, applied_at timestamp with time zone, reverted_at timestamp with time zone);
alter table public."hotel_website_ai_actions" enable row level security;

create table public.hotel_website_revisions (id uuid not null, property_id uuid not null, version integer not null, snapshot jsonb not null, published_by uuid, created_at timestamp with time zone not null);
alter table public."hotel_website_revisions" enable row level security;

create table public.hotel_websites (property_id uuid not null, mode text not null, enabled boolean not null, custom_domain text, domain_status text not null, seo_indexable boolean not null, seo_canonical_url text, analytics_ga4_id text, analytics_gtm_id text, analytics_meta_pixel_id text, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, sections jsonb not null, published_sections jsonb not null, draft_snapshot jsonb, published_snapshot jsonb, draft_saved_at timestamp with time zone, published_at timestamp with time zone, published_version integer not null, default_language text not null, languages text[] not null, floating_booking_enabled boolean not null, floating_booking_label text not null, floating_booking_position text not null, external_platform text, domain_last_checked_at timestamp with time zone, domain_error text, domain_verification jsonb, analytics_enabled boolean not null, studio_config jsonb not null, published_studio_config jsonb not null);
alter table public."hotel_websites" enable row level security;

create table public.hotel_withdrawal_requests (id uuid not null, property_id uuid not null, reservation_id bigint, request_code text not null, consumer_name text not null, consumer_email text not null, reservation_code text, detail text, status text not null, source text not null, processed_by uuid, processed_at timestamp with time zone, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."hotel_withdrawal_requests" enable row level security;

create table public.inbox_conversations (id uuid not null, property_id uuid not null, connection_id uuid not null, channel text not null, external_thread_id text not null, external_contact_id text, contact_name text, contact_email text, contact_phone text, last_message_at timestamp with time zone, last_message_text text, unread_count integer not null, status text not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null, guest_profile_id uuid, reservation_id bigint, room_id bigint, context_link_source text, context_linked_at timestamp with time zone);
alter table public."inbox_conversations" enable row level security;

create table public.inbox_messages (id uuid not null, conversation_id uuid not null, external_message_id text, direction text not null, sender_external_id text, text text, payload jsonb not null, occurred_at timestamp with time zone not null, created_at timestamp with time zone not null);
alter table public."inbox_messages" enable row level security;

create table public.instagram_webhook_events (id bigint not null, provider text not null, object_type text, payload jsonb not null, received_at timestamp with time zone not null);
alter table public."instagram_webhook_events" enable row level security;

create table public.integration_connections (id uuid not null, property_id uuid not null, provider text not null, external_account_id text not null, external_username text, access_token text, token_expires_at timestamp with time zone, status text not null, metadata jsonb not null, created_at timestamp with time zone not null, updated_at timestamp with time zone not null);
alter table public."integration_connections" enable row level security;

create table public.pagos (id bigint not null, user_id uuid not null, reserva_id bigint not null, monto numeric(12,2) not null, metodo text not null, created_at timestamp with time zone not null, nota text, moneda text not null, property_id uuid not null, estado text not null, source text not null, provider text, external_ref text, referencia text, refunded_amount numeric(14,2) not null, updated_at timestamp with time zone not null, created_by uuid, payment_request_id uuid, folio_id uuid, charge_allocations jsonb not null, payment_currency text not null, payment_amount numeric not null, fx_rate numeric not null, fx_source text, fx_as_of date);
alter table public."pagos" enable row level security;

create table public.platform_admin_audit_log (id bigint not null, actor_user_id uuid not null, property_id uuid, action text not null, payload jsonb not null, created_at timestamp with time zone not null);
alter table public."platform_admin_audit_log" enable row level security;

create table public.platform_admins (user_id uuid not null, created_at timestamp with time zone not null);
alter table public."platform_admins" enable row level security;

create table public.platform_property_controls (property_id uuid not null, account_enabled boolean not null, maintenance_mode boolean not null, notes text, updated_at timestamp with time zone not null);
alter table public."platform_property_controls" enable row level security;

create table public.profiles (id uuid not null, full_name text, role text not null, created_at timestamp with time zone not null);
alter table public."profiles" enable row level security;

create table public.properties (id uuid not null, name text not null, city text, description text, owner_id uuid not null, created_at timestamp with time zone not null);
alter table public."properties" enable row level security;

create table public.property_members (property_id uuid not null, user_id uuid not null, role text not null, created_at timestamp with time zone not null);
alter table public."property_members" enable row level security;

create table public.property_settings (property_id uuid not null, settings jsonb not null, updated_at timestamp with time zone not null, updated_by uuid);
alter table public."property_settings" enable row level security;

create table public.reservas (id bigint not null, alojamiento_id bigint, habitacion_id bigint, nombre_huesped text not null, email_huesped text, telefono_huesped text, fecha_entrada date not null, fecha_salida date not null, cantidad_huespedes integer, estado text, notas text, created_at timestamp with time zone, user_id uuid, tarifa_noche numeric(12,2), noches integer, vehiculos integer, cochera_total numeric(12,2), extra numeric(12,2), precio_total numeric(12,2), dni_huesped text, es_menor boolean not null, pasajeros jsonb not null, email_resumen_enviado_at timestamp with time zone, numero_reserva text, early_checkin boolean not null, late_checkout boolean not null, no_show boolean not null, extra_descripcion text, early_checkin_importe numeric not null, late_checkout_importe numeric not null, descuento_tipo text not null, descuento_valor numeric not null, descuento_importe numeric not null, subtotal numeric not null, moneda text not null, tipo_cambio numeric not null, precio_total_usd numeric not null, garantia_tipo text, garantia_marca text, garantia_ultimos4 text, garantia_vencimiento text, garantia_referencia text, documento_path text, documento_nombre text, property_id uuid not null, direccion_huesped text, provincia_estado_huesped text, pais_huesped text, tipo_vehiculo text, dominio_vehiculo text, servicios jsonb not null, habitaciones_ids bigint[] not null, habitaciones_detalle jsonb not null, checkout_real_at timestamp with time zone, canal_reserva text not null, mascotas jsonb not null, mascotas_total numeric not null, medio_pago_preferido text, hora_llegada_estimada text, hora_salida_estimada text, guest_profile_id uuid, partner_id uuid, group_id uuid, web_checkin_status text not null, codigo_canal text, tipo_estadia text not null, ocupacion_desde_local timestamp without time zone, ocupacion_hasta_local timestamp without time zone, fecha_operativa date, stay_chain_id uuid, stay_master_id bigint, stay_segment_index integer, tentative_expires_at timestamp with time zone, tentative_note text, tentative_expired_at timestamp with time zone, regimen text, package_snapshot jsonb not null, package_id uuid, tipo_documento_huesped text, fecha_nacimiento_huesped date, nacionalidad_huesped text, ciudad_huesped text, idioma_huesped text, no_show_at timestamp with time zone, no_show_release_date date, no_show_penalty_amount numeric(14,2) not null, no_show_penalty_status text not null, no_show_note text, cancellation_policy_id uuid, cancellation_policy_snapshot jsonb not null, cancelled_at timestamp with time zone, cancellation_penalty_amount numeric(14,2) not null, cancellation_penalty_status text not null, cancellation_note text, voucher_id uuid, voucher_snapshot jsonb, descuento_motivo text, descuento_origen text, precio_sin_impuestos_nacionales numeric, iva_porcentaje numeric not null, iva_importe numeric not null, impuestos_desglosados boolean not null, condicion_iva_huesped text, room_checkout_dates jsonb not null, merged_into_id bigint, merged_at timestamp with time zone, merged_by uuid, merge_note text, merge_snapshot jsonb, descuento_scope jsonb not null);
alter table public."reservas" enable row level security;

create table public.reservations (id uuid not null, property_id uuid not null, unit_id uuid not null, guest_name text not null, guest_email text, guest_phone text, check_in date not null, check_out date not null, guests integer not null, total numeric(12,2) not null, status text not null, created_at timestamp with time zone not null);
alter table public."reservations" enable row level security;

create table public.units (id uuid not null, property_id uuid not null, name text not null, capacity integer not null, price numeric(12,2) not null, active boolean not null, created_at timestamp with time zone not null);
alter table public."units" enable row level security;

