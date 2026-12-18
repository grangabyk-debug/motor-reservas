create or replace function private.hl_catalog_access(pid uuid,feature text) returns boolean language sql stable security definer set search_path='' as $$
 with sub as (select * from public.hotel_subscriptions where property_id=pid order by created_at desc,id desc limit 1)
 select exists(select from public.hotel_module_catalog where module_code=feature and active)
 and exists(select from public.properties where id=pid)
 and (feature not in ('website_booking','booking_engine') or exists(select from sub where plan_code='base'))
 and not exists(select from sub where not coalesce(status='active' or (status='trialing' and trial_ends_at>now()) or (status='grace' and grace_ends_at>now()),false))
 and (feature in ('core_pms','finance','housekeeping','groups','maintenance','purchasing')
 or coalesce((select enabled from public.hotel_feature_entitlements where property_id=pid and feature_code=feature order by updated_at desc limit 1),
 exists(select from sub join public.hotel_plan_modules pm using(plan_code) where sub.plan_code<>'base' and pm.enabled and pm.module_code=feature)))
$$;
