-- Disposable PostgreSQL authorization fixture only; not a hosted migration.
-- No user records, external credentials, or production tokens.
-- auth.uid simulates the trusted auth gateway in this isolated SQL test, not a real login.
do $$ begin
 if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
end $$;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth, public to anon, authenticated;
grant usage on schema private to authenticated;
revoke all on all tables in schema public,private from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.user_has_property_access(p_property_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.properties p
    where p.id = p_property_id
      and p.owner_id = auth.uid()
  )
  or exists (
    select 1
    from public.property_members pm
    where pm.property_id = p_property_id
      and pm.user_id = auth.uid()
  );
$function$;

CREATE OR REPLACE FUNCTION private.user_has_property_role(p_property_id uuid, p_roles text[])
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.properties p
    where p.id = p_property_id
      and p.owner_id = auth.uid()
  )
  or exists (
    select 1
    from public.property_members pm
    where pm.property_id = p_property_id
      and pm.user_id = auth.uid()
      and pm.role = any(p_roles)
  );
$function$;

CREATE OR REPLACE FUNCTION private.hl_access_permission(p_property_id uuid, p_permission text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$declare v_role text;v_override boolean;begin if auth.uid() is null then return false;end if;select pm.role into v_role from public.property_members pm where pm.property_id=p_property_id and pm.user_id=auth.uid();if v_role is null then return false;end if;select rp.allowed into v_override from public.hotel_role_permissions rp where rp.property_id=p_property_id and rp.role=v_role and rp.permission=p_permission;if found then return v_override;end if;if v_role='owner' then return true;end if;if p_permission='frontdesk.access.open' then return v_role in('manager','reception','night_audit');end if;if p_permission='hotel.access.manage' then return v_role='manager';end if;return false;end$function$;

CREATE OR REPLACE FUNCTION public.hl_is_platform_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$select exists(select 1 from public.platform_admins where user_id=auth.uid())$function$;

CREATE OR REPLACE FUNCTION private.property_has_module(p_property_id uuid, p_module_code text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_override boolean;
  v_launch_subscription public.hotel_subscriptions%rowtype;
begin
  if not private.user_has_property_access(p_property_id) then
    return false;
  end if;

  select s.* into v_launch_subscription
  from public.hotel_subscriptions s
  where s.property_id=p_property_id
  order by s.created_at desc, s.id desc
  limit 1;
  if found and v_launch_subscription.plan_code='base' then
    if not (
      v_launch_subscription.status='active'
      or (v_launch_subscription.status='trialing' and coalesce(v_launch_subscription.trial_ends_at > now(),false))
      or (v_launch_subscription.status='grace' and coalesce(v_launch_subscription.grace_ends_at > now(),false))
    ) then
      return false;
    end if;
    return p_module_code in ('core_pms','finance','housekeeping')
      and exists(select 1 from public.hotel_module_catalog m where m.module_code=p_module_code and m.active);
  end if;

  if exists (
    select 1
    from public.hotel_subscriptions s
    where s.property_id=p_property_id
      and s.status='trialing'
      and coalesce(s.trial_ends_at, now()+interval '1 second') > now()
  ) then
    return true;
  end if;

  select e.enabled into v_override
  from public.hotel_feature_entitlements e
  where e.property_id=p_property_id
    and e.feature_code=p_module_code
  order by e.updated_at desc
  limit 1;

  if found then
    return coalesce(v_override,false);
  end if;

  if exists (
    select 1
    from public.hotel_subscriptions s
    join public.hotel_plan_modules pm
      on pm.plan_code=s.plan_code
     and pm.enabled=true
    where s.property_id=p_property_id
      and s.status in ('active','trialing','grace')
      and pm.module_code=p_module_code
      and (s.status<>'grace' or coalesce(s.grace_ends_at,now()+interval '1 second')>now())
  ) then
    return true;
  end if;

  if not exists (select 1 from public.hotel_subscriptions s where s.property_id=p_property_id)
     and not exists (select 1 from public.hotel_feature_entitlements e where e.property_id=p_property_id) then
    return true;
  end if;

  return exists(
    select 1
    from public.hotel_module_catalog m
    where m.module_code=p_module_code
      and m.base_required=true
      and m.active=true
  );
end
$function$;

CREATE OR REPLACE FUNCTION private.user_can_view_profile(p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select
    p_user_id = auth.uid()
    or exists (
      select 1
      from public.property_members pm1
      join public.property_members pm2
        on pm2.property_id = pm1.property_id
      where pm1.user_id = auth.uid()
        and pm2.user_id = p_user_id
    )
    or exists (
      select 1
      from public.properties p
      where p.owner_id = auth.uid()
        and exists (
          select 1
          from public.property_members pm
          where pm.property_id = p.id
            and pm.user_id = p_user_id
        )
    );
$function$;
revoke all on function private.user_has_property_access(p_property_id uuid) from public, anon; grant execute on function private.user_has_property_access(p_property_id uuid) to authenticated;
revoke all on function private.user_has_property_role(p_property_id uuid, p_roles text[]) from public, anon; grant execute on function private.user_has_property_role(p_property_id uuid, p_roles text[]) to authenticated;
revoke all on function private.hl_access_permission(p_property_id uuid, p_permission text) from public, anon; grant execute on function private.hl_access_permission(p_property_id uuid, p_permission text) to authenticated;
revoke all on function public.hl_is_platform_admin() from public, anon; grant execute on function public.hl_is_platform_admin() to authenticated;
revoke all on function private.property_has_module(p_property_id uuid, p_module_code text) from public, anon; grant execute on function private.property_has_module(p_property_id uuid, p_module_code text) to authenticated;
revoke all on function private.user_can_view_profile(p_user_id uuid) from public, anon; grant execute on function private.user_can_view_profile(p_user_id uuid) to authenticated;
grant DELETE,INSERT,SELECT,UPDATE on table "public"."alojamientos" to "anon";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."alojamientos" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."bloqueos" to "anon";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."bloqueos" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."habitaciones" to "anon";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."habitaciones" to "authenticated";
grant SELECT on table "public"."hotel_access_events" to "authenticated";
grant SELECT on table "public"."hotel_access_grants" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_access_links" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_access_points" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_access_policies" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_accounting_expenses" to "authenticated";
grant INSERT,SELECT on table "public"."hotel_accounting_exports" to "authenticated";
grant INSERT,SELECT,UPDATE on table "public"."hotel_accounting_periods" to "authenticated";
grant SELECT on table "public"."hotel_ai_action_requests" to "authenticated";
grant SELECT on table "public"."hotel_analytics_daily_snapshots" to "authenticated";
grant SELECT on table "public"."hotel_arca_invoice_requests" to "authenticated";
grant SELECT on table "public"."hotel_arca_settings" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_automation_events" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_automations" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_booking_engines" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_cancellation_policies" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_cash_movements" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_cash_sessions" to "authenticated";
grant SELECT on table "public"."hotel_channel_actions" to "authenticated";
grant SELECT on table "public"."hotel_channel_booking_rooms" to "authenticated";
grant SELECT on table "public"."hotel_channel_booking_state" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_channel_connections" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_channel_costs" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_channel_hub_mappings" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_channel_hubs" to "authenticated";
grant SELECT on table "public"."hotel_channel_inbox" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_channel_mappings" to "authenticated";
grant SELECT on table "public"."hotel_channel_outbox" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_channel_rate_overrides" to "authenticated";
grant SELECT on table "public"."hotel_channel_sync_runs" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_charge_catalog" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_chart_accounts" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_crm_opportunities" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_crm_opportunity_activities" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_deposits" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_derived_notification_reads" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_distribution_calendar" to "authenticated";
grant SELECT on table "public"."hotel_feature_entitlements" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_finance_documents" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_floors" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_folio_item_payment_allocations" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_folio_items" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_folio_payment_allocations" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_folios" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_group_inventory_blocks" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_group_quote_lines" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_group_quotes" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_group_rooming" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_groups" to "authenticated";
grant INSERT,SELECT on table "public"."hotel_guarantee_access_events" to "authenticated";
grant INSERT,SELECT on table "public"."hotel_guarantee_events" to "authenticated";
grant INSERT,SELECT,UPDATE on table "public"."hotel_guarantees" to "authenticated";
grant SELECT,UPDATE on table "public"."hotel_guest_feedback" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_guest_guides" to "authenticated";
grant SELECT on table "public"."hotel_guest_phrase_memory" to "authenticated";
grant SELECT on table "public"."hotel_guest_portal_events" to "authenticated";
grant SELECT on table "public"."hotel_guest_poststay_feedback" to "authenticated";
grant SELECT on table "public"."hotel_guest_poststay_links" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_guest_profiles" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_guest_requests" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_guest_tag_catalog" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_housekeeping_assignment_rules" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_housekeeping_checklist_catalog" to "authenticated";
grant INSERT,SELECT on table "public"."hotel_housekeeping_history" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_housekeeping_room_reports" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_housekeeping_schedules" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_housekeeping_tasks" to "authenticated";
grant INSERT,SELECT on table "public"."hotel_import_batches" to "authenticated";
grant INSERT,SELECT on table "public"."hotel_import_rows" to "authenticated";
grant INSERT,SELECT,UPDATE on table "public"."hotel_key_issues" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_luggage_items" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_maintenance_assets" to "authenticated";
grant INSERT,SELECT on table "public"."hotel_maintenance_events" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_maintenance_plans" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_maintenance_tickets" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_maintenance_vendors" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_message_templates" to "authenticated";
grant SELECT on table "public"."hotel_module_catalog" to "authenticated";
grant INSERT,SELECT on table "public"."hotel_no_show_history" to "authenticated";
grant DELETE,INSERT,SELECT on table "public"."hotel_notification_reads" to "authenticated";
grant SELECT on table "public"."hotel_olivia_memory" to "authenticated";
grant INSERT,SELECT,UPDATE on table "public"."hotel_onboarding_projects" to "authenticated";
grant INSERT,SELECT on table "public"."hotel_operation_events" to "authenticated";
grant SELECT on table "public"."hotel_operational_events" to "authenticated";
grant SELECT on table "public"."hotel_operational_notifications" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_os_settings" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_ota_prepayments" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_packages" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_partners" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_payment_connections" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_payment_requests" to "authenticated";
grant SELECT on table "public"."hotel_plan_catalog" to "authenticated";
grant SELECT on table "public"."hotel_plan_modules" to "authenticated";
grant INSERT,SELECT,UPDATE on table "public"."hotel_planning_operation_log" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_planning_restrictions" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_playbook_categories" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_playbooks" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_pricelabs_connections" to "authenticated";
grant SELECT on table "public"."hotel_pricelabs_events" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_pricelabs_listings" to "authenticated";
grant SELECT on table "public"."hotel_product_feedback" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_rate_calendar" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_report_sheet_preferences" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_report_sheet_rows" to "authenticated";
grant DELETE,INSERT,SELECT on table "public"."hotel_reservation_documents" to "authenticated";
grant INSERT,SELECT on table "public"."hotel_reservation_events" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_reservation_guests" to "authenticated";
grant INSERT,SELECT on table "public"."hotel_reservation_messages" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_resources" to "authenticated";
grant INSERT,SELECT,UPDATE on table "public"."hotel_revenue_recommendations" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_role_permissions" to "authenticated";
grant SELECT on table "public"."hotel_room_block_events" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_room_types" to "authenticated";
grant INSERT,SELECT,UPDATE on table "public"."hotel_subscription_requests" to "authenticated";
grant SELECT on table "public"."hotel_subscriptions" to "authenticated";
grant SELECT on table "public"."hotel_support_messages" to "authenticated";
grant SELECT on table "public"."hotel_support_threads" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_upsell_catalog" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_user_preferences" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_vehicles" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_visitors" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_vouchers" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_web_checkins" to "authenticated";
grant INSERT,SELECT,UPDATE on table "public"."hotel_website_ai_actions" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."hotel_websites" to "authenticated";
grant SELECT,UPDATE on table "public"."hotel_withdrawal_requests" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."inbox_conversations" to "anon";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."inbox_conversations" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."inbox_messages" to "anon";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."inbox_messages" to "authenticated";
grant SELECT on table "public"."instagram_webhook_events" to "authenticated";
grant SELECT on table "public"."integration_connections" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."pagos" to "anon";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."pagos" to "authenticated";
grant DELETE,INSERT,SELECT on table "public"."profiles" to "anon";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."profiles" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."properties" to "anon";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."properties" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."property_members" to "anon";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."property_members" to "authenticated";
grant INSERT,SELECT,UPDATE on table "public"."property_settings" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."reservas" to "anon";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."reservas" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."reservations" to "anon";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."reservations" to "authenticated";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."units" to "anon";
grant DELETE,INSERT,SELECT,UPDATE on table "public"."units" to "authenticated";
create policy "legacy_accommodations_delete_management" on "public"."alojamientos" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "legacy_accommodations_insert_management" on "public"."alojamientos" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "legacy_accommodations_select_access" on "public"."alojamientos" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "legacy_accommodations_update_management" on "public"."alojamientos" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "legacy_blocks_delete_management" on "public"."bloqueos" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'reception'::text, 'maintenance'::text, 'night_audit'::text]));
create policy "legacy_blocks_insert_operational" on "public"."bloqueos" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text]));
create policy "legacy_blocks_select_access" on "public"."bloqueos" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "legacy_blocks_update_operational" on "public"."bloqueos" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text]));
create policy "legacy_units_delete_management" on "public"."habitaciones" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "legacy_units_insert_management" on "public"."habitaciones" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "legacy_units_select_access" on "public"."habitaciones" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "legacy_units_update_management" on "public"."habitaciones" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'housekeeping'::text, 'maintenance'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'housekeeping'::text, 'maintenance'::text]));
create policy "hotel_access_events_select_access" on "public"."hotel_access_events" as PERMISSIVE for SELECT to authenticated using (private.hl_access_permission(property_id, 'frontdesk.access.open'::text));
create policy "hotel_access_grants_select_access" on "public"."hotel_access_grants" as PERMISSIVE for SELECT to authenticated using (private.hl_access_permission(property_id, 'frontdesk.access.open'::text));
create policy "hotel_access_links_delete_manage" on "public"."hotel_access_links" as PERMISSIVE for DELETE to authenticated using (private.hl_access_permission(property_id, 'hotel.access.manage'::text));
create policy "hotel_access_links_insert_manage" on "public"."hotel_access_links" as PERMISSIVE for INSERT to authenticated with check (private.hl_access_permission(property_id, 'hotel.access.manage'::text));
create policy "hotel_access_links_select_access" on "public"."hotel_access_links" as PERMISSIVE for SELECT to authenticated using (private.hl_access_permission(property_id, 'frontdesk.access.open'::text));
create policy "hotel_access_links_update_manage" on "public"."hotel_access_links" as PERMISSIVE for UPDATE to authenticated using (private.hl_access_permission(property_id, 'hotel.access.manage'::text)) with check (private.hl_access_permission(property_id, 'hotel.access.manage'::text));
create policy "hotel_access_points_delete_manage" on "public"."hotel_access_points" as PERMISSIVE for DELETE to authenticated using (private.hl_access_permission(property_id, 'hotel.access.manage'::text));
create policy "hotel_access_points_insert_manage" on "public"."hotel_access_points" as PERMISSIVE for INSERT to authenticated with check (private.hl_access_permission(property_id, 'hotel.access.manage'::text));
create policy "hotel_access_points_select_access" on "public"."hotel_access_points" as PERMISSIVE for SELECT to authenticated using (private.hl_access_permission(property_id, 'frontdesk.access.open'::text));
create policy "hotel_access_points_update_manage" on "public"."hotel_access_points" as PERMISSIVE for UPDATE to authenticated using (private.hl_access_permission(property_id, 'hotel.access.manage'::text)) with check (private.hl_access_permission(property_id, 'hotel.access.manage'::text));
create policy "hotel_access_policies_delete_manage" on "public"."hotel_access_policies" as PERMISSIVE for DELETE to authenticated using (private.hl_access_permission(property_id, 'hotel.access.manage'::text));
create policy "hotel_access_policies_insert_manage" on "public"."hotel_access_policies" as PERMISSIVE for INSERT to authenticated with check (private.hl_access_permission(property_id, 'hotel.access.manage'::text));
create policy "hotel_access_policies_select_access" on "public"."hotel_access_policies" as PERMISSIVE for SELECT to authenticated using (private.hl_access_permission(property_id, 'frontdesk.access.open'::text));
create policy "hotel_access_policies_update_manage" on "public"."hotel_access_policies" as PERMISSIVE for UPDATE to authenticated using (private.hl_access_permission(property_id, 'hotel.access.manage'::text)) with check (private.hl_access_permission(property_id, 'hotel.access.manage'::text));
create policy "hotel_accounting_expenses_delete_manage" on "public"."hotel_accounting_expenses" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_accounting_expenses_insert_manage" on "public"."hotel_accounting_expenses" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_accounting_expenses_select_access" on "public"."hotel_accounting_expenses" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_accounting_expenses_update_manage" on "public"."hotel_accounting_expenses" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_accounting_exports_insert_access" on "public"."hotel_accounting_exports" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_accounting_exports_select_access" on "public"."hotel_accounting_exports" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_accounting_periods_insert_manage" on "public"."hotel_accounting_periods" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_accounting_periods_select_access" on "public"."hotel_accounting_periods" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_accounting_periods_update_manage" on "public"."hotel_accounting_periods" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_ai_action_requests_select_access" on "public"."hotel_ai_action_requests" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_analytics_snapshots_select_access" on "public"."hotel_analytics_daily_snapshots" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_arca_requests_read_property" on "public"."hotel_arca_invoice_requests" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_arca_settings_read_property" on "public"."hotel_arca_settings" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_automation_events_insert_management" on "public"."hotel_automation_events" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_automation_events_select_access" on "public"."hotel_automation_events" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_automation_events_update_access" on "public"."hotel_automation_events" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_access(property_id)) with check (private.user_has_property_access(property_id));
create policy "hotel_automations_delete_management" on "public"."hotel_automations" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_automations_insert_management" on "public"."hotel_automations" as PERMISSIVE for INSERT to authenticated with check ((private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]) AND (created_by = ( SELECT auth.uid() AS uid))));
create policy "hotel_automations_select_access" on "public"."hotel_automations" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_automations_update_management" on "public"."hotel_automations" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "booking_engines_manage" on "public"."hotel_booking_engines" as PERMISSIVE for ALL to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "booking_engines_select_access" on "public"."hotel_booking_engines" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_cancellation_policies_delete_owner" on "public"."hotel_cancellation_policies" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text]));
create policy "hotel_cancellation_policies_insert_owner" on "public"."hotel_cancellation_policies" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text]));
create policy "hotel_cancellation_policies_select_access" on "public"."hotel_cancellation_policies" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_cancellation_policies_update_owner" on "public"."hotel_cancellation_policies" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text]));
create policy "hotel_cash_movements_delete_access" on "public"."hotel_cash_movements" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_cash_movements_insert_access" on "public"."hotel_cash_movements" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_cash_movements_select_access" on "public"."hotel_cash_movements" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_cash_movements_update_access" on "public"."hotel_cash_movements" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_cash_sessions_delete_access" on "public"."hotel_cash_sessions" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_cash_sessions_insert_access" on "public"."hotel_cash_sessions" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_cash_sessions_select_access" on "public"."hotel_cash_sessions" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_cash_sessions_update_access" on "public"."hotel_cash_sessions" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_channel_actions_member_read" on "public"."hotel_channel_actions" as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM property_members pm
  WHERE ((pm.property_id = hotel_channel_actions.property_id) AND (pm.user_id = ( SELECT auth.uid() AS uid))))));
