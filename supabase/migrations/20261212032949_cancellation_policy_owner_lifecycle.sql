
alter table public.hotel_cancellation_policies add column if not exists archived_at timestamptz;
alter table public.hotel_cancellation_policies add constraint hl_policy_archived_inactive check (archived_at is null or (active=false and is_default=false));
create or replace function public.hl_save_cancellation_policy(p_property_id uuid,p_id uuid,p_payload jsonb)
returns public.hotel_cancellation_policies
language plpgsql security invoker set search_path='' as $fn$
declare v public.hotel_cancellation_policies; old_row public.hotel_cancellation_policies; saved public.hotel_cancellation_policies;
begin
 if not private.user_has_property_role(p_property_id,array['owner']::text[]) then raise exception 'No tenés permiso para editar políticas de este hotel.'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_property_id::text,48301));
 v:=jsonb_populate_record(null::public.hotel_cancellation_policies,p_payload);
 if v.property_id is distinct from p_property_id or nullif(btrim(v.name),'') is null or nullif(btrim(v.code),'') is null then raise exception 'Datos de política inválidos.';end if;
 if v.is_default and (not coalesce(v.active,false) or not coalesce(v.visible_in_booking_engine,false)) then raise exception 'La política predeterminada debe estar activa y visible en el motor.';end if;
 if p_id is not null then
   select * into old_row from public.hotel_cancellation_policies where id=p_id and property_id=p_property_id and archived_at is null for update;
   if not found then raise exception 'La política ya no está disponible.';end if;
   if old_row.is_default and not coalesce(v.is_default,false) then raise exception 'Primero elegí otra política predeterminada.';end if;
 end if;
 if v.is_default then
   update public.hotel_cancellation_policies set is_default=false,updated_at=now() where property_id=p_property_id and is_default=true and id is distinct from p_id;
 end if;
 if p_id is null then
   insert into public.hotel_cancellation_policies(property_id,code,name,description,policy_type,language,currency,cancellation_rules,no_show_rule,early_checkout_rule,prepayment_required,prepayment_percent,active,visible_in_booking_engine,is_default,created_by,updated_by)
   values(p_property_id,v.code,v.name,v.description,v.policy_type,v.language,v.currency,v.cancellation_rules,v.no_show_rule,v.early_checkout_rule,v.prepayment_required,v.prepayment_percent,v.active,v.visible_in_booking_engine,v.is_default,auth.uid(),auth.uid()) returning * into saved;
 else
   update public.hotel_cancellation_policies set code=v.code,name=v.name,description=v.description,policy_type=v.policy_type,language=v.language,currency=v.currency,cancellation_rules=v.cancellation_rules,no_show_rule=v.no_show_rule,early_checkout_rule=v.early_checkout_rule,prepayment_required=v.prepayment_required,prepayment_percent=v.prepayment_percent,active=v.active,visible_in_booking_engine=v.visible_in_booking_engine,is_default=v.is_default,updated_by=auth.uid(),updated_at=now()
   where id=p_id and property_id=p_property_id and archived_at is null returning * into saved;
 end if;
 if saved.id is null then raise exception 'No se confirmó el guardado de la política.';end if;
 return saved;
end;
$fn$;
revoke all on function public.hl_save_cancellation_policy(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.hl_save_cancellation_policy(uuid,uuid,jsonb) to authenticated;
create or replace function public.hl_archive_cancellation_policy(p_property_id uuid,p_id uuid)
returns uuid language plpgsql security invoker set search_path='' as $fn$
declare v_id uuid;
begin
 if not private.user_has_property_role(p_property_id,array['owner']::text[]) then raise exception 'No tenés permiso para eliminar políticas de este hotel.';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_property_id::text,48301));
 update public.hotel_cancellation_policies set active=false,is_default=false,archived_at=now(),updated_at=now(),updated_by=auth.uid() where property_id=p_property_id and id=p_id and archived_at is null and is_default=false returning id into v_id;
 if v_id is null then raise exception 'No se pudo eliminar. Si es la predeterminada, primero elegí otra.';end if;
 return v_id;
end;
$fn$;
revoke all on function public.hl_archive_cancellation_policy(uuid,uuid) from public,anon,authenticated;
grant execute on function public.hl_archive_cancellation_policy(uuid,uuid) to authenticated;
notify pgrst,'reload schema';
