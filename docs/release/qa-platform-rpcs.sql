-- Synthetic local QA; selected RPCs from the database catalog, never run on production.
alter table public.properties alter column id set default gen_random_uuid(), alter column created_at set default now();
alter table public.profiles alter column created_at set default now();
alter table public.property_members alter column created_at set default now();
alter table public.hotel_subscriptions alter column id set default gen_random_uuid(), alter column created_at set default now(), alter column updated_at set default now(), alter column metadata set default '{}'::jsonb;
alter table public.hotel_feature_entitlements alter column id set default gen_random_uuid(), alter column created_at set default now(), alter column updated_at set default now(), alter column metadata set default '{}'::jsonb;
create sequence qa_platform_audit_id;
alter table public.platform_admin_audit_log alter column id set default nextval('qa_platform_audit_id'), alter column created_at set default now();
CREATE OR REPLACE FUNCTION public.hl_my_property_controls()
 RETURNS TABLE(property_id uuid, account_enabled boolean, maintenance_mode boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$ select p.id,coalesce(c.account_enabled,true),coalesce(c.maintenance_mode,false) from public.properties p left join public.platform_property_controls c on c.property_id=p.id where p.owner_id=auth.uid() or exists(select 1 from public.property_members pm where pm.property_id=p.id and pm.user_id=auth.uid()) $function$;
CREATE OR REPLACE FUNCTION public.hl_platform_admin_clear_module_overrides(p_property_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_count integer;
begin
  if not public.hl_is_platform_admin() then raise exception 'forbidden'; end if;
  delete from public.hotel_feature_entitlements where property_id=p_property_id and source='admin';
  get diagnostics v_count = row_count;
  insert into public.platform_admin_audit_log(actor_user_id,property_id,action,payload)
  values(auth.uid(),p_property_id,'module_overrides_cleared',jsonb_build_object('deleted',v_count));
  return jsonb_build_object('ok',true,'deleted',v_count);
end
$function$;
CREATE OR REPLACE FUNCTION public.hl_platform_admin_onboard_property(p_owner_id uuid, p_owner_name text, p_owner_email text, p_property_name text, p_city text, p_plan_code text, p_billing_cycle text, p_room_tier text, p_room_limit integer, p_price_amount numeric, p_price_currency text, p_trial_days integer, p_enabled_modules text[] DEFAULT NULL::text[], p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_property public.properties%rowtype;
  v_now timestamptz:=now();
  v_plan text:=lower(trim(coalesce(p_plan_code,'base')));
  v_cycle text:=lower(trim(coalesce(p_billing_cycle,'monthly')));
  v_trial integer:=greatest(0,least(coalesce(p_trial_days,0),90));
  v_currency text:=upper(coalesce(nullif(trim(p_price_currency),''),'ARS'));
  v_module text;
begin
  if not public.hl_is_platform_admin() then raise exception 'forbidden'; end if;
  if p_owner_id is null then raise exception 'owner_required'; end if;
  if nullif(trim(coalesce(p_property_name,'')),'') is null then raise exception 'property_name_required'; end if;
  if not exists(select 1 from public.hotel_plan_catalog where plan_code=v_plan and active) then raise exception 'invalid_plan'; end if;
  if v_cycle not in ('monthly','annual') then raise exception 'invalid_billing_cycle'; end if;
  if p_room_limit is not null and p_room_limit<1 then raise exception 'invalid_room_limit'; end if;
  if p_price_amount is not null and p_price_amount<0 then raise exception 'invalid_price'; end if;

  if p_enabled_modules is not null then
    foreach v_module in array p_enabled_modules loop
      if not exists(select 1 from public.hotel_module_catalog where module_code=v_module and active) then
        raise exception 'invalid_module:%',v_module;
      end if;
    end loop;
  end if;

  insert into public.profiles(id,full_name,role)
  values(p_owner_id,coalesce(nullif(trim(coalesce(p_owner_name,'')),''),nullif(trim(coalesce(p_owner_email,'')),''),'Propietario'),'owner')
  on conflict(id) do update set full_name=excluded.full_name,role='owner';

  insert into public.properties(name,city,owner_id)
  values(trim(p_property_name),nullif(trim(coalesce(p_city,'')),''),p_owner_id)
  returning * into v_property;

  insert into public.hotel_subscriptions(
    property_id,plan_code,status,billing_cycle,room_tier,room_limit,price_amount,price_currency,
    started_at,trial_starts_at,trial_ends_at,source,metadata
  ) values(
    v_property.id,v_plan,case when v_trial>0 then 'trialing' else 'active' end,v_cycle,
    nullif(trim(coalesce(p_room_tier,'')),''),p_room_limit,p_price_amount,v_currency,
    v_now,case when v_trial>0 then v_now else null end,
    case when v_trial>0 then v_now+make_interval(days=>v_trial) else null end,
    'platform',jsonb_build_object('created_from','platform_onboarding','created_by',auth.uid(),'admin_notes',nullif(trim(coalesce(p_notes,'')),''))
  );

  if p_enabled_modules is not null then
    insert into public.hotel_feature_entitlements(property_id,feature_code,enabled,source,metadata)
    select v_property.id,mc.module_code,(mc.base_required or mc.module_code=any(p_enabled_modules)),'admin',jsonb_build_object('created_from','platform_onboarding','updated_by',auth.uid())
    from public.hotel_module_catalog mc
    where mc.active
    on conflict(property_id,feature_code) do update
      set enabled=excluded.enabled,source=excluded.source,metadata=excluded.metadata,updated_at=v_now;
  end if;

  insert into public.platform_property_controls(property_id,account_enabled,maintenance_mode,notes,updated_at)
  values(v_property.id,true,false,nullif(trim(coalesce(p_notes,'')),''),v_now)
  on conflict(property_id) do update set account_enabled=true,maintenance_mode=false,notes=excluded.notes,updated_at=v_now;

  insert into public.platform_admin_audit_log(actor_user_id,property_id,action,payload)
  values(auth.uid(),v_property.id,'client_onboarded',jsonb_build_object(
    'property_name',v_property.name,'owner_email',lower(trim(coalesce(p_owner_email,''))),
    'plan_code',v_plan,'trial_days',v_trial,'custom_modules',p_enabled_modules
  ));

  return jsonb_build_object(
    'ok',true,
    'property',to_jsonb(v_property),
    'subscription',jsonb_build_object('plan_code',v_plan,'status',case when v_trial>0 then 'trialing' else 'active' end,'trial_ends_at',case when v_trial>0 then v_now+make_interval(days=>v_trial) else null end)
  );
end
$function$;
CREATE OR REPLACE FUNCTION public.hl_platform_admin_properties()
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
select case when not public.hl_is_platform_admin() then jsonb_build_object('error','forbidden') else
  jsonb_build_object(
    'plans',coalesce((select jsonb_agg(to_jsonb(pc) order by pc.sort_order,pc.plan_code) from public.hotel_plan_catalog pc where pc.active),'[]'::jsonb),
    'modules',coalesce((select jsonb_agg(to_jsonb(mc) order by mc.sort_order,mc.module_code) from public.hotel_module_catalog mc where mc.active),'[]'::jsonb),
    'plan_modules',coalesce((select jsonb_agg(to_jsonb(pm) order by pm.plan_code,pm.module_code) from public.hotel_plan_modules pm where pm.enabled),'[]'::jsonb),
    'recent_activity',coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc) from (select * from public.platform_admin_audit_log order by created_at desc limit 40) a),'[]'::jsonb),
    'properties',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',p.id,'name',p.name,'city',p.city,'created_at',p.created_at,
        'account_enabled',coalesce(c.account_enabled,true),'maintenance_mode',coalesce(c.maintenance_mode,false),'notes',c.notes,
        'rooms',(select count(*) from public.habitaciones h where h.property_id=p.id and coalesce(h.activa,true)=true),
        'reservations',(select count(*) from public.reservas r where r.property_id=p.id),
        'future_reservations',(select count(*) from public.reservas r where r.property_id=p.id and r.fecha_salida>=current_date and coalesce(r.estado,'')<>'cancelada'),
        'inhouse',(select count(*) from public.reservas r where r.property_id=p.id and r.fecha_entrada<=current_date and r.fecha_salida>current_date and coalesce(r.estado,'') not in ('cancelada','no_show')),
        'last_reservation_at',(select max(r.created_at) from public.reservas r where r.property_id=p.id),
        'members',(select count(*) from public.property_members m where m.property_id=p.id),
        'open_maintenance',(select count(*) from public.hotel_maintenance_tickets t where t.property_id=p.id and coalesce(t.status,'open') not in ('closed','resolved','cancelled')),
        'engine_enabled',coalesce((select e.enabled from public.hotel_booking_engines e where e.property_id=p.id limit 1),false),
        'engine_slug',(select e.slug from public.hotel_booking_engines e where e.property_id=p.id limit 1),
        'payment_status',coalesce((select pc.status from public.hotel_payment_connections pc where pc.property_id=p.id limit 1),'disconnected'),
        'subscription',(select to_jsonb(s) from public.hotel_subscriptions s where s.property_id=p.id order by s.created_at desc limit 1),
        'entitlements',coalesce((select jsonb_agg(to_jsonb(e) order by e.feature_code) from public.hotel_feature_entitlements e where e.property_id=p.id),'[]'::jsonb),
        'pending_requests',coalesce((select jsonb_agg(to_jsonb(sr) order by sr.created_at desc) from public.hotel_subscription_requests sr where sr.property_id=p.id and sr.status='pending'),'[]'::jsonb)
      ) order by p.created_at desc)
      from public.properties p left join public.platform_property_controls c on c.property_id=p.id
    ),'[]'::jsonb)
  ) end
