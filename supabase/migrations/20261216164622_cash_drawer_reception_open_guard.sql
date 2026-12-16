-- A cashier may open an active drawer without having permission to edit its catalogue.
-- The private trigger locks the catalogue row, but explicitly rechecks tenant, role and finance entitlement.
create or replace function private.hl_cash_session_drawer_guard() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_drawer public.hotel_cash_drawers%rowtype;
begin
 if tg_op='UPDATE' then
   if (new.drawer_id,new.drawer_name) is distinct from (old.drawer_id,old.drawer_name) then raise exception 'La caja original de un turno no puede modificarse.'; end if;
   return new;
 end if;
 if auth.uid() is not null and not (coalesce(private.hl_operational_property_role(new.property_id,array['owner','manager','admin','reception','night_audit']),false) and coalesce(private.property_has_module(new.property_id,'finance'),false)) then
   raise exception using errcode='42501',message='No tenés permiso para abrir cajas de esta propiedad.';
 end if;
 select d.* into v_drawer from public.hotel_cash_drawers d
 where d.property_id=new.property_id and (d.id=new.drawer_id or (new.drawer_id is null and d.is_default)) and d.active
 for share;
 if not found then raise exception 'Seleccioná una caja activa de esta propiedad.'; end if;
 new.drawer_id:=v_drawer.id;new.drawer_name:=v_drawer.name;
 return new;
end $$;
revoke all on function private.hl_cash_session_drawer_guard() from public,anon,authenticated;