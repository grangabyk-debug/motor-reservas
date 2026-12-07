-- BORRADOR DE REVISIÓN, NO ES UNA MIGRACIÓN APLICADA.
-- Validar contra el esquema de un proyecto de pruebas aislado y revisar TODAS las políticas/RPC.
-- El rollback final es deliberado. No sustituye la protección de cada endpoint/tabla.
-- No ejecutar en producción como parte de las pruebas.
begin;
insert into public.hotel_plan_modules(plan_code,module_code,enabled)
values ('base','core_pms',true),('base','finance',true),('base','housekeeping',true)
on conflict(plan_code,module_code) do update set enabled=excluded.enabled;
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

  -- El plan de lanzamiento siempre respeta la suscripción más reciente y sus tres módulos.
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
-- Probar con usuarios autenticados de distintas propiedades, planes y estados.
-- Mantener compatibilidad con clientes existentes sin suscripción.
rollback;
