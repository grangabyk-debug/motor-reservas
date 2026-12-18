create or replace function public.hl_worker_claim(p_ticket uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare j private.hl_channel_runs%rowtype; pid uuid;
begin
 update private.hl_channel_runs set ticket=null,lease=gen_random_uuid(),expires=now()+interval '85 seconds'
 where ticket=p_ticket and expires>now() and private.hl_channel_ready(hub,external_id)
 returning * into j;
 if not found then return null; end if;
 select property_id into strict pid from public.hotel_channel_hubs where id=j.hub;
 return jsonb_build_object('lease',j.lease,'pid',pid,'property',j.external_id,
  'key',(select decrypted_secret from vault.decrypted_secrets where name='hl_channex_staging'));
end $$;
revoke all on function public.hl_worker_claim(uuid) from public,anon,authenticated;
grant execute on function public.hl_worker_claim(uuid) to service_role;
