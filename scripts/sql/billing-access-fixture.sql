-- Synthetic roles and data only; independent of Supabase.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema private;
grant usage on schema private to authenticated,service_role;
create table private.fixture_members(property_id uuid,user_id uuid,role_name text);
create table private.fixture_contracts(property_id uuid primary key,status text,ends_at timestamptz);
create function private.user_has_property_access(p uuid) returns boolean language sql stable security definer set search_path='' as $f$ select exists(select 1 from private.fixture_members where property_id=p and user_id=current_setting('fixture.uid',true)::uuid) $f$;
create function private.user_has_property_role(p uuid,roles text[]) returns boolean language sql stable security definer set search_path='' as $f$ select exists(select 1 from private.fixture_members where property_id=p and user_id=current_setting('fixture.uid',true)::uuid and role_name=any(roles)) $f$;
create function private.property_has_module(p uuid,m text) returns boolean language sql stable security definer set search_path='' as $f$ select private.user_has_property_access(p) and m='core_pms' and coalesce((select status='active' or (status in ('trialing','grace') and ends_at>now()) from private.fixture_contracts where property_id=p),true) $f$;
do $f$
declare t text;
begin
 foreach t in array array['reservas','reservations','habitaciones','units','bloqueos','pagos','hotel_folios','hotel_folio_items','hotel_folio_payment_allocations','hotel_folio_item_payment_allocations','hotel_guest_profiles','hotel_reservation_guests','hotel_rate_calendar','hotel_room_types','hotel_floors','hotel_housekeeping_tasks','hotel_housekeeping_schedules','hotel_housekeeping_history','hotel_housekeeping_room_reports','hotel_cash_sessions','hotel_cash_movements','hotel_accounting_expenses','hotel_finance_documents','hotel_planning_restrictions','hotel_charge_catalog','hotel_cancellation_policies','hotel_reservation_documents','hotel_reservation_events','hotel_deposits','hotel_report_sheet_rows','hotel_support_threads','hotel_subscriptions'] loop
  execute format('create table public.%I (id bigint generated always as identity primary key,property_id uuid not null)',t);
  execute format('alter table public.%I enable row level security',t);
  execute format('grant select,insert,update,delete on public.%I to authenticated',t);
  execute format('create policy old_read on public.%I for select to authenticated using(private.user_has_property_access(property_id))',t);
  execute format('create policy old_write on public.%I for all to authenticated using(private.user_has_property_role(property_id,array[''owner'',''reception''])) with check(private.user_has_property_role(property_id,array[''owner'',''reception'']))',t);
  execute format('insert into public.%I(property_id) select x::uuid from unnest(array[''11111111-1111-4111-8111-111111111111'',''22222222-2222-4222-8222-222222222222'',''33333333-3333-4333-8333-333333333333'',''44444444-4444-4444-8444-444444444444'',''55555555-5555-4555-8555-555555555555'']) x',t);
 end loop;
