-- Preview fallback for a logged-in manager. Only hubs already enrolled by the
-- staging scheduler can run. Never race with an active background lease.
create or replace function public.hl_preview_worker(p_property uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare j private.hl_channel_runs%rowtype;
begin
 update private.hl_channel_runs r set lease=gen_random_uuid(),expires=now()+interval '85 seconds',ticket=null
 from public.hotel_channel_hubs h
 where r.hub=h.id and h.property_id=p_property and h.external_property_id=r.external_id
 and private.hl_channel_ready(h.id,r.external_id)
 and (r.expires is null or r.expires<now())
 and (r.report->>'error'='credentials' or r.report->>'runner'='preview' or r.finished<now()-interval '3 minutes')
 and r.finished<now()-interval '45 seconds'
 returning r.* into j;
 if not found then return null; end if;
 return jsonb_build_object('lease',j.lease,'pid',p_property,'property',j.external_id);
end $$;
revoke all on function public.hl_preview_worker(uuid) from public,anon,authenticated;
grant execute on function public.hl_preview_worker(uuid) to service_role;
