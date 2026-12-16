-- Housekeeping room-level coordination, independent of sales inventory and task assignments.
create table public.hotel_housekeeping_people (
 id uuid primary key default extensions.gen_random_uuid(),
 property_id uuid not null references public.properties(id) on delete cascade,
 name text not null check(length(trim(name)) between 1 and 120),
 active boolean not null default true,
 created_at timestamptz not null default now(),
 unique(property_id,id)
);
create unique index hl_hk_people_name on public.hotel_housekeeping_people(property_id,lower(trim(name)));
create table public.hotel_housekeeping_room_coordination (
 property_id uuid not null,
 room_id bigint not null,
 person_id uuid,
 do_not_disturb boolean not null default false,
 note text not null default '' check(length(note)<=2000),
 updated_at timestamptz not null default now(),
 primary key(property_id,room_id),
 foreign key(property_id,room_id) references public.habitaciones(property_id,id) on delete cascade,
 foreign key(property_id,person_id) references public.hotel_housekeeping_people(property_id,id)
);
create table public.hotel_housekeeping_preferences (
 property_id uuid primary key references public.properties(id) on delete cascade,
 show_calendar boolean not null default true,
 enable_inspection boolean not null default true,
 updated_at timestamptz not null default now()
);
create table public.hotel_housekeeping_coordination_history (
 id bigint generated always as identity primary key,
 property_id uuid not null,
 room_id bigint not null,
 actor_id uuid,
 before_values jsonb not null,
 after_values jsonb not null,
 changed_at timestamptz not null default now(),
 foreign key(property_id,room_id) references public.habitaciones(property_id,id) on delete cascade
);
create index hl_hk_coord_history_room on public.hotel_housekeeping_coordination_history(property_id,room_id,id desc);
alter table public.hotel_housekeeping_people enable row level security;
revoke all on public.hotel_housekeeping_people from public,anon,authenticated;
grant select on public.hotel_housekeeping_people to authenticated;
create policy hl_hk_people_read on public.hotel_housekeeping_people for select to authenticated using(private.hl_operational_property_role(property_id,array['owner','manager','reception','housekeeping','night_audit']) and private.property_has_module(property_id,'housekeeping'));
alter table public.hotel_housekeeping_room_coordination enable row level security;
revoke all on public.hotel_housekeeping_room_coordination from public,anon,authenticated;
grant select on public.hotel_housekeeping_room_coordination to authenticated;
create policy hl_hk_room_coordination_read on public.hotel_housekeeping_room_coordination for select to authenticated using(private.hl_operational_property_role(property_id,array['owner','manager','reception','housekeeping','night_audit']) and private.property_has_module(property_id,'housekeeping'));
alter table public.hotel_housekeeping_preferences enable row level security;
revoke all on public.hotel_housekeeping_preferences from public,anon,authenticated;
grant select on public.hotel_housekeeping_preferences to authenticated;
create policy hl_hk_preferences_read on public.hotel_housekeeping_preferences for select to authenticated using(private.hl_operational_property_role(property_id,array['owner','manager','reception','housekeeping','night_audit']) and private.property_has_module(property_id,'housekeeping'));
alter table public.hotel_housekeeping_coordination_history enable row level security;
revoke all on public.hotel_housekeeping_coordination_history from public,anon,authenticated;
grant select on public.hotel_housekeeping_coordination_history to authenticated;
create policy hl_hk_coordination_history_read on public.hotel_housekeeping_coordination_history for select to authenticated using(private.hl_operational_property_role(property_id,array['owner','manager','reception','housekeeping','night_audit']) and private.property_has_module(property_id,'housekeeping'));
grant insert(property_id,name),update(name,active) on public.hotel_housekeeping_people to authenticated;
create policy hl_hk_people_create on public.hotel_housekeeping_people for insert to authenticated with check(private.hl_operational_property_role(property_id,array['owner','manager']) and private.property_has_module(property_id,'housekeeping'));
create policy hl_hk_people_edit on public.hotel_housekeeping_people for update to authenticated using(private.hl_operational_property_role(property_id,array['owner','manager']) and private.property_has_module(property_id,'housekeeping')) with check(private.hl_operational_property_role(property_id,array['owner','manager']) and private.property_has_module(property_id,'housekeeping'));
create function public.hl_housekeeping_can_manage(p_property_id uuid) returns boolean language sql stable security invoker set search_path to '' as $$
select auth.uid() is not null and coalesce(private.hl_operational_property_role(p_property_id,array['owner','manager']),false) and coalesce(private.property_has_module(p_property_id,'housekeeping'),false)
$$;
revoke all on function public.hl_housekeeping_can_manage(uuid) from public,anon,authenticated;
grant execute on function public.hl_housekeeping_can_manage(uuid) to authenticated;
create function private.hl_hk_save_preferences(p_property_id uuid,p_show_calendar boolean,p_enable_inspection boolean) returns void language plpgsql security definer set search_path to '' as $$
begin
 if not public.hl_housekeeping_can_manage(p_property_id) or p_show_calendar is null or p_enable_inspection is null then raise exception 'No tenés permiso para modificar preferencias.';end if;
 insert into public.hotel_housekeeping_preferences(property_id,show_calendar,enable_inspection) values(p_property_id,p_show_calendar,p_enable_inspection) on conflict(property_id) do update set show_calendar=excluded.show_calendar,enable_inspection=excluded.enable_inspection,updated_at=now();
