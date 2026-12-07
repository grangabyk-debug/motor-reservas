-- Candidate, not a production migration. Apply only to disposable QA until full review.
begin;
create or replace function private.hl_operational_account_enabled(p_property_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
 select private.user_has_property_access(p_property_id)
 and not exists(select 1 from public.platform_property_controls c where c.property_id=p_property_id and (not c.account_enabled or c.maintenance_mode))
 and coalesce((select case when s.plan_code='base' then
   s.status='active' or (s.status='trialing' and coalesce(s.trial_ends_at>now(),false)) or (s.status='grace' and coalesce(s.grace_ends_at>now(),false))
   else true end from public.hotel_subscriptions s where s.property_id=p_property_id order by s.created_at desc,s.id desc limit 1),true)
$$;
revoke all on function private.hl_operational_account_enabled(uuid) from public,anon;
grant execute on function private.hl_operational_account_enabled(uuid) to authenticated;
CREATE OR REPLACE FUNCTION private.hl_membership_role(p_property_id uuid, p_roles text[])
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
revoke all on function private.hl_membership_role(uuid,text[]) from public,anon;
grant execute on function private.hl_membership_role(uuid,text[]) to authenticated;
create or replace function private.user_has_property_role(p_property_id uuid,p_roles text[])
returns boolean language sql stable security definer set search_path = ''
as $$ select private.hl_membership_role(p_property_id,p_roles) and private.hl_operational_account_enabled(p_property_id) $$;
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
  if not private.hl_operational_account_enabled(p_property_id) then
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
CREATE OR REPLACE FUNCTION public.hl_property_subscription_snapshot(p_property_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
select case
  when not private.user_has_property_access(p_property_id) then jsonb_build_object('error','forbidden')
  else jsonb_build_object(
    'plans', coalesce((
      select jsonb_agg(to_jsonb(pc) order by pc.sort_order,pc.plan_code)
      from public.hotel_plan_catalog pc
      where pc.active
    ),'[]'::jsonb),
    'modules', coalesce((
      select jsonb_agg(to_jsonb(mc) order by mc.sort_order,mc.module_code)
      from public.hotel_module_catalog mc
      where mc.active
    ),'[]'::jsonb),
    'plan_modules', coalesce((
      select jsonb_agg(to_jsonb(pm) order by pm.plan_code,pm.module_code)
      from public.hotel_plan_modules pm
      where pm.enabled
    ),'[]'::jsonb),
    'subscription', (
      select to_jsonb(s)
      from public.hotel_subscriptions s
      where s.property_id=p_property_id
      order by s.created_at desc
      limit 1
    ),
    'entitlements', coalesce((
      select jsonb_agg(to_jsonb(e) order by e.feature_code)
      from public.hotel_feature_entitlements e
      where e.property_id=p_property_id
    ),'[]'::jsonb),
    'requests', case when private.hl_membership_role(p_property_id,array['owner']::text[]) then coalesce((
      select jsonb_agg(to_jsonb(r) order by r.created_at desc)
      from public.hotel_subscription_requests r
      where r.property_id=p_property_id
      limit 10
    ),'[]'::jsonb) else '[]'::jsonb end,
    'resolved_modules', coalesce((
      select jsonb_object_agg(mc.module_code, private.property_has_module(p_property_id,mc.module_code))
      from public.hotel_module_catalog mc
      where mc.active
    ),'{}'::jsonb)
  )
end
$function$;
CREATE OR REPLACE FUNCTION public.hl_request_subscription_change(p_property_id uuid, p_plan_code text, p_billing_cycle text, p_room_tier text, p_requested_modules text[] DEFAULT '{}'::text[], p_trial_requested boolean DEFAULT false, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_id uuid; v_plan text:=lower(trim(coalesce(p_plan_code,''))); v_module text;
begin
  if not private.hl_membership_role(p_property_id,array['owner']::text[]) then raise exception 'forbidden'; end if;
  if not exists(select 1 from public.hotel_plan_catalog where plan_code=v_plan and active) then raise exception 'invalid_plan'; end if;
  if exists(select 1 from public.hotel_subscription_requests where property_id=p_property_id and status='pending') then raise exception 'pending_request_exists'; end if;
  foreach v_module in array coalesce(p_requested_modules,'{}'::text[]) loop
    if not exists(select 1 from public.hotel_module_catalog where module_code=v_module and active) then raise exception 'invalid_module:%',v_module; end if;
  end loop;
  insert into public.hotel_subscription_requests(property_id,requested_by,plan_code,billing_cycle,room_tier,status,note,requested_modules,trial_requested,metadata)
  values(p_property_id,auth.uid(),v_plan,nullif(trim(coalesce(p_billing_cycle,'')),''),nullif(trim(coalesce(p_room_tier,'')),''),'pending',nullif(trim(coalesce(p_note,'')),''),coalesce(p_requested_modules,'{}'::text[]),coalesce(p_trial_requested,false),'{}'::jsonb)
  returning id into v_id;
  return jsonb_build_object('ok',true,'id',v_id);
end
$function$;
CREATE OR REPLACE FUNCTION public.hl_cancel_subscription_request(p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_property uuid;
begin
 select property_id into v_property from public.hotel_subscription_requests where id=p_request_id and status='pending';
 if v_property is null then raise exception 'request_not_found'; end if;
 if not private.hl_membership_role(v_property,array['owner']::text[]) then raise exception 'forbidden'; end if;
 update public.hotel_subscription_requests set status='canceled',updated_at=now() where id=p_request_id;
 return jsonb_build_object('ok',true);
end$function$;
revoke all on function public.hl_request_subscription_change(p_property_id uuid, p_plan_code text, p_billing_cycle text, p_room_tier text, p_requested_modules text[], p_trial_requested boolean, p_note text) from public,anon; grant execute on function public.hl_request_subscription_change(p_property_id uuid, p_plan_code text, p_billing_cycle text, p_room_tier text, p_requested_modules text[], p_trial_requested boolean, p_note text) to authenticated;
revoke all on function public.hl_cancel_subscription_request(p_request_id uuid) from public,anon; grant execute on function public.hl_cancel_subscription_request(p_request_id uuid) to authenticated;
drop policy if exists hl_operational_account_gate on public.alojamientos;
create policy hl_operational_account_gate on public.alojamientos as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.habitaciones;
create policy hl_operational_account_gate on public.habitaciones as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.reservas;
create policy hl_operational_account_gate on public.reservas as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.bloqueos;
create policy hl_operational_account_gate on public.bloqueos as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.pagos;
create policy hl_operational_account_gate on public.pagos as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.reservations;
create policy hl_operational_account_gate on public.reservations as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.units;
create policy hl_operational_account_gate on public.units as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.hotel_cash_sessions;
create policy hl_operational_account_gate on public.hotel_cash_sessions as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.hotel_cash_movements;
create policy hl_operational_account_gate on public.hotel_cash_movements as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.hotel_folios;
create policy hl_operational_account_gate on public.hotel_folios as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.hotel_folio_items;
create policy hl_operational_account_gate on public.hotel_folio_items as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.hotel_folio_payment_allocations;
create policy hl_operational_account_gate on public.hotel_folio_payment_allocations as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.hotel_folio_item_payment_allocations;
create policy hl_operational_account_gate on public.hotel_folio_item_payment_allocations as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.hotel_deposits;
create policy hl_operational_account_gate on public.hotel_deposits as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.hotel_guest_profiles;
create policy hl_operational_account_gate on public.hotel_guest_profiles as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.hotel_reservation_guests;
create policy hl_operational_account_gate on public.hotel_reservation_guests as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.hotel_reservation_events;
create policy hl_operational_account_gate on public.hotel_reservation_events as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.hotel_housekeeping_tasks;
create policy hl_operational_account_gate on public.hotel_housekeeping_tasks as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.hotel_housekeeping_history;
create policy hl_operational_account_gate on public.hotel_housekeeping_history as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.hotel_housekeeping_room_reports;
create policy hl_operational_account_gate on public.hotel_housekeeping_room_reports as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.hotel_accounting_expenses;
create policy hl_operational_account_gate on public.hotel_accounting_expenses as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.hotel_finance_documents;
create policy hl_operational_account_gate on public.hotel_finance_documents as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.hotel_rate_calendar;
create policy hl_operational_account_gate on public.hotel_rate_calendar as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
drop policy if exists hl_operational_account_gate on public.hotel_room_types;
create policy hl_operational_account_gate on public.hotel_room_types as restrictive for all to authenticated using (private.hl_operational_account_enabled(property_id)) with check (private.hl_operational_account_enabled(property_id));
commit;
