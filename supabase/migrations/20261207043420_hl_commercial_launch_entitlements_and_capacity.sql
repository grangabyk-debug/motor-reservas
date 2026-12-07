alter table public.hotel_subscriptions drop constraint hotel_subscriptions_plan_code_check, add constraint hotel_subscriptions_plan_code_check check (plan_code in ('essential','pro','total','base','custom'));
alter table public.hotel_subscriptions drop constraint hotel_subscriptions_status_check, add constraint hotel_subscriptions_status_check check (status in ('inactive','trial','active','past_due','canceled','trialing','grace'));
alter table public.hotel_subscription_requests drop constraint hotel_subscription_requests_plan_code_check, add constraint hotel_subscription_requests_plan_code_check check (plan_code in ('essential','pro','total','base','custom'));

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




create or replace function private.hl_enforce_launch_room_capacity()
returns trigger language plpgsql security definer set search_path to ''
as $$
declare
  v_sub public.hotel_subscriptions%rowtype;
  v_count integer;
  v_limit integer;
begin
  if not coalesce(new.activa,true) then return new; end if;
  if tg_op='UPDATE' then
    if coalesce(old.activa,true) and new.property_id=old.property_id then return new; end if;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hl-room-capacity:'||new.property_id::text,0));
  select s.* into v_sub from public.hotel_subscriptions s
    where s.property_id=new.property_id order by s.created_at desc,s.id desc limit 1;
  if not found or v_sub.plan_code is distinct from 'base' then return new; end if;
  v_limit:=least(coalesce(v_sub.room_limit,15),15);
  select count(*) into v_count from public.habitaciones h
    where h.property_id=new.property_id and coalesce(h.activa,true);
  if v_count>=v_limit then
    raise exception using errcode='23514',message=pg_catalog.format('El plan admite hasta %s habitaciones activas.',v_limit);
  end if;
  return new;
end
$$;
revoke all on function private.hl_enforce_launch_room_capacity() from public,anon,authenticated;
drop trigger if exists zz_hl_launch_room_capacity on public.habitaciones;
create trigger zz_hl_launch_room_capacity
before insert or update of activa,property_id on public.habitaciones
for each row execute function private.hl_enforce_launch_room_capacity();

revoke execute on function
 public.hl_add_room_to_reservation_with_plan_atomic(bigint,jsonb),
 public.hl_change_group_reservation_room_with_plan_atomic(bigint,bigint,bigint,boolean),
 public.hl_change_inhouse_occupancy_room_atomic(bigint,bigint,date,integer,integer,integer,numeric,text),
 public.hl_change_reservation_room_atomic(bigint,bigint,boolean),
 public.hl_extend_group_rooms_with_plan_atomic(bigint,bigint[],date),
 public.hl_extend_reservation_room_atomic(bigint,bigint,date),
 public.hl_merge_reservations_atomic(bigint,bigint),
 public.hl_planning_move_reservation_with_plan_atomic(bigint,bigint,date,date,boolean),
 public.hl_set_group_room_late_checkout_atomic(bigint,bigint,text,numeric)
from public,anon;
grant execute on function
 public.hl_add_room_to_reservation_with_plan_atomic(bigint,jsonb),
 public.hl_change_group_reservation_room_with_plan_atomic(bigint,bigint,bigint,boolean),
 public.hl_change_inhouse_occupancy_room_atomic(bigint,bigint,date,integer,integer,integer,numeric,text),
 public.hl_change_reservation_room_atomic(bigint,bigint,boolean),
 public.hl_extend_group_rooms_with_plan_atomic(bigint,bigint[],date),
 public.hl_extend_reservation_room_atomic(bigint,bigint,date),
 public.hl_merge_reservations_atomic(bigint,bigint),
 public.hl_planning_move_reservation_with_plan_atomic(bigint,bigint,date,date,boolean),
 public.hl_set_group_room_late_checkout_atomic(bigint,bigint,text,numeric)
to authenticated,service_role;