end $$;
revoke all on function private.hl_hk_save_preferences(uuid,boolean,boolean) from public,anon,authenticated;
grant execute on function private.hl_hk_save_preferences(uuid,boolean,boolean) to authenticated;
create function public.hl_hk_save_preferences(p_property_id uuid,p_show_calendar boolean,p_enable_inspection boolean) returns void language sql security invoker set search_path to '' as $$select private.hl_hk_save_preferences(p_property_id,p_show_calendar,p_enable_inspection)$$;
revoke all on function public.hl_hk_save_preferences(uuid,boolean,boolean) from public,anon,authenticated;
grant execute on function public.hl_hk_save_preferences(uuid,boolean,boolean) to authenticated;
create function private.hl_hk_coordinate_rooms(p_property_id uuid,p_room_ids bigint[],p_patch jsonb) returns integer language plpgsql security definer set search_path to '' as $$
declare v_id bigint;v_count integer:=0;v_person uuid;v_old public.hotel_housekeeping_room_coordination%rowtype;v_new public.hotel_housekeeping_room_coordination%rowtype;
begin
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','manager','reception','housekeeping','night_audit']),false) or not coalesce(private.property_has_module(p_property_id,'housekeeping'),false) then raise exception using errcode='42501',message='No tenés acceso a limpieza.';end if;
 if coalesce(cardinality(p_room_ids),0) not between 1 and 1000 or jsonb_typeof(p_patch) is distinct from 'object' or p_patch='{}' or (p_patch-array['person_id','note','do_not_disturb'])<>'{}' then raise exception 'Selección o modificación inválida.';end if;
 if p_patch?'person_id' then
  v_person:=nullif(p_patch->>'person_id','')::uuid;
  if v_person is not null and not exists(select 1 from public.hotel_housekeeping_people where property_id=p_property_id and id=v_person and active) then raise exception 'Responsable no disponible.';end if;
 end if;
 if p_patch?'note' and (jsonb_typeof(p_patch->'note') is distinct from 'string' or length(p_patch->>'note')>2000) then raise exception 'Comentario inválido.';end if;
 if p_patch?'do_not_disturb' and jsonb_typeof(p_patch->'do_not_disturb') is distinct from 'boolean' then raise exception 'Indicador inválido.';end if;
 for v_id in select distinct x from unnest(p_room_ids)x order by x loop
  perform 1 from public.habitaciones where property_id=p_property_id and id=v_id and activa for update;
  if not found then raise exception 'Una habitación ya no está disponible.';end if;
  insert into public.hotel_housekeeping_room_coordination(property_id,room_id) values(p_property_id,v_id) on conflict do nothing;
  select * into strict v_old from public.hotel_housekeeping_room_coordination where property_id=p_property_id and room_id=v_id for update;
  update public.hotel_housekeeping_room_coordination set person_id=case when p_patch?'person_id' then v_person else person_id end,note=case when p_patch?'note' then p_patch->>'note' else note end,do_not_disturb=case when p_patch?'do_not_disturb' then (p_patch->>'do_not_disturb')::boolean else do_not_disturb end,updated_at=now() where property_id=p_property_id and room_id=v_id returning * into v_new;
  if (v_old.person_id,v_old.note,v_old.do_not_disturb) is distinct from (v_new.person_id,v_new.note,v_new.do_not_disturb) then
   insert into public.hotel_housekeeping_coordination_history(property_id,room_id,actor_id,before_values,after_values) values(p_property_id,v_id,auth.uid(),to_jsonb(v_old)-'updated_at',to_jsonb(v_new)-'updated_at');
  end if;
  v_count:=v_count+1;
 end loop;
 return v_count;
