-- Match existing price fields. Keep property and role policies unchanged.
grant insert (application_mode), update (application_mode) on public.hotel_direct_rate_plans to authenticated;
notify pgrst,'reload schema';