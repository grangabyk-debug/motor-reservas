-- Reviewed operational surface. No property data updates. No changes to support/auth or public guest routes.
begin;
create function private.hl_operational_property_access(p_property_id uuid)
returns boolean language sql stable security invoker set search_path=''
as $guard$ select coalesce(private.property_has_module(p_property_id,'core_pms'),false) $guard$;
create function private.hl_operational_property_role(p_property_id uuid,p_roles text[])
returns boolean language sql stable security invoker set search_path=''
as $guard$ select coalesce(private.user_has_property_role(p_property_id,p_roles),false) and private.hl_operational_property_access(p_property_id) $guard$;
revoke all on function private.hl_operational_property_access(uuid),private.hl_operational_property_role(uuid,text[]) from public,anon,authenticated;
grant execute on function private.hl_operational_property_access(uuid),private.hl_operational_property_role(uuid,text[]) to authenticated,service_role;
do $guard$
declare t text;
begin
 foreach t in array array['reservas','reservations','habitaciones','units','bloqueos','pagos','hotel_folios','hotel_folio_items','hotel_folio_payment_allocations','hotel_folio_item_payment_allocations','hotel_guest_profiles','hotel_reservation_guests','hotel_rate_calendar','hotel_room_types','hotel_floors','hotel_housekeeping_tasks','hotel_housekeeping_schedules','hotel_housekeeping_history','hotel_housekeeping_room_reports','hotel_cash_sessions','hotel_cash_movements','hotel_accounting_expenses','hotel_finance_documents','hotel_planning_restrictions','hotel_charge_catalog','hotel_cancellation_policies','hotel_reservation_documents','hotel_reservation_events','hotel_deposits','hotel_report_sheet_rows'] loop
  if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=t and c.relrowsecurity and c.relkind='r') then raise exception 'unexpected RLS table %',t;end if;
  execute format('create policy hl_commercial_operational_guard on public.%I as restrictive for all to authenticated using (private.hl_operational_property_access(property_id)) with check (private.hl_operational_property_access(property_id))',t);
 end loop;
