-- 06D phase 2: drawer catalogue and exact drawer identity on new shifts.
-- The existing one-open-shift-per-property constraint is deliberately retained.
create table public.hotel_cash_drawers (
 id uuid primary key default extensions.gen_random_uuid(),
 property_id uuid not null references public.properties(id) on delete restrict,
 name text not null check (name=trim(name) and char_length(name) between 1 and 80),
 active boolean not null default true,
 is_default boolean not null default false,
 created_at timestamptz not null default now(),
 unique(id,property_id),
 check(not is_default or active)
);
create unique index hl_cash_drawer_name_uq on public.hotel_cash_drawers(property_id,lower(name));
create unique index hl_cash_drawer_default_uq on public.hotel_cash_drawers(property_id) where is_default;
alter table public.hotel_cash_drawers enable row level security;
revoke all on public.hotel_cash_drawers from public,anon,authenticated;
grant select,insert,update on public.hotel_cash_drawers to authenticated;
grant select,insert,update on public.hotel_cash_drawers to service_role;
create policy cash_drawer_read on public.hotel_cash_drawers for select to authenticated
 using (private.hl_operational_property_role(property_id,array['owner','manager','admin','reception','night_audit']) and private.property_has_module(property_id,'finance'));
create policy cash_drawer_create on public.hotel_cash_drawers for insert to authenticated
 with check (private.hl_operational_property_role(property_id,array['owner','manager','admin']) and private.property_has_module(property_id,'finance') and not is_default);
create policy cash_drawer_edit on public.hotel_cash_drawers for update to authenticated
 using (private.hl_operational_property_role(property_id,array['owner','manager','admin']) and private.property_has_module(property_id,'finance'))
 with check (private.hl_operational_property_role(property_id,array['owner','manager','admin']) and private.property_has_module(property_id,'finance'));
insert into public.hotel_cash_drawers(property_id,name,is_default) select id,'Caja principal',true from public.properties;

create function private.hl_seed_cash_drawer() returns trigger language plpgsql security definer set search_path to '' as $$
begin
 insert into public.hotel_cash_drawers(property_id,name,is_default) values(new.id,'Caja principal',true) on conflict do nothing;
 return new;
end $$;
revoke all on function private.hl_seed_cash_drawer() from public,anon,authenticated;
create trigger hl_seed_cash_drawer_after_property after insert on public.properties for each row execute function private.hl_seed_cash_drawer();

alter table public.hotel_cash_sessions add column drawer_id uuid;
alter table public.hotel_cash_sessions add column drawer_name text;
alter table public.hotel_cash_sessions add constraint hl_cash_session_drawer_property_fk foreign key(drawer_id,property_id) references public.hotel_cash_drawers(id,property_id);
create index hl_cash_sessions_drawer_history_idx on public.hotel_cash_sessions(property_id,drawer_id,closed_at desc);
-- Historical rows remain untouched. NULL drawer means the original single main drawer.
create function private.hl_cash_session_drawer_guard() returns trigger language plpgsql set search_path to '' as $$
declare v_drawer public.hotel_cash_drawers%rowtype;
begin
 if tg_op='UPDATE' then
   if (new.drawer_id,new.drawer_name) is distinct from (old.drawer_id,old.drawer_name) then raise exception 'La caja original de un turno no puede modificarse.'; end if;
   return new;
 end if;
 select d.* into v_drawer from public.hotel_cash_drawers d
 where d.property_id=new.property_id and (d.id=new.drawer_id or (new.drawer_id is null and d.is_default)) and d.active
 for share;
 if not found then raise exception 'Seleccioná una caja activa de esta propiedad.'; end if;
 new.drawer_id:=v_drawer.id;new.drawer_name:=v_drawer.name;
 return new;
end $$;
revoke all on function private.hl_cash_session_drawer_guard() from public,anon,authenticated;
create trigger hl_cash_session_drawer_guard before insert or update on public.hotel_cash_sessions for each row execute function private.hl_cash_session_drawer_guard();

create function private.hl_cash_drawer_guard() returns trigger language plpgsql set search_path to '' as $$
begin
 if tg_op='DELETE' then raise exception 'Las cajas no se eliminan. Desactivalas para conservar el historial.'; end if;
 if (new.id,new.property_id,new.is_default,new.created_at) is distinct from (old.id,old.property_id,old.is_default,old.created_at) then raise exception 'No se puede modificar la identidad de la caja.';end if;
 if old.active and not new.active and exists(select 1 from public.hotel_cash_sessions s where s.property_id=old.property_id and s.status='open' and (s.drawer_id=old.id or (s.drawer_id is null and old.is_default))) then raise exception 'Cerrá el turno antes de desactivar la caja.'; end if;
 return new;
end $$;
revoke all on function private.hl_cash_drawer_guard() from public,anon,authenticated;
create trigger hl_cash_drawer_guard before update or delete on public.hotel_cash_drawers for each row execute function private.hl_cash_drawer_guard();