create policy "hotel_channel_booking_rooms_member_read" on "public"."hotel_channel_booking_rooms" as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM (hotel_channel_booking_state bs
     JOIN property_members pm ON ((pm.property_id = bs.property_id)))
  WHERE ((bs.id = hotel_channel_booking_rooms.booking_state_id) AND (pm.user_id = ( SELECT auth.uid() AS uid))))));
create policy "hotel_channel_booking_state_member_read" on "public"."hotel_channel_booking_state" as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM property_members pm
  WHERE ((pm.property_id = hotel_channel_booking_state.property_id) AND (pm.user_id = ( SELECT auth.uid() AS uid))))));
create policy "hotel_channels_delete_owner" on "public"."hotel_channel_connections" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text]));
create policy "hotel_channels_insert_management" on "public"."hotel_channel_connections" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_channels_select_access" on "public"."hotel_channel_connections" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_channels_update_management" on "public"."hotel_channel_connections" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_channel_costs_delete_management" on "public"."hotel_channel_costs" as PERMISSIVE for DELETE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_channel_costs_insert_management" on "public"."hotel_channel_costs" as PERMISSIVE for INSERT to public with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_channel_costs_select_access" on "public"."hotel_channel_costs" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_channel_costs_update_management" on "public"."hotel_channel_costs" as PERMISSIVE for UPDATE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "channel_hub_mappings_delete" on "public"."hotel_channel_hub_mappings" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text]));
create policy "channel_hub_mappings_insert" on "public"."hotel_channel_hub_mappings" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "channel_hub_mappings_read" on "public"."hotel_channel_hub_mappings" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "channel_hub_mappings_update" on "public"."hotel_channel_hub_mappings" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "channel_hubs_delete" on "public"."hotel_channel_hubs" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text]));
create policy "channel_hubs_insert" on "public"."hotel_channel_hubs" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "channel_hubs_read" on "public"."hotel_channel_hubs" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "channel_hubs_update" on "public"."hotel_channel_hubs" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "channel_inbox_read" on "public"."hotel_channel_inbox" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "channel_mappings_delete" on "public"."hotel_channel_mappings" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "channel_mappings_insert" on "public"."hotel_channel_mappings" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "channel_mappings_read" on "public"."hotel_channel_mappings" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "channel_mappings_update" on "public"."hotel_channel_mappings" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "channel_outbox_read" on "public"."hotel_channel_outbox" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "channel_overrides_delete" on "public"."hotel_channel_rate_overrides" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "channel_overrides_insert" on "public"."hotel_channel_rate_overrides" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "channel_overrides_read" on "public"."hotel_channel_rate_overrides" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "channel_overrides_update" on "public"."hotel_channel_rate_overrides" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "channel_sync_runs_read" on "public"."hotel_channel_sync_runs" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_charge_catalog_delete_management" on "public"."hotel_charge_catalog" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'revenue'::text]));
create policy "hotel_charge_catalog_insert_management" on "public"."hotel_charge_catalog" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'revenue'::text]));
create policy "hotel_charge_catalog_select_access" on "public"."hotel_charge_catalog" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_charge_catalog_update_management" on "public"."hotel_charge_catalog" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'revenue'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'revenue'::text]));
create policy "hotel_chart_accounts_delete_manage" on "public"."hotel_chart_accounts" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_chart_accounts_insert_manage" on "public"."hotel_chart_accounts" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_chart_accounts_select_access" on "public"."hotel_chart_accounts" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_chart_accounts_update_manage" on "public"."hotel_chart_accounts" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_crm_opportunities_delete_access" on "public"."hotel_crm_opportunities" as PERMISSIVE for DELETE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text]));
create policy "hotel_crm_opportunities_insert_access" on "public"."hotel_crm_opportunities" as PERMISSIVE for INSERT to public with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'reception'::text, 'revenue'::text]));
create policy "hotel_crm_opportunities_select_access" on "public"."hotel_crm_opportunities" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_crm_opportunities_update_access" on "public"."hotel_crm_opportunities" as PERMISSIVE for UPDATE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'reception'::text, 'revenue'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'reception'::text, 'revenue'::text]));
create policy "hotel_crm_activities_delete_access" on "public"."hotel_crm_opportunity_activities" as PERMISSIVE for DELETE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text]));
create policy "hotel_crm_activities_insert_access" on "public"."hotel_crm_opportunity_activities" as PERMISSIVE for INSERT to public with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'reception'::text, 'revenue'::text]));
create policy "hotel_crm_activities_select_access" on "public"."hotel_crm_opportunity_activities" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_crm_activities_update_access" on "public"."hotel_crm_opportunity_activities" as PERMISSIVE for UPDATE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'reception'::text, 'revenue'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'reception'::text, 'revenue'::text]));
create policy "hotel_deposits_delete_operational" on "public"."hotel_deposits" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_deposits_insert_operational" on "public"."hotel_deposits" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_deposits_select_access" on "public"."hotel_deposits" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_deposits_update_operational" on "public"."hotel_deposits" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_derived_notification_reads_delete" on "public"."hotel_derived_notification_reads" as PERMISSIVE for DELETE to authenticated using (((user_id = auth.uid()) AND private.user_has_property_access(property_id)));
create policy "hotel_derived_notification_reads_insert" on "public"."hotel_derived_notification_reads" as PERMISSIVE for INSERT to authenticated with check (((user_id = auth.uid()) AND private.user_has_property_access(property_id)));
create policy "hotel_derived_notification_reads_select" on "public"."hotel_derived_notification_reads" as PERMISSIVE for SELECT to authenticated using (((user_id = auth.uid()) AND private.user_has_property_access(property_id)));
create policy "hotel_derived_notification_reads_update" on "public"."hotel_derived_notification_reads" as PERMISSIVE for UPDATE to authenticated using (((user_id = auth.uid()) AND private.user_has_property_access(property_id))) with check (((user_id = auth.uid()) AND private.user_has_property_access(property_id)));
create policy "distribution_calendar_delete" on "public"."hotel_distribution_calendar" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "distribution_calendar_insert" on "public"."hotel_distribution_calendar" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "distribution_calendar_read" on "public"."hotel_distribution_calendar" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "distribution_calendar_update" on "public"."hotel_distribution_calendar" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_feature_entitlements_select_access" on "public"."hotel_feature_entitlements" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_finance_documents_delete_access" on "public"."hotel_finance_documents" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_finance_documents_insert_access" on "public"."hotel_finance_documents" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_finance_documents_select_access" on "public"."hotel_finance_documents" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_finance_documents_update_access" on "public"."hotel_finance_documents" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_floors_delete_management" on "public"."hotel_floors" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_floors_insert_management" on "public"."hotel_floors" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_floors_select_access" on "public"."hotel_floors" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_floors_update_management" on "public"."hotel_floors" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_folio_item_payment_allocations_delete_operational" on "public"."hotel_folio_item_payment_allocations" as PERMISSIVE for DELETE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_folio_item_payment_allocations_insert_operational" on "public"."hotel_folio_item_payment_allocations" as PERMISSIVE for INSERT to public with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_folio_item_payment_allocations_select_access" on "public"."hotel_folio_item_payment_allocations" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_folio_item_payment_allocations_update_operational" on "public"."hotel_folio_item_payment_allocations" as PERMISSIVE for UPDATE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_folio_items_delete_management" on "public"."hotel_folio_items" as PERMISSIVE for DELETE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_folio_items_insert_operational" on "public"."hotel_folio_items" as PERMISSIVE for INSERT to public with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_folio_items_select_access" on "public"."hotel_folio_items" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_folio_items_update_operational" on "public"."hotel_folio_items" as PERMISSIVE for UPDATE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_folio_payment_allocations_delete_operational" on "public"."hotel_folio_payment_allocations" as PERMISSIVE for DELETE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_folio_payment_allocations_insert_operational" on "public"."hotel_folio_payment_allocations" as PERMISSIVE for INSERT to public with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_folio_payment_allocations_select_access" on "public"."hotel_folio_payment_allocations" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_folio_payment_allocations_update_operational" on "public"."hotel_folio_payment_allocations" as PERMISSIVE for UPDATE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_folios_delete_management" on "public"."hotel_folios" as PERMISSIVE for DELETE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_folios_insert_operational" on "public"."hotel_folios" as PERMISSIVE for INSERT to public with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_folios_select_access" on "public"."hotel_folios" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_folios_update_operational" on "public"."hotel_folios" as PERMISSIVE for UPDATE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_group_inventory_blocks_delete_access" on "public"."hotel_group_inventory_blocks" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text]));
create policy "hotel_group_inventory_blocks_insert_access" on "public"."hotel_group_inventory_blocks" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text]));
create policy "hotel_group_inventory_blocks_select_access" on "public"."hotel_group_inventory_blocks" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_group_inventory_blocks_update_access" on "public"."hotel_group_inventory_blocks" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text]));
create policy "hotel_group_quote_lines_delete_access" on "public"."hotel_group_quote_lines" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text]));
create policy "hotel_group_quote_lines_insert_access" on "public"."hotel_group_quote_lines" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text]));
create policy "hotel_group_quote_lines_select_access" on "public"."hotel_group_quote_lines" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_group_quote_lines_update_access" on "public"."hotel_group_quote_lines" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text]));
create policy "hotel_group_quotes_delete_access" on "public"."hotel_group_quotes" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text]));
create policy "hotel_group_quotes_insert_access" on "public"."hotel_group_quotes" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text]));
create policy "hotel_group_quotes_select_access" on "public"."hotel_group_quotes" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_group_quotes_update_access" on "public"."hotel_group_quotes" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text]));
create policy "hotel_group_rooming_delete_access" on "public"."hotel_group_rooming" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text, 'housekeeping'::text]));
create policy "hotel_group_rooming_insert_access" on "public"."hotel_group_rooming" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text, 'housekeeping'::text]));
create policy "hotel_group_rooming_select_access" on "public"."hotel_group_rooming" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_group_rooming_update_access" on "public"."hotel_group_rooming" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text, 'housekeeping'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text, 'housekeeping'::text]));
create policy "hotel_groups_delete_access" on "public"."hotel_groups" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text]));
create policy "hotel_groups_insert_access" on "public"."hotel_groups" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text]));
create policy "hotel_groups_select_access" on "public"."hotel_groups" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_groups_update_access" on "public"."hotel_groups" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text]));
create policy "hotel_guarantee_access_events_insert" on "public"."hotel_guarantee_access_events" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'reception'::text, 'night_audit'::text]));
create policy "hotel_guarantee_access_events_select" on "public"."hotel_guarantee_access_events" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text]));
create policy "hotel_guarantee_events_insert_frontdesk" on "public"."hotel_guarantee_events" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'reception'::text]));
create policy "hotel_guarantee_events_select_access" on "public"."hotel_guarantee_events" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_guarantees_insert_frontdesk" on "public"."hotel_guarantees" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'reception'::text]));
create policy "hotel_guarantees_select_secure_roles" on "public"."hotel_guarantees" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'reception'::text, 'night_audit'::text]));
create policy "hotel_guarantees_update_frontdesk" on "public"."hotel_guarantees" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'reception'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'reception'::text]));
create policy "hotel_guest_feedback_staff_select" on "public"."hotel_guest_feedback" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_guest_feedback_staff_update" on "public"."hotel_guest_feedback" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_access(property_id)) with check (private.user_has_property_access(property_id));
create policy "hotel_guest_guides_delete_owner" on "public"."hotel_guest_guides" as PERMISSIVE for DELETE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text]));
create policy "hotel_guest_guides_insert_management" on "public"."hotel_guest_guides" as PERMISSIVE for INSERT to public with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_guest_guides_select_access" on "public"."hotel_guest_guides" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_guest_guides_update_management" on "public"."hotel_guest_guides" as PERMISSIVE for UPDATE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_guest_phrase_memory_staff_select" on "public"."hotel_guest_phrase_memory" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_guest_portal_events_staff_select" on "public"."hotel_guest_portal_events" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_guest_poststay_feedback_staff_select" on "public"."hotel_guest_poststay_feedback" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_guest_poststay_links_staff_select" on "public"."hotel_guest_poststay_links" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_guest_profiles_delete_access" on "public"."hotel_guest_profiles" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'night_audit'::text]));
create policy "hotel_guest_profiles_insert_access" on "public"."hotel_guest_profiles" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'night_audit'::text]));
create policy "hotel_guest_profiles_select_access" on "public"."hotel_guest_profiles" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_guest_profiles_update_access" on "public"."hotel_guest_profiles" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'night_audit'::text]));
create policy "hotel_guest_requests_delete_management" on "public"."hotel_guest_requests" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text]));
create policy "hotel_guest_requests_insert_operational" on "public"."hotel_guest_requests" as PERMISSIVE for INSERT to authenticated with check (((created_by = auth.uid()) AND private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text])));
create policy "hotel_guest_requests_select_access" on "public"."hotel_guest_requests" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_guest_requests_update_operational" on "public"."hotel_guest_requests" as PERMISSIVE for UPDATE to authenticated using ((private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'reception'::text, 'night_audit'::text]) OR ((assigned_area = 'housekeeping'::text) AND private.user_has_property_role(property_id, ARRAY['housekeeping'::text])) OR ((assigned_area = 'maintenance'::text) AND private.user_has_property_role(property_id, ARRAY['maintenance'::text])))) with check ((private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'reception'::text, 'night_audit'::text]) OR ((assigned_area = 'housekeeping'::text) AND private.user_has_property_role(property_id, ARRAY['housekeeping'::text])) OR ((assigned_area = 'maintenance'::text) AND private.user_has_property_role(property_id, ARRAY['maintenance'::text]))));
create policy "hotel_guest_tag_catalog_delete_access" on "public"."hotel_guest_tag_catalog" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_guest_tag_catalog_insert_access" on "public"."hotel_guest_tag_catalog" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_guest_tag_catalog_select_access" on "public"."hotel_guest_tag_catalog" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_guest_tag_catalog_update_access" on "public"."hotel_guest_tag_catalog" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_housekeeping_assignment_rules_delete_access" on "public"."hotel_housekeeping_assignment_rules" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text]));
create policy "hotel_housekeeping_assignment_rules_insert_access" on "public"."hotel_housekeeping_assignment_rules" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text]));
create policy "hotel_housekeeping_assignment_rules_select_access" on "public"."hotel_housekeeping_assignment_rules" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_housekeeping_assignment_rules_update_access" on "public"."hotel_housekeeping_assignment_rules" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text]));
create policy "hotel_housekeeping_checklist_delete_management" on "public"."hotel_housekeeping_checklist_catalog" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_housekeeping_checklist_insert_management" on "public"."hotel_housekeeping_checklist_catalog" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_housekeeping_checklist_select_access" on "public"."hotel_housekeeping_checklist_catalog" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_housekeeping_checklist_update_management" on "public"."hotel_housekeeping_checklist_catalog" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_housekeeping_history_insert_access" on "public"."hotel_housekeeping_history" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_access(property_id));
create policy "hotel_housekeeping_history_select_access" on "public"."hotel_housekeeping_history" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_housekeeping_room_reports_delete_access" on "public"."hotel_housekeeping_room_reports" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text]));
create policy "hotel_housekeeping_room_reports_insert_access" on "public"."hotel_housekeeping_room_reports" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text]));
create policy "hotel_housekeeping_room_reports_select_access" on "public"."hotel_housekeeping_room_reports" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_housekeeping_room_reports_update_access" on "public"."hotel_housekeeping_room_reports" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text]));
create policy "hotel_housekeeping_schedules_delete_access" on "public"."hotel_housekeeping_schedules" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_housekeeping_schedules_insert_access" on "public"."hotel_housekeeping_schedules" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_access(property_id));
create policy "hotel_housekeeping_schedules_select_access" on "public"."hotel_housekeeping_schedules" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_housekeeping_schedules_update_access" on "public"."hotel_housekeeping_schedules" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_access(property_id)) with check (private.user_has_property_access(property_id));
create policy "hotel_housekeeping_tasks_delete_access" on "public"."hotel_housekeeping_tasks" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text]));
create policy "hotel_housekeeping_tasks_insert_access" on "public"."hotel_housekeeping_tasks" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text]));
create policy "hotel_housekeeping_tasks_select_access" on "public"."hotel_housekeeping_tasks" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_housekeeping_tasks_update_access" on "public"."hotel_housekeeping_tasks" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text]));
create policy "hotel_import_batches_insert_management" on "public"."hotel_import_batches" as PERMISSIVE for INSERT to authenticated with check ((private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]) AND ((created_by IS NULL) OR (created_by = ( SELECT auth.uid() AS uid)))));
create policy "hotel_import_batches_select_access" on "public"."hotel_import_batches" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_import_rows_insert_management" on "public"."hotel_import_rows" as PERMISSIVE for INSERT to authenticated with check ((private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]) AND (EXISTS ( SELECT 1
   FROM hotel_import_batches b
  WHERE ((b.id = hotel_import_rows.batch_id) AND (b.property_id = b.property_id))))));