end;
$guard$;
-- RPCs with reviewed role/membership guard, including overloads. Preserve definitions and grants;
-- fail the entire transaction if a function changes after review. Fixture hashes are substituted
-- by the isolated CI script before executing this migration.
do $guard$
declare v record; target regprocedure; ddl text; changed text;
begin
 for v in select * from (values
('hl_add_room_to_reservation_atomic(bigint, jsonb)'::text, '53d4b1f56643d4d9e1b314d532b41b37'::text, true, false),
('hl_allocate_payment_to_folio(bigint, uuid, numeric)'::text, '70c86541cebd4a50fd12e6ccf8aaa1cd'::text, true, false),
('hl_cancel_group_room_atomic(bigint, bigint, date, numeric, boolean, text)'::text, 'd6518316651724817567aa805ab9b14d'::text, true, false),
('hl_cancel_reservation_policy_atomic(bigint, text, text)'::text, 'b87d368a951ce44be80fed23f7240179'::text, true, false),
('hl_change_group_reservation_room_atomic(bigint, bigint, bigint, boolean)'::text, 'ae481556081171702b0daa3632991dc6'::text, true, false),
('hl_change_inhouse_occupancy_room_atomic(bigint, bigint, date, integer, integer, integer, numeric, text)'::text, '689d9d446f440c92cca5e0b929b4a191'::text, true, false),
('hl_checkout_reservation_atomic(bigint)'::text, 'b0e3dfcd89d744fb6f4ec1c13e6bffd3'::text, true, false),
('hl_checkout_reservation_guest_atomic(uuid)'::text, '5b0ba2655f9557e5a753ff8836eb8f4d'::text, true, false),
('hl_checkout_reservation_room_atomic(bigint, bigint)'::text, '7167754d73ee2d47069bdb2e2d12d039'::text, true, false),
('hl_consolidate_folio(uuid)'::text, '82110db15a6d9d0a7d292d8aa72f3826'::text, true, false),
('hl_create_reservation_folio(bigint, text, text, text)'::text, '0de9bc9ac65ad332a4b8dc9770a64a6f'::text, true, false),
('hl_ensure_reservation_folios(bigint)'::text, '841971eb11ff2c05f2a19ea5055c5357'::text, false, true),
('hl_extend_group_rooms_atomic(bigint, bigint[], date)'::text, '7533357207d9097b980d50fb84062a66'::text, true, false),
('hl_extend_group_rooms_with_discount_atomic(bigint, bigint[], date, boolean)'::text, '963ea10a6dcc591740dce4a9667f955d'::text, true, false),
('hl_extend_reservation_room_atomic(bigint, bigint, date)'::text, 'f2563e3b0d42bc96114e70a9d144fef9'::text, true, false),
('hl_get_reservation_charge_basis(bigint)'::text, '6a625f8f9edc75172342a15887508ccc'::text, false, true),
('hl_housekeeping_auto_assign(uuid, date)'::text, '82b7fcc80fb981af68963342fab72514'::text, true, false),
('hl_housekeeping_save_schedule(bigint, text, integer, smallint[], boolean, text)'::text, '83976de58f184ddd805210184e782054'::text, false, true),
('hl_housekeeping_set_room_state(bigint, text, jsonb, text, text)'::text, 'd12c984c65cd80c5998c512bbff0ca58'::text, false, true),
('hl_mark_group_room_no_show_atomic(bigint, bigint, date, numeric, text, text)'::text, '51f5b6cf0e43aaeaec6bbc8376076bb7'::text, true, false),
('hl_mark_no_show_atomic(bigint, date, numeric, text, text)'::text, 'ae27eea7081e70f0f811c15e654256e6'::text, true, false),
('hl_merge_guest_profiles(uuid, uuid, uuid)'::text, '459ef88dacbc5bb2724bee34ae7336d5'::text, true, false),
('hl_merge_guest_profiles_atomic(uuid, uuid)'::text, '2b1f00044aa3bb9ee651e8a36e547ce0'::text, true, false),
('hl_move_folio_item(uuid, uuid)'::text, 'b857b6f43399fba4d59f3654833bf4f6'::text, true, false),
('hl_planning_move_reservation_priced_atomic(bigint, bigint, date, date, boolean)'::text, 'fa6176ba7022f63a4245cd74169cd4ef'::text, true, false),
('hl_quote_room_addition_atomic(bigint, bigint, date, date)'::text, 'ab42b40bd28acaf83b9b2ee3e0126d56'::text, true, false),
('hl_quote_room_upgrade_atomic(bigint, bigint, bigint, date, date)'::text, '952eda96191e750c5dd107502e82b1f6'::text, true, false),
('hl_resolve_pricing_quote(uuid, date, date, bigint[], text, numeric)'::text, '05ba9f8a5d5cad2981582f0643703b29'::text, true, false),
('hl_restore_cancelled_reservation_atomic(bigint, date, date, bigint[], boolean)'::text, '43a7ec342ecc91edf5f636267dfd283e'::text, true, false),
('hl_restore_cancelled_reservation_priced_atomic(bigint, date, date, bigint[], boolean, boolean)'::text, '901a754a40a7fa6b15877cae47691303'::text, true, false),
('hl_restore_no_show_atomic(bigint, text, text)'::text, 'ca1ed7458a7c83eac74a6e102bbcc8a4'::text, true, false),
('hl_set_group_room_late_checkout_atomic(bigint, bigint, text, numeric)'::text, '6913306a1576ad66ed89a8249e5b04bc'::text, true, false),
('hl_set_group_room_special_stay_atomic(bigint, bigint, text, boolean)'::text, '71842867e9d621efe87a39024b062a03'::text, true, false),
('hl_set_rate_calendar_pricing(uuid, bigint[], date[], numeric, numeric, integer, boolean, boolean)'::text, '256c7ecb357f0c8d3dfd2d1702648d3e'::text, true, false),
('hl_set_reservation_discount_scope_atomic(bigint, jsonb, text)'::text, 'b9e480270dd06d8079b1d362c1cee84e'::text, true, false),
('hl_set_reservation_primary_guest(bigint, uuid)'::text, '4ce20cf668b95f52d383b16da1a68d61'::text, true, false),
('hl_update_property_pricing_tax_contract(uuid, boolean, numeric, text)'::text, '6511ed5289861986f3c2393f405320a7'::text, true, false),
('hl_update_reservation_guest_stay_atomic(uuid, bigint, date, date)'::text, 'f096373fbf48c04e31b36d12c7977dcb'::text, true, false)
 ) as x(signature,expected_hash,role_guard,access_guard) loop
  target:=to_regprocedure('public.'||v.signature);
  if target is null then raise exception 'RPC missing %',v.signature;end if;
  ddl:=pg_get_functiondef(target);
  if md5(ddl)<>v.expected_hash then raise exception 'RPC changed %',v.signature;end if;
  changed:=ddl;
  if v.role_guard then changed:=replace(changed,'private.user_has_property_role(','private.hl_operational_property_role(');end if;
  if v.access_guard then changed:=replace(changed,'private.user_has_property_access(','private.hl_operational_property_access(');end if;
  if changed=ddl then raise exception 'guard not found %',v.signature;end if;
  execute changed;
 end loop;
end;
$guard$;
commit;
