-- External identifiers must only be assigned by the property-scoped connector.
revoke insert,update,delete on public.hotel_channel_hubs, public.hotel_channel_hub_mappings from authenticated,anon;
grant select,insert,update on public.hotel_channel_hubs to service_role;
grant select,insert on public.hotel_channel_hub_mappings to service_role;
create policy channel_subscription_read on public.hotel_channel_hubs as restrictive for select to authenticated
using (private.property_has_module(property_id,'channel_manager'));
create policy channel_subscription_read on public.hotel_channel_hub_mappings as restrictive for select to authenticated
using (private.property_has_module(property_id,'channel_manager'));
