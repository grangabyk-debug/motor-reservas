-- PostgreSQL descartable exclusivo de CI. No contiene datos ni claves de hoteles reales.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create schema private;
create table public.hotel_subscriptions(
 id uuid primary key default gen_random_uuid(), property_id uuid not null, plan_code text not null,
 status text not null, room_limit integer, created_at timestamptz default now(),
 trial_ends_at timestamptz, grace_ends_at timestamptz
);
create table public.hotel_plan_modules(plan_code text,module_code text,enabled boolean, primary key(plan_code,module_code));
create table public.hotel_module_catalog(module_code text primary key,active boolean,base_required boolean);
create table public.hotel_feature_entitlements(property_id uuid,feature_code text,enabled boolean,updated_at timestamptz default now());
create table public.habitaciones(id bigint generated always as identity primary key, property_id uuid not null,activa boolean default true);
create function private.user_has_property_access(p_property_id uuid) returns boolean language sql stable as $$
  select p_property_id::text = current_setting('hl.qa.property',true)
$$;
insert into public.hotel_module_catalog values ('core_pms',true,true),('finance',true,false),('housekeeping',true,false),('ai',true,false),('channel_manager',true,false);
-- Firmas simuladas: sirven exclusivamente para probar GRANT/REVOKE.
create function public.hl_add_room_to_reservation_with_plan_atomic(bigint,jsonb) returns boolean language sql security definer as 'select true';
create function public.hl_change_group_reservation_room_with_plan_atomic(bigint,bigint,bigint,boolean) returns boolean language sql security definer as 'select true';
create function public.hl_change_inhouse_occupancy_room_atomic(bigint,bigint,date,integer,integer,integer,numeric,text) returns boolean language sql security definer as 'select true';
create function public.hl_change_reservation_room_atomic(bigint,bigint,boolean) returns boolean language sql security definer as 'select true';
create function public.hl_extend_group_rooms_with_plan_atomic(bigint,bigint[],date) returns boolean language sql security definer as 'select true';
create function public.hl_extend_reservation_room_atomic(bigint,bigint,date) returns boolean language sql security definer as 'select true';
create function public.hl_merge_reservations_atomic(bigint,bigint) returns boolean language sql security definer as 'select true';
create function public.hl_planning_move_reservation_with_plan_atomic(bigint,bigint,date,date,boolean) returns boolean language sql security definer as 'select true';
create function public.hl_set_group_room_late_checkout_atomic(bigint,bigint,text,numeric) returns boolean language sql security definer as 'select true';