create policy "hotel_import_rows_select_access" on "public"."hotel_import_rows" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_key_issues_insert_operational" on "public"."hotel_key_issues" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'night_audit'::text]));
create policy "hotel_key_issues_select_access" on "public"."hotel_key_issues" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_key_issues_update_operational" on "public"."hotel_key_issues" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'night_audit'::text]));
create policy "hotel_luggage_delete_manager" on "public"."hotel_luggage_items" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_luggage_insert_operational" on "public"."hotel_luggage_items" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'reception'::text, 'night_audit'::text, 'night_auditor'::text]));
create policy "hotel_luggage_select_access" on "public"."hotel_luggage_items" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_luggage_update_operational" on "public"."hotel_luggage_items" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'reception'::text, 'night_audit'::text, 'night_auditor'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'reception'::text, 'night_audit'::text, 'night_auditor'::text]));
create policy "hotel_maintenance_assets_select_access" on "public"."hotel_maintenance_assets" as PERMISSIVE for SELECT to authenticated using ((private.user_has_property_access(property_id) AND private.property_has_module(property_id, 'maintenance'::text)));
create policy "hotel_maintenance_assets_write_access" on "public"."hotel_maintenance_assets" as PERMISSIVE for ALL to authenticated using ((private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'maintenance'::text]) AND private.property_has_module(property_id, 'maintenance'::text))) with check ((private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'maintenance'::text]) AND private.property_has_module(property_id, 'maintenance'::text)));
create policy "hotel_maintenance_events_insert_access" on "public"."hotel_maintenance_events" as PERMISSIVE for INSERT to authenticated with check ((private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'maintenance'::text, 'reception'::text, 'housekeeping'::text, 'night_audit'::text]) AND private.property_has_module(property_id, 'maintenance'::text)));
create policy "hotel_maintenance_events_select_access" on "public"."hotel_maintenance_events" as PERMISSIVE for SELECT to authenticated using ((private.user_has_property_access(property_id) AND private.property_has_module(property_id, 'maintenance'::text)));
create policy "hotel_maintenance_plans_select_access" on "public"."hotel_maintenance_plans" as PERMISSIVE for SELECT to authenticated using ((private.user_has_property_access(property_id) AND private.property_has_module(property_id, 'maintenance'::text)));
create policy "hotel_maintenance_plans_write_access" on "public"."hotel_maintenance_plans" as PERMISSIVE for ALL to authenticated using ((private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'maintenance'::text]) AND private.property_has_module(property_id, 'maintenance'::text))) with check ((private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'maintenance'::text]) AND private.property_has_module(property_id, 'maintenance'::text)));
create policy "hotel_maintenance_tickets_delete_access" on "public"."hotel_maintenance_tickets" as PERMISSIVE for DELETE to authenticated using ((private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]) AND private.property_has_module(property_id, 'maintenance'::text)));
create policy "hotel_maintenance_tickets_insert_access" on "public"."hotel_maintenance_tickets" as PERMISSIVE for INSERT to authenticated with check ((private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text]) AND private.property_has_module(property_id, 'maintenance'::text)));
create policy "hotel_maintenance_tickets_select_access" on "public"."hotel_maintenance_tickets" as PERMISSIVE for SELECT to authenticated using ((private.user_has_property_access(property_id) AND private.property_has_module(property_id, 'maintenance'::text)));
create policy "hotel_maintenance_tickets_update_access" on "public"."hotel_maintenance_tickets" as PERMISSIVE for UPDATE to authenticated using ((private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text]) AND private.property_has_module(property_id, 'maintenance'::text))) with check ((private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text]) AND private.property_has_module(property_id, 'maintenance'::text)));
create policy "hotel_maintenance_vendors_select_access" on "public"."hotel_maintenance_vendors" as PERMISSIVE for SELECT to authenticated using ((private.user_has_property_access(property_id) AND private.property_has_module(property_id, 'maintenance'::text)));
create policy "hotel_maintenance_vendors_write_access" on "public"."hotel_maintenance_vendors" as PERMISSIVE for ALL to authenticated using ((private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'maintenance'::text]) AND private.property_has_module(property_id, 'maintenance'::text))) with check ((private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'maintenance'::text]) AND private.property_has_module(property_id, 'maintenance'::text)));
create policy "hotel_message_templates_delete_access" on "public"."hotel_message_templates" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_message_templates_insert_access" on "public"."hotel_message_templates" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_access(property_id));
create policy "hotel_message_templates_select_access" on "public"."hotel_message_templates" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_message_templates_update_access" on "public"."hotel_message_templates" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_access(property_id)) with check (private.user_has_property_access(property_id));
create policy "hotel_module_catalog_authenticated_read" on "public"."hotel_module_catalog" as PERMISSIVE for SELECT to authenticated using (true);
create policy "hotel_no_show_history_insert_frontdesk" on "public"."hotel_no_show_history" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'reception'::text, 'night_audit'::text]));
create policy "hotel_no_show_history_select_access" on "public"."hotel_no_show_history" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_notification_reads_delete_own" on "public"."hotel_notification_reads" as PERMISSIVE for DELETE to authenticated using (((user_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM hotel_operational_notifications n
  WHERE ((n.id = hotel_notification_reads.notification_id) AND private.user_has_property_access(n.property_id))))));
