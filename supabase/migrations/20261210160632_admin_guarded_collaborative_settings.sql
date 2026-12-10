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
        'admin_revision',coalesce((select max(a.id) from public.platform_admin_audit_log a where a.property_id=p.id and a.action in ('property_control_updated','subscription_updated','module_overrides_cleared','client_onboarded')),0)::text,'account_enabled',coalesce(c.account_enabled,true),'maintenance_mode',coalesce(c.maintenance_mode,false),'notes',c.notes,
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
create function public.hl_admin_save_guarded(p_property_id uuid,p_expected_revision text,p_operation text,p_values jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare rev text; result jsonb; vals text[];
begin
 if not public.hl_is_platform_admin() then raise exception 'Not authorized' using errcode='42501'; end if;
 if p_property_id is null or not exists(select 1 from public.properties where id=p_property_id) then raise exception 'Hotel no encontrado';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_property_id::text,4711));
 select coalesce(max(a.id),0)::text into rev from public.platform_admin_audit_log a where a.property_id=p_property_id and a.action in ('property_control_updated','subscription_updated','module_overrides_cleared','client_onboarded');
 if rev is distinct from p_expected_revision then raise exception 'Otro administrador modificó este hotel. Actualizá la ficha antes de guardar.' using errcode='40001';end if;
 if p_operation='control' then
 return public.hl_platform_admin_set_control(p_property_id,(p_values->>'p_account_enabled')::boolean,(p_values->>'p_maintenance_mode')::boolean,p_values->>'p_notes');
 elsif p_operation='subscription' then
 if jsonb_typeof(p_values->'p_enabled_modules')='array' then select coalesce(array_agg(value),'{}'::text[]) into vals from jsonb_array_elements_text(p_values->'p_enabled_modules');end if;
 result:=public.hl_platform_admin_set_subscription(p_property_id,p_values->>'p_plan_code',p_values->>'p_status',p_values->>'p_billing_cycle',p_values->>'p_room_tier',(p_values->>'p_room_limit')::integer,(p_values->>'p_price_amount')::numeric,p_values->>'p_price_currency',coalesce((p_values->>'p_trial_days')::integer,0),vals,p_values->>'p_notes');
 if coalesce((p_values->>'clear_overrides')::boolean,false) then perform public.hl_platform_admin_clear_module_overrides(p_property_id);end if;
 return result;
 else raise exception 'Operación inválida';end if;
end $$;
revoke all on function public.hl_admin_save_guarded(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.hl_admin_save_guarded(uuid,text,text,jsonb) to authenticated;