end $$;
revoke all on function private.hl_hk_coordinate_rooms(uuid,bigint[],jsonb) from public,anon,authenticated;
grant execute on function private.hl_hk_coordinate_rooms(uuid,bigint[],jsonb) to authenticated;
create function public.hl_hk_coordinate_rooms(p_property_id uuid,p_room_ids bigint[],p_patch jsonb) returns integer language sql security invoker set search_path to '' as $$select private.hl_hk_coordinate_rooms(p_property_id,p_room_ids,p_patch)$$;
revoke all on function public.hl_hk_coordinate_rooms(uuid,bigint[],jsonb) from public,anon,authenticated;
grant execute on function public.hl_hk_coordinate_rooms(uuid,bigint[],jsonb) to authenticated;
-- Atomic condition changes using the existing transition and inspection-checklist rules.
create function private.hl_hk_set_conditions(p_property_id uuid,p_rooms jsonb,p_status text,p_checklist jsonb) returns integer language plpgsql security definer set search_path to '' as $$
declare x record; r public.habitaciones%rowtype;v_count integer:=0;
begin
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property_id,array['owner','manager','reception','housekeeping']),false) or not coalesce(private.property_has_module(p_property_id,'housekeeping'),false) then raise exception using errcode='42501',message='No tenés permiso para cambiar condiciones.';end if;
 if jsonb_typeof(p_rooms) is distinct from 'array' or jsonb_array_length(p_rooms) not between 1 and 1000 or p_status not in ('sucia','limpieza','limpia','inspeccionada') then raise exception 'Selección inválida.';end if;
 if p_status='inspeccionada' and exists(select 1 from public.hotel_housekeeping_preferences where property_id=p_property_id and not enable_inspection) then raise exception 'La inspección está deshabilitada.';end if;
 for x in select * from jsonb_to_recordset(p_rooms) as a(id bigint,estado text) order by id loop
  select * into r from public.habitaciones where property_id=p_property_id and id=x.id and activa for update;
  if not found or r.estado is distinct from x.estado then raise exception 'La condición cambió. Actualizá antes de continuar.';end if;
  if r.estado<>p_status then perform public.hl_housekeeping_set_room_state(r.id,p_status,p_checklist,'housekeeping',null);end if;
  v_count:=v_count+1;
 end loop;
 return v_count;
end $$;
revoke all on function private.hl_hk_set_conditions(uuid,jsonb,text,jsonb) from public,anon,authenticated;
grant execute on function private.hl_hk_set_conditions(uuid,jsonb,text,jsonb) to authenticated;
create function public.hl_hk_set_conditions(p_property_id uuid,p_rooms jsonb,p_status text,p_checklist jsonb) returns integer language sql security invoker set search_path to '' as $$select private.hl_hk_set_conditions(p_property_id,p_rooms,p_status,p_checklist)$$;
revoke all on function public.hl_hk_set_conditions(uuid,jsonb,text,jsonb) from public,anon,authenticated;
grant execute on function public.hl_hk_set_conditions(uuid,jsonb,text,jsonb) to authenticated;