create policy "hotel_notification_reads_insert_own" on "public"."hotel_notification_reads" as PERMISSIVE for INSERT to authenticated with check (((user_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM hotel_operational_notifications n
  WHERE ((n.id = hotel_notification_reads.notification_id) AND private.user_has_property_access(n.property_id))))));
create policy "hotel_notification_reads_select_own" on "public"."hotel_notification_reads" as PERMISSIVE for SELECT to authenticated using (((user_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM hotel_operational_notifications n
  WHERE ((n.id = hotel_notification_reads.notification_id) AND private.user_has_property_access(n.property_id))))));
create policy "hotel_olivia_memory_property_select" on "public"."hotel_olivia_memory" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_onboarding_projects_insert_access" on "public"."hotel_onboarding_projects" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_onboarding_projects_select_access" on "public"."hotel_onboarding_projects" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_onboarding_projects_update_access" on "public"."hotel_onboarding_projects" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_operation_events_insert_access" on "public"."hotel_operation_events" as PERMISSIVE for INSERT to public with check (((actor_id = auth.uid()) AND private.user_has_property_access(property_id)));
create policy "hotel_operation_events_select_access" on "public"."hotel_operation_events" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_operational_events_select_access" on "public"."hotel_operational_events" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_operational_notifications_select_property" on "public"."hotel_operational_notifications" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_os_settings_delete_owner" on "public"."hotel_os_settings" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text]));
create policy "hotel_os_settings_insert_management" on "public"."hotel_os_settings" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_os_settings_select_access" on "public"."hotel_os_settings" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_os_settings_update_management" on "public"."hotel_os_settings" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_ota_prepayments_delete_operational" on "public"."hotel_ota_prepayments" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_ota_prepayments_insert_operational" on "public"."hotel_ota_prepayments" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_ota_prepayments_select_access" on "public"."hotel_ota_prepayments" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_ota_prepayments_update_operational" on "public"."hotel_ota_prepayments" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_packages_delete_access" on "public"."hotel_packages" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_packages_insert_access" on "public"."hotel_packages" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_access(property_id));
create policy "hotel_packages_select_access" on "public"."hotel_packages" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_packages_update_access" on "public"."hotel_packages" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_access(property_id)) with check (private.user_has_property_access(property_id));
create policy "hotel_partners_delete_access" on "public"."hotel_partners" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text]));
create policy "hotel_partners_insert_access" on "public"."hotel_partners" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text]));
create policy "hotel_partners_select_access" on "public"."hotel_partners" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_partners_update_access" on "public"."hotel_partners" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'revenue'::text, 'night_audit'::text]));
create policy "hotel_payment_connections_delete_management" on "public"."hotel_payment_connections" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_payment_connections_insert_management" on "public"."hotel_payment_connections" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_payment_connections_select_access" on "public"."hotel_payment_connections" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_payment_connections_update_management" on "public"."hotel_payment_connections" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_payment_requests_delete_operational" on "public"."hotel_payment_requests" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_payment_requests_insert_operational" on "public"."hotel_payment_requests" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_payment_requests_select_access" on "public"."hotel_payment_requests" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_payment_requests_update_operational" on "public"."hotel_payment_requests" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "hotel_plan_catalog_authenticated_read" on "public"."hotel_plan_catalog" as PERMISSIVE for SELECT to authenticated using (true);
create policy "hotel_plan_modules_authenticated_read" on "public"."hotel_plan_modules" as PERMISSIVE for SELECT to authenticated using (true);
create policy "hotel_planning_operation_log_insert_staff" on "public"."hotel_planning_operation_log" as PERMISSIVE for INSERT to authenticated with check (((created_by = ( SELECT auth.uid() AS uid)) AND private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'reception'::text])));
create policy "hotel_planning_operation_log_select_access" on "public"."hotel_planning_operation_log" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_planning_operation_log_update_staff" on "public"."hotel_planning_operation_log" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'reception'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'reception'::text]));
create policy "hotel_planning_restrictions_delete_management" on "public"."hotel_planning_restrictions" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'revenue'::text]));
create policy "hotel_planning_restrictions_insert_management" on "public"."hotel_planning_restrictions" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'revenue'::text]));
create policy "hotel_planning_restrictions_select_access" on "public"."hotel_planning_restrictions" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_planning_restrictions_update_management" on "public"."hotel_planning_restrictions" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'revenue'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'revenue'::text]));
create policy "hotel_playbook_categories_select_access" on "public"."hotel_playbook_categories" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_playbook_categories_write_management" on "public"."hotel_playbook_categories" as PERMISSIVE for ALL to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_playbooks_select_access" on "public"."hotel_playbooks" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_playbooks_write_management" on "public"."hotel_playbooks" as PERMISSIVE for ALL to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_pricelabs_connections_manage" on "public"."hotel_pricelabs_connections" as PERMISSIVE for ALL to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'revenue'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'revenue'::text]));
create policy "hotel_pricelabs_connections_select_access" on "public"."hotel_pricelabs_connections" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_pricelabs_events_select_access" on "public"."hotel_pricelabs_events" as PERMISSIVE for SELECT to authenticated using (((property_id IS NOT NULL) AND private.user_has_property_access(property_id)));
create policy "hotel_pricelabs_listings_manage" on "public"."hotel_pricelabs_listings" as PERMISSIVE for ALL to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'revenue'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'revenue'::text]));
create policy "hotel_pricelabs_listings_select_access" on "public"."hotel_pricelabs_listings" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hl_feedback_admin_update" on "public"."hotel_product_feedback" as PERMISSIVE for UPDATE to authenticated using (( SELECT hl_is_platform_admin() AS hl_is_platform_admin)) with check (( SELECT hl_is_platform_admin() AS hl_is_platform_admin));
create policy "hl_feedback_create" on "public"."hotel_product_feedback" as PERMISSIVE for INSERT to authenticated with check (((created_by = ( SELECT auth.uid() AS uid)) AND private.user_has_property_access(property_id) AND (status = 'received'::text) AND (support_note IS NULL)));
create policy "hl_feedback_read" on "public"."hotel_product_feedback" as PERMISSIVE for SELECT to authenticated using ((private.user_has_property_access(property_id) OR ( SELECT hl_is_platform_admin() AS hl_is_platform_admin)));
create policy "hotel_rate_calendar_delete_management" on "public"."hotel_rate_calendar" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'revenue'::text]));
create policy "hotel_rate_calendar_insert_management" on "public"."hotel_rate_calendar" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'revenue'::text]));
create policy "hotel_rate_calendar_select_access" on "public"."hotel_rate_calendar" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_rate_calendar_update_management" on "public"."hotel_rate_calendar" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'revenue'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'revenue'::text]));
create policy "hotel_report_sheet_preferences_delete_access" on "public"."hotel_report_sheet_preferences" as PERMISSIVE for DELETE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text]));
create policy "hotel_report_sheet_preferences_insert_access" on "public"."hotel_report_sheet_preferences" as PERMISSIVE for INSERT to public with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text]));
create policy "hotel_report_sheet_preferences_select_access" on "public"."hotel_report_sheet_preferences" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_report_sheet_preferences_update_access" on "public"."hotel_report_sheet_preferences" as PERMISSIVE for UPDATE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text]));
create policy "hotel_report_sheet_rows_delete_access" on "public"."hotel_report_sheet_rows" as PERMISSIVE for DELETE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text]));
create policy "hotel_report_sheet_rows_insert_access" on "public"."hotel_report_sheet_rows" as PERMISSIVE for INSERT to public with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text]));
create policy "hotel_report_sheet_rows_select_access" on "public"."hotel_report_sheet_rows" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_report_sheet_rows_update_access" on "public"."hotel_report_sheet_rows" as PERMISSIVE for UPDATE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'night_audit'::text]));
create policy "hotel_reservation_documents_delete_operational" on "public"."hotel_reservation_documents" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_auditor'::text]));
create policy "hotel_reservation_documents_insert_operational" on "public"."hotel_reservation_documents" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_auditor'::text]));
create policy "hotel_reservation_documents_select_access" on "public"."hotel_reservation_documents" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_reservation_events_insert_access" on "public"."hotel_reservation_events" as PERMISSIVE for INSERT to authenticated with check ((private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'reception'::text, 'night_audit'::text]) AND (EXISTS ( SELECT 1
   FROM reservas r
  WHERE ((r.id = hotel_reservation_events.reservation_id) AND (r.property_id = hotel_reservation_events.property_id)))) AND ((actor_user_id IS NULL) OR (actor_user_id = auth.uid()))));