end;
$f$;
insert into private.fixture_members select p::uuid,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,'owner' from unnest(array['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333','44444444-4444-4444-8444-444444444444']) p;
insert into private.fixture_contracts values('11111111-1111-4111-8111-111111111111','active',now()+interval '1 day'),('22222222-2222-4222-8222-222222222222','past_due',now()-interval '1 day'),('33333333-3333-4333-8333-333333333333','grace',now()+interval '1 day');
grant usage,select on all sequences in schema public to authenticated;
create function public.hl_add_room_to_reservation_atomic(bigint, jsonb) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_allocate_payment_to_folio(bigint, uuid, numeric) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_cancel_group_room_atomic(bigint, bigint, date, numeric, boolean, text) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_cancel_reservation_policy_atomic(bigint, text, text) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_change_group_reservation_room_atomic(bigint, bigint, bigint, boolean) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_change_inhouse_occupancy_room_atomic(bigint, bigint, date, integer, integer, integer, numeric, text) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_checkout_reservation_atomic(bigint) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_checkout_reservation_guest_atomic(uuid) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_checkout_reservation_room_atomic(bigint, bigint) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_consolidate_folio(uuid) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_create_reservation_folio(bigint, text, text, text) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_ensure_reservation_folios(bigint) returns boolean language sql security definer set search_path='' as $f$ select true and private.user_has_property_access(current_setting('fixture.property')::uuid) $f$;
create function public.hl_extend_group_rooms_atomic(bigint, bigint[], date) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_extend_group_rooms_with_discount_atomic(bigint, bigint[], date, boolean) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_extend_reservation_room_atomic(bigint, bigint, date) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_get_reservation_charge_basis(bigint) returns boolean language sql security definer set search_path='' as $f$ select true and private.user_has_property_access(current_setting('fixture.property')::uuid) $f$;
create function public.hl_housekeeping_auto_assign(uuid, date) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_housekeeping_save_schedule(bigint, text, integer, smallint[], boolean, text) returns boolean language sql security definer set search_path='' as $f$ select true and private.user_has_property_access(current_setting('fixture.property')::uuid) $f$;
create function public.hl_housekeeping_set_room_state(bigint, text, jsonb, text, text) returns boolean language sql security definer set search_path='' as $f$ select true and private.user_has_property_access(current_setting('fixture.property')::uuid) $f$;
create function public.hl_mark_group_room_no_show_atomic(bigint, bigint, date, numeric, text, text) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_mark_no_show_atomic(bigint, date, numeric, text, text) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_merge_guest_profiles(uuid, uuid, uuid) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_merge_guest_profiles_atomic(uuid, uuid) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_move_folio_item(uuid, uuid) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_planning_move_reservation_priced_atomic(bigint, bigint, date, date, boolean) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_quote_room_addition_atomic(bigint, bigint, date, date) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_quote_room_upgrade_atomic(bigint, bigint, bigint, date, date) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_resolve_pricing_quote(uuid, date, date, bigint[], text, numeric) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_restore_cancelled_reservation_atomic(bigint, date, date, bigint[], boolean) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_restore_cancelled_reservation_priced_atomic(bigint, date, date, bigint[], boolean, boolean) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_restore_no_show_atomic(bigint, text, text) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_set_group_room_late_checkout_atomic(bigint, bigint, text, numeric) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_set_group_room_special_stay_atomic(bigint, bigint, text, boolean) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_set_rate_calendar_pricing(uuid, bigint[], date[], numeric, numeric, integer, boolean, boolean) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_set_reservation_discount_scope_atomic(bigint, jsonb, text) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_set_reservation_primary_guest(bigint, uuid) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_update_property_pricing_tax_contract(uuid, boolean, numeric, text) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_update_reservation_guest_stay_atomic(uuid, bigint, date, date) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;

create function private.hl_checkin_rooms_confirmed_core(bigint,bigint[],boolean) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_merge_reservations_atomic_impl_v1(bigint,bigint) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;

create function public.hl_assign_channel_booking_room_atomic(uuid, bigint) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_charge_to_partner_account_atomic(bigint, uuid, jsonb, date, text) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_housekeeping_assign_task(uuid, uuid) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_import_commit_batch(uuid) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_move_inhouse_group_room_segment_atomic_legacy_folios_v1(bigint, bigint, bigint, date, boolean) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_move_inhouse_room_segment_atomic(bigint, bigint, bigint, date, boolean, text) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_move_inhouse_same_day_room_atomic(bigint, bigint, bigint, boolean) returns boolean language sql security definer set search_path='' as $f$ select private.user_has_property_role(current_setting('fixture.property')::uuid,array['owner']) $f$;
create function public.hl_set_reservation_room_movement_lock(bigint,bigint,boolean,text) returns boolean language plpgsql security definer set search_path='' as $f$
declare v_res record;v_assigned_ids bigint[];
begin
 select current_setting('fixture.property')::uuid as property_id into v_res;
 if not private.user_has_property_access(v_res.property_id) then return false;end if;
  v_assigned_ids := array(select 1::bigint);
 return true;
end;$f$;
