-- Synthetic fixture only; no grants in real hotels.
create table public.hotel_feature_entitlements(property_id uuid,feature_code text,enabled boolean,primary key(property_id,feature_code));
grant select on public.hotel_feature_entitlements to service_role;