create policy "hotel_reservation_events_select_access" on "public"."hotel_reservation_events" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_reservation_guests_delete_access" on "public"."hotel_reservation_guests" as PERMISSIVE for DELETE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'night_audit'::text, 'admin'::text]));
create policy "hotel_reservation_guests_insert_access" on "public"."hotel_reservation_guests" as PERMISSIVE for INSERT to public with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'night_audit'::text, 'admin'::text]));
create policy "hotel_reservation_guests_select_access" on "public"."hotel_reservation_guests" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_reservation_guests_update_access" on "public"."hotel_reservation_guests" as PERMISSIVE for UPDATE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'night_audit'::text, 'admin'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'night_audit'::text, 'admin'::text]));
create policy "hotel_reservation_messages_insert_access" on "public"."hotel_reservation_messages" as PERMISSIVE for INSERT to authenticated with check ((private.user_has_property_access(property_id) AND (EXISTS ( SELECT 1
   FROM reservas r
  WHERE ((r.id = hotel_reservation_messages.reservation_id) AND (r.property_id = r.property_id))))));
create policy "hotel_reservation_messages_select_access" on "public"."hotel_reservation_messages" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_reservation_operation_discounts_read" on "public"."hotel_reservation_operation_discounts" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'reception'::text]));
create policy "hotel_resources_delete_access" on "public"."hotel_resources" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'revenue'::text]));
create policy "hotel_resources_insert_access" on "public"."hotel_resources" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'revenue'::text]));
create policy "hotel_resources_select_access" on "public"."hotel_resources" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_resources_update_access" on "public"."hotel_resources" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'revenue'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'housekeeping'::text, 'maintenance'::text, 'revenue'::text]));
create policy "hotel_revenue_recommendations_select_access" on "public"."hotel_revenue_recommendations" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_revenue_recommendations_update_revenue" on "public"."hotel_revenue_recommendations" as PERMISSIVE for UPDATE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'revenue'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'revenue'::text]));
create policy "hotel_revenue_recommendations_write_revenue" on "public"."hotel_revenue_recommendations" as PERMISSIVE for INSERT to public with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'revenue'::text]));
create policy "hotel_role_permissions_delete_owner" on "public"."hotel_role_permissions" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text]));
create policy "hotel_role_permissions_insert_owner" on "public"."hotel_role_permissions" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text]));
create policy "hotel_role_permissions_select_access" on "public"."hotel_role_permissions" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_role_permissions_update_owner" on "public"."hotel_role_permissions" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text]));
create policy "hotel_room_block_events_select_access" on "public"."hotel_room_block_events" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "room_types_delete_management" on "public"."hotel_room_types" as PERMISSIVE for DELETE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "room_types_insert_management" on "public"."hotel_room_types" as PERMISSIVE for INSERT to public with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "room_types_select_access" on "public"."hotel_room_types" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "room_types_update_management" on "public"."hotel_room_types" as PERMISSIVE for UPDATE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "hotel_subscription_requests_cancel_owner" on "public"."hotel_subscription_requests" as PERMISSIVE for UPDATE to public using ((private.user_has_property_role(property_id, ARRAY['owner'::text]) AND (status = 'pending'::text))) with check ((private.user_has_property_role(property_id, ARRAY['owner'::text]) AND (status = 'canceled'::text)));
create policy "hotel_subscription_requests_insert_owner" on "public"."hotel_subscription_requests" as PERMISSIVE for INSERT to public with check ((private.user_has_property_role(property_id, ARRAY['owner'::text]) AND (requested_by = auth.uid())));
create policy "hotel_subscription_requests_select_owner" on "public"."hotel_subscription_requests" as PERMISSIVE for SELECT to public using (private.user_has_property_role(property_id, ARRAY['owner'::text]));
create policy "hotel_subscriptions_select_access" on "public"."hotel_subscriptions" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hl_support_message_create" on "public"."hotel_support_messages" as PERMISSIVE for INSERT to authenticated with check (((sender_user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM hotel_support_threads t
  WHERE ((t.id = hotel_support_messages.thread_id) AND (t.property_id = hotel_support_messages.property_id) AND (t.status <> ALL (ARRAY['resolved'::text, 'closed'::text]))))) AND (((sender_kind = 'hotel'::text) AND private.user_has_property_access(property_id)) OR ((sender_kind = 'support'::text) AND ( SELECT hl_is_platform_admin() AS hl_is_platform_admin)))));