$function$;
CREATE OR REPLACE FUNCTION public.hl_platform_admin_set_control(p_property_id uuid, p_account_enabled boolean, p_maintenance_mode boolean, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not public.hl_is_platform_admin() then raise exception 'forbidden'; end if;
  insert into public.platform_property_controls(property_id,account_enabled,maintenance_mode,notes,updated_at)
  values(p_property_id,coalesce(p_account_enabled,true),coalesce(p_maintenance_mode,false),nullif(trim(coalesce(p_notes,'')),''),now())
  on conflict(property_id) do update set account_enabled=excluded.account_enabled,maintenance_mode=excluded.maintenance_mode,notes=excluded.notes,updated_at=now();
  insert into public.platform_admin_audit_log(actor_user_id,property_id,action,payload)
  values(auth.uid(),p_property_id,'property_control_updated',jsonb_build_object('account_enabled',coalesce(p_account_enabled,true),'maintenance_mode',coalesce(p_maintenance_mode,false),'notes',nullif(trim(coalesce(p_notes,'')),'')));
  return jsonb_build_object('ok',true);
end
$function$;
CREATE OR REPLACE FUNCTION public.hl_platform_admin_set_subscription(p_property_id uuid, p_plan_code text, p_status text, p_billing_cycle text DEFAULT NULL::text, p_room_tier text DEFAULT NULL::text, p_room_limit integer DEFAULT NULL::integer, p_price_amount numeric DEFAULT NULL::numeric, p_price_currency text DEFAULT 'ARS'::text, p_trial_days integer DEFAULT 0, p_enabled_modules text[] DEFAULT NULL::text[], p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_sub public.hotel_subscriptions%rowtype;
  v_now timestamptz:=now();
  v_plan text:=lower(trim(coalesce(p_plan_code,'base')));
  v_status text:=lower(trim(coalesce(p_status,'inactive')));
  v_module text;
begin
  if not public.hl_is_platform_admin() then raise exception 'forbidden'; end if;
  if not exists(select 1 from public.properties where id=p_property_id) then raise exception 'property_not_found'; end if;
  if not exists(select 1 from public.hotel_plan_catalog where plan_code=v_plan and active) then raise exception 'invalid_plan'; end if;
  if v_status not in ('inactive','active','trialing','grace','past_due','canceled') then raise exception 'invalid_status'; end if;
  if coalesce(p_trial_days,0)<0 or coalesce(p_trial_days,0)>90 then raise exception 'invalid_trial_days'; end if;
  if p_room_limit is not null and p_room_limit<1 then raise exception 'invalid_room_limit'; end if;
  if p_price_amount is not null and p_price_amount<0 then raise exception 'invalid_price'; end if;

  select * into v_sub from public.hotel_subscriptions where property_id=p_property_id order by created_at desc limit 1 for update;
  if found then
    update public.hotel_subscriptions set
      plan_code=v_plan,status=v_status,billing_cycle=nullif(trim(coalesce(p_billing_cycle,'')),''),room_tier=nullif(trim(coalesce(p_room_tier,'')),''),
      room_limit=p_room_limit,price_amount=p_price_amount,price_currency=upper(coalesce(nullif(trim(p_price_currency),''),'ARS')),
      started_at=coalesce(started_at,case when v_status in ('active','trialing') then v_now else null end),
      trial_starts_at=case when v_status='trialing' then v_now else trial_starts_at end,
      trial_ends_at=case when v_status='trialing' then v_now+make_interval(days=>greatest(coalesce(p_trial_days,14),1)) when v_status<>'trialing' then null else trial_ends_at end,
      metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('admin_notes',nullif(trim(coalesce(p_notes,'')),''),'updated_by',auth.uid()),updated_at=v_now
    where id=v_sub.id returning * into v_sub;
  else
    insert into public.hotel_subscriptions(property_id,plan_code,status,billing_cycle,room_tier,room_limit,price_amount,price_currency,started_at,trial_starts_at,trial_ends_at,source,metadata)
    values(p_property_id,v_plan,v_status,nullif(trim(coalesce(p_billing_cycle,'')),''),nullif(trim(coalesce(p_room_tier,'')),''),p_room_limit,p_price_amount,upper(coalesce(nullif(trim(p_price_currency),''),'ARS')),
      case when v_status in ('active','trialing') then v_now else null end,case when v_status='trialing' then v_now else null end,case when v_status='trialing' then v_now+make_interval(days=>greatest(coalesce(p_trial_days,14),1)) else null end,
      'platform',jsonb_build_object('admin_notes',nullif(trim(coalesce(p_notes,'')),''),'updated_by',auth.uid())) returning * into v_sub;
  end if;

  if p_enabled_modules is not null then
    delete from public.hotel_feature_entitlements where property_id=p_property_id and source='admin';
    for v_module in select unnest(p_enabled_modules) loop
      if not exists(select 1 from public.hotel_module_catalog where module_code=v_module and active) then raise exception 'invalid_module:%',v_module; end if;
      insert into public.hotel_feature_entitlements(property_id,feature_code,enabled,source,metadata)
      values(p_property_id,v_module,true,'admin',jsonb_build_object('updated_by',auth.uid()))
      on conflict(property_id,feature_code) do update set enabled=true,source='admin',metadata=excluded.metadata,updated_at=v_now;
    end loop;
    insert into public.hotel_feature_entitlements(property_id,feature_code,enabled,source,metadata)
    select p_property_id,mc.module_code,false,'admin',jsonb_build_object('updated_by',auth.uid()) from public.hotel_module_catalog mc
    where mc.active and not mc.base_required and not (mc.module_code=any(p_enabled_modules))
    on conflict(property_id,feature_code) do update set enabled=false,source='admin',metadata=excluded.metadata,updated_at=v_now;
  end if;

  update public.hotel_subscription_requests set status='approved',updated_at=v_now where property_id=p_property_id and status='pending';
  insert into public.platform_admin_audit_log(actor_user_id,property_id,action,payload)
  values(auth.uid(),p_property_id,'subscription_updated',jsonb_build_object('plan_code',v_plan,'status',v_status,'billing_cycle',p_billing_cycle,'room_tier',p_room_tier,'room_limit',p_room_limit,'price_amount',p_price_amount,'price_currency',upper(coalesce(nullif(trim(p_price_currency),''),'ARS')),'trial_days',coalesce(p_trial_days,0),'modules_explicit',p_enabled_modules is not null,'enabled_modules',coalesce(to_jsonb(p_enabled_modules),'null'::jsonb),'notes',nullif(trim(coalesce(p_notes,'')),'')));
  return jsonb_build_object('ok',true,'subscription',to_jsonb(v_sub));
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
    'requests', case when private.user_has_property_role(p_property_id,array['owner']::text[]) then coalesce((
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
revoke all on function public.hl_my_property_controls() from public,anon; grant execute on function public.hl_my_property_controls() to authenticated;
revoke all on function public.hl_platform_admin_clear_module_overrides(p_property_id uuid) from public,anon; grant execute on function public.hl_platform_admin_clear_module_overrides(p_property_id uuid) to authenticated;
revoke all on function public.hl_platform_admin_onboard_property(p_owner_id uuid, p_owner_name text, p_owner_email text, p_property_name text, p_city text, p_plan_code text, p_billing_cycle text, p_room_tier text, p_room_limit integer, p_price_amount numeric, p_price_currency text, p_trial_days integer, p_enabled_modules text[], p_notes text) from public,anon; grant execute on function public.hl_platform_admin_onboard_property(p_owner_id uuid, p_owner_name text, p_owner_email text, p_property_name text, p_city text, p_plan_code text, p_billing_cycle text, p_room_tier text, p_room_limit integer, p_price_amount numeric, p_price_currency text, p_trial_days integer, p_enabled_modules text[], p_notes text) to authenticated;
revoke all on function public.hl_platform_admin_properties() from public,anon; grant execute on function public.hl_platform_admin_properties() to authenticated;
revoke all on function public.hl_platform_admin_set_control(p_property_id uuid, p_account_enabled boolean, p_maintenance_mode boolean, p_notes text) from public,anon; grant execute on function public.hl_platform_admin_set_control(p_property_id uuid, p_account_enabled boolean, p_maintenance_mode boolean, p_notes text) to authenticated;
revoke all on function public.hl_platform_admin_set_subscription(p_property_id uuid, p_plan_code text, p_status text, p_billing_cycle text, p_room_tier text, p_room_limit integer, p_price_amount numeric, p_price_currency text, p_trial_days integer, p_enabled_modules text[], p_notes text) from public,anon; grant execute on function public.hl_platform_admin_set_subscription(p_property_id uuid, p_plan_code text, p_status text, p_billing_cycle text, p_room_tier text, p_room_limit integer, p_price_amount numeric, p_price_currency text, p_trial_days integer, p_enabled_modules text[], p_notes text) to authenticated;
revoke all on function public.hl_property_subscription_snapshot(p_property_id uuid) from public,anon; grant execute on function public.hl_property_subscription_snapshot(p_property_id uuid) to authenticated;
