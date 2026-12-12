create or replace function public.hl_change_cancellation_policy(p_property_id uuid,p_id uuid,p_payload jsonb,p_replacement_id uuid default null,p_remove boolean default false)
returns public.hotel_cancellation_policies language plpgsql security invoker set search_path='' as $fn$
declare old_row public.hotel_cancellation_policies; replacement public.hotel_cancellation_policies; saved public.hotel_cancellation_policies;
begin
 if not private.user_has_property_role(p_property_id,array['owner']::text[]) then raise exception 'No tenés permiso para editar políticas de este hotel.';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_property_id::text,48301));
 if p_id is not null then
   select * into old_row from public.hotel_cancellation_policies where property_id=p_property_id and id=p_id and archived_at is null for update;
   if not found then raise exception 'La política ya no está disponible.';end if;
 end if;
 if coalesce(old_row.is_default,false) and (p_remove or not coalesce((p_payload->>'is_default')::boolean,false)) then
   select * into replacement from public.hotel_cancellation_policies where property_id=p_property_id and id=p_replacement_id and id<>p_id and active=true and visible_in_booking_engine=true and archived_at is null for update;
   if not found then raise exception 'Elegí otra política activa y visible como predeterminada.';end if;
   perform public.hl_save_cancellation_policy(p_property_id,replacement.id,to_jsonb(replacement)||'{"is_default":true}'::jsonb);
 end if;
 if p_remove then
   if p_id is null then raise exception 'Política inválida.';end if;
   perform public.hl_archive_cancellation_policy(p_property_id,p_id);
   select * into saved from public.hotel_cancellation_policies where property_id=p_property_id and id=p_id;
 else
   saved:=public.hl_save_cancellation_policy(p_property_id,p_id,p_payload);
 end if;
 return saved;
end;
$fn$;
revoke all on function public.hl_change_cancellation_policy(uuid,uuid,jsonb,uuid,boolean) from public,anon,authenticated;
grant execute on function public.hl_change_cancellation_policy(uuid,uuid,jsonb,uuid,boolean) to authenticated;
notify pgrst,'reload schema';