create policy "hl_support_message_read" on "public"."hotel_support_messages" as PERMISSIVE for SELECT to authenticated using ((private.user_has_property_access(property_id) OR ( SELECT hl_is_platform_admin() AS hl_is_platform_admin)));
create policy "hl_support_thread_admin_update" on "public"."hotel_support_threads" as PERMISSIVE for UPDATE to authenticated using (( SELECT hl_is_platform_admin() AS hl_is_platform_admin)) with check (( SELECT hl_is_platform_admin() AS hl_is_platform_admin));
create policy "hl_support_thread_create" on "public"."hotel_support_threads" as PERMISSIVE for INSERT to authenticated with check (((created_by = ( SELECT auth.uid() AS uid)) AND private.user_has_property_access(property_id) AND (status = 'waiting_support'::text)));
create policy "hl_support_thread_read" on "public"."hotel_support_threads" as PERMISSIVE for SELECT to authenticated using ((private.user_has_property_access(property_id) OR ( SELECT hl_is_platform_admin() AS hl_is_platform_admin)));
create policy "hotel_upsell_catalog_delete_access" on "public"."hotel_upsell_catalog" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'revenue'::text]));
create policy "hotel_upsell_catalog_insert_access" on "public"."hotel_upsell_catalog" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'revenue'::text]));
create policy "hotel_upsell_catalog_select_access" on "public"."hotel_upsell_catalog" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_upsell_catalog_update_access" on "public"."hotel_upsell_catalog" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'revenue'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'revenue'::text]));
create policy "hotel_user_preferences_delete_own" on "public"."hotel_user_preferences" as PERMISSIVE for DELETE to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) AND private.user_has_property_access(property_id)));
create policy "hotel_user_preferences_insert_own" on "public"."hotel_user_preferences" as PERMISSIVE for INSERT to authenticated with check (((user_id = ( SELECT auth.uid() AS uid)) AND private.user_has_property_access(property_id)));
create policy "hotel_user_preferences_select_own" on "public"."hotel_user_preferences" as PERMISSIVE for SELECT to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) AND private.user_has_property_access(property_id)));
create policy "hotel_user_preferences_update_own" on "public"."hotel_user_preferences" as PERMISSIVE for UPDATE to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) AND private.user_has_property_access(property_id))) with check (((user_id = ( SELECT auth.uid() AS uid)) AND private.user_has_property_access(property_id)));
create policy "hotel_vehicles_delete_manager" on "public"."hotel_vehicles" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_vehicles_insert_operational" on "public"."hotel_vehicles" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'reception'::text, 'night_audit'::text, 'night_auditor'::text]));
create policy "hotel_vehicles_select_access" on "public"."hotel_vehicles" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_vehicles_update_operational" on "public"."hotel_vehicles" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'reception'::text, 'night_audit'::text, 'night_auditor'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'reception'::text, 'night_audit'::text, 'night_auditor'::text]));
create policy "hotel_visitors_delete_manager" on "public"."hotel_visitors" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_visitors_insert_operational" on "public"."hotel_visitors" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'reception'::text, 'night_audit'::text, 'night_auditor'::text]));
create policy "hotel_visitors_select_access" on "public"."hotel_visitors" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_visitors_update_operational" on "public"."hotel_visitors" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'reception'::text, 'night_audit'::text, 'night_auditor'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text, 'reception'::text, 'night_audit'::text, 'night_auditor'::text]));
create policy "hotel_vouchers_select_access" on "public"."hotel_vouchers" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_vouchers_write_access" on "public"."hotel_vouchers" as PERMISSIVE for ALL to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text]));
create policy "hotel_web_checkins_delete_access" on "public"."hotel_web_checkins" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'night_audit'::text]));
create policy "hotel_web_checkins_insert_access" on "public"."hotel_web_checkins" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'night_audit'::text]));
create policy "hotel_web_checkins_select_access" on "public"."hotel_web_checkins" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_web_checkins_update_access" on "public"."hotel_web_checkins" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'night_audit'::text]));
create policy "hotel_web_events_select" on "public"."hotel_web_events" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_website_ai_actions_insert" on "public"."hotel_website_ai_actions" as PERMISSIVE for INSERT to public with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_website_ai_actions_select" on "public"."hotel_website_ai_actions" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_website_ai_actions_update" on "public"."hotel_website_ai_actions" as PERMISSIVE for UPDATE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_website_revisions_insert" on "public"."hotel_website_revisions" as PERMISSIVE for INSERT to public with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_website_revisions_select" on "public"."hotel_website_revisions" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "hotel_websites_manage" on "public"."hotel_websites" as PERMISSIVE for ALL to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "hotel_websites_select_access" on "public"."hotel_websites" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_withdrawal_requests_select_access" on "public"."hotel_withdrawal_requests" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "hotel_withdrawal_requests_update_staff" on "public"."hotel_withdrawal_requests" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'reception'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'reception'::text]));
create policy "inbox_conversations_select_member" on "public"."inbox_conversations" as PERMISSIVE for SELECT to public using ((EXISTS ( SELECT 1
   FROM property_members pm
  WHERE ((pm.property_id = inbox_conversations.property_id) AND (pm.user_id = auth.uid())))));
create policy "inbox_conversations_update_member" on "public"."inbox_conversations" as PERMISSIVE for UPDATE to authenticated using ((EXISTS ( SELECT 1
   FROM property_members pm
  WHERE ((pm.property_id = inbox_conversations.property_id) AND (pm.user_id = auth.uid()))))) with check ((EXISTS ( SELECT 1
   FROM property_members pm
  WHERE ((pm.property_id = inbox_conversations.property_id) AND (pm.user_id = auth.uid())))));
create policy "inbox_messages_select_member" on "public"."inbox_messages" as PERMISSIVE for SELECT to public using ((EXISTS ( SELECT 1
   FROM (inbox_conversations c
     JOIN property_members pm ON ((pm.property_id = c.property_id)))
  WHERE ((c.id = inbox_messages.conversation_id) AND (pm.user_id = auth.uid())))));
create policy "instagram_webhook_events_deny_clients" on "public"."instagram_webhook_events" as RESTRICTIVE for ALL to anon,authenticated using (false) with check (false);
create policy "integration_connections_select_member" on "public"."integration_connections" as PERMISSIVE for SELECT to public using ((EXISTS ( SELECT 1
   FROM property_members pm
  WHERE ((pm.property_id = integration_connections.property_id) AND (pm.user_id = auth.uid())))));
create policy "legacy_payments_delete_management" on "public"."pagos" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'admin'::text]));
create policy "legacy_payments_insert_operational" on "public"."pagos" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "legacy_payments_select_access" on "public"."pagos" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "legacy_payments_update_operational" on "public"."pagos" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'admin'::text, 'night_audit'::text]));
create policy "Users can update own profile" on "public"."profiles" as PERMISSIVE for UPDATE to authenticated using ((id = auth.uid())) with check ((id = auth.uid()));
create policy "Users can view own profile" on "public"."profiles" as PERMISSIVE for SELECT to authenticated using ((id = auth.uid()));
create policy "profiles_select_access" on "public"."profiles" as PERMISSIVE for SELECT to authenticated using (private.user_can_view_profile(id));
create policy "properties_delete_owner" on "public"."properties" as PERMISSIVE for DELETE to authenticated using ((owner_id = ( SELECT auth.uid() AS uid)));
create policy "properties_insert_owner" on "public"."properties" as PERMISSIVE for INSERT to authenticated with check ((owner_id = ( SELECT auth.uid() AS uid)));
create policy "properties_select_access" on "public"."properties" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(id));
create policy "properties_update_owner" on "public"."properties" as PERMISSIVE for UPDATE to authenticated using ((owner_id = ( SELECT auth.uid() AS uid))) with check ((owner_id = ( SELECT auth.uid() AS uid)));
create policy "property_members_delete_owner" on "public"."property_members" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text]));
create policy "property_members_insert_owner" on "public"."property_members" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text]));
create policy "property_members_select_access" on "public"."property_members" as PERMISSIVE for SELECT to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) OR private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text])));
create policy "property_members_update_owner" on "public"."property_members" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text]));
create policy "property_settings_insert_management" on "public"."property_settings" as PERMISSIVE for INSERT to public with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "property_settings_select_access" on "public"."property_settings" as PERMISSIVE for SELECT to public using (private.user_has_property_access(property_id));
create policy "property_settings_update_management" on "public"."property_settings" as PERMISSIVE for UPDATE to public using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "legacy_reservations_delete_management" on "public"."reservas" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "legacy_reservations_insert_operational" on "public"."reservas" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'night_audit'::text]));
create policy "legacy_reservations_select_access" on "public"."reservas" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "legacy_reservations_update_operational" on "public"."reservas" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'night_audit'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text, 'night_audit'::text]));
create policy "reservations_delete_management" on "public"."reservations" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "reservations_insert_operational" on "public"."reservations" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text]));
create policy "reservations_select_access" on "public"."reservations" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "reservations_update_operational" on "public"."reservations" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text, 'reception'::text]));
create policy "units_delete_management" on "public"."units" as PERMISSIVE for DELETE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "units_insert_management" on "public"."units" as PERMISSIVE for INSERT to authenticated with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
create policy "units_select_access" on "public"."units" as PERMISSIVE for SELECT to authenticated using (private.user_has_property_access(property_id));
create policy "units_update_management" on "public"."units" as PERMISSIVE for UPDATE to authenticated using (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text])) with check (private.user_has_property_role(property_id, ARRAY['owner'::text, 'manager'::text]));
