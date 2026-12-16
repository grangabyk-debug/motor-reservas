-- Reservation labels are separate from legacy guest profile text tags.
create unique index if not exists hl_reservas_property_id_id_uq on public.reservas(property_id,id);
create table public.hotel_reservation_tag_catalog (
 id uuid primary key default gen_random_uuid(),
 property_id uuid not null references public.properties(id) on delete cascade,
 label text not null check (length(btrim(label)) between 1 and 48),
 color text not null default '#19283E' check (color ~ '^#[0-9A-Fa-f]{6}$'),
 description text not null default '' check(length(description)<=240),
 active boolean not null default true,
 created_at timestamptz not null default now(),
 unique(property_id,id)
);
create unique index hl_reservation_tag_label_uq on public.hotel_reservation_tag_catalog(property_id,lower(btrim(label)));
create table public.hotel_reservation_tag_links (
 property_id uuid not null,
 reservation_id bigint not null,
 tag_id uuid not null,
 created_at timestamptz not null default now(),
 created_by uuid not null default auth.uid(),
 primary key(property_id,reservation_id,tag_id),
 foreign key(property_id,reservation_id) references public.reservas(property_id,id) on delete cascade,
 foreign key(property_id,tag_id) references public.hotel_reservation_tag_catalog(property_id,id) on delete restrict
);
create index hl_reservation_tag_links_tag_idx on public.hotel_reservation_tag_links(property_id,tag_id,reservation_id);
alter table public.hotel_reservation_tag_catalog enable row level security;
alter table public.hotel_reservation_tag_links enable row level security;
revoke all on public.hotel_reservation_tag_catalog,public.hotel_reservation_tag_links from public,anon,authenticated;
grant select on public.hotel_reservation_tag_catalog,public.hotel_reservation_tag_links to authenticated;
grant insert(property_id,label,color,description),update(label,color,description,active) on public.hotel_reservation_tag_catalog to authenticated;
grant insert(property_id,reservation_id,tag_id),delete on public.hotel_reservation_tag_links to authenticated;
create policy reservation_tags_view on public.hotel_reservation_tag_catalog for select to authenticated using(private.user_has_property_access(property_id) and private.property_has_module(property_id,'core_pms'));
create policy reservation_tags_create on public.hotel_reservation_tag_catalog for insert to authenticated with check(private.user_has_property_role(property_id,array['owner','manager']) and private.property_has_module(property_id,'core_pms'));
create policy reservation_tags_manage on public.hotel_reservation_tag_catalog for update to authenticated using(private.user_has_property_role(property_id,array['owner','manager']) and private.property_has_module(property_id,'core_pms')) with check(private.user_has_property_role(property_id,array['owner','manager']) and private.property_has_module(property_id,'core_pms'));
create policy reservation_tag_links_view on public.hotel_reservation_tag_links for select to authenticated using(private.user_has_property_access(property_id) and private.property_has_module(property_id,'core_pms'));
create policy reservation_tag_links_assign on public.hotel_reservation_tag_links for insert to authenticated with check(
 created_by=auth.uid() and private.user_has_property_role(property_id,array['owner','manager','reception','night_audit']) and private.property_has_module(property_id,'core_pms')
 and exists(select 1 from public.hotel_reservation_tag_catalog t where t.property_id=hotel_reservation_tag_links.property_id and t.id=hotel_reservation_tag_links.tag_id and t.active)
 and exists(select 1 from public.reservas r where r.property_id=hotel_reservation_tag_links.property_id and r.id=hotel_reservation_tag_links.reservation_id and r.estado<>'fusionada')
);
create policy reservation_tag_links_remove on public.hotel_reservation_tag_links for delete to authenticated using(private.user_has_property_role(property_id,array['owner','manager']) and private.property_has_module(property_id,'core_pms'));
create function public.hl_reservation_tag_permissions(p_property_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
 'view', private.user_has_property_access(p_property_id) and private.property_has_module(p_property_id,'core_pms'),
 'assign',private.user_has_property_role(p_property_id,array['owner','manager','reception','night_audit']) and private.property_has_module(p_property_id,'core_pms'),
 'remove',private.user_has_property_role(p_property_id,array['owner','manager']) and private.property_has_module(p_property_id,'core_pms'),
 'manage',private.user_has_property_role(p_property_id,array['owner','manager']) and private.property_has_module(p_property_id,'core_pms'))
$$;
revoke all on function public.hl_reservation_tag_permissions(uuid) from public,anon,authenticated;
grant execute on function public.hl_reservation_tag_permissions(uuid) to authenticated;
create function public.hl_assign_reservation_tags(p_property_id uuid,p_reservation_ids bigint[],p_tag_ids uuid[]) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare v_id bigint; v_ids bigint[]; v_tags uuid[]; v_result jsonb:='[]'::jsonb; v_added int;
begin
 if auth.uid() is null or not (private.user_has_property_role(p_property_id,array['owner','manager','reception','night_audit']) and private.property_has_module(p_property_id,'core_pms')) then raise exception 'Acceso no autorizado' using errcode='42501'; end if;
 if coalesce(cardinality(p_reservation_ids),0) not between 1 and 500 or coalesce(cardinality(p_tag_ids),0) not between 1 and 10 or array_position(p_reservation_ids,null) is not null or array_position(p_tag_ids,null) is not null then raise exception 'Seleccioná hasta 500 reservas y hasta 10 etiquetas'; end if;
 select array_agg(distinct x) into v_ids from unnest(p_reservation_ids) x;
 select array_agg(distinct x) into v_tags from unnest(p_tag_ids) x;
 if (select count(*) from public.hotel_reservation_tag_catalog t where t.property_id=p_property_id and t.id=any(v_tags) and t.active)<>cardinality(v_tags) then raise exception 'Hay etiquetas no disponibles en esta propiedad'; end if;
 foreach v_id in array v_ids loop
  if not exists(select 1 from public.reservas r where r.property_id=p_property_id and r.id=v_id and r.estado<>'fusionada') then
   v_result:=v_result||jsonb_build_array(jsonb_build_object('id',v_id,'ok',false,'message','Reserva no disponible'));
  else
   begin
    insert into public.hotel_reservation_tag_links(property_id,reservation_id,tag_id)
    select p_property_id,v_id,t from unnest(v_tags) t on conflict do nothing;
    get diagnostics v_added=row_count;
    v_result:=v_result||jsonb_build_array(jsonb_build_object('id',v_id,'ok',true,'added',v_added));
   exception when foreign_key_violation or check_violation or insufficient_privilege then
    v_result:=v_result||jsonb_build_array(jsonb_build_object('id',v_id,'ok',false,'message','No se pudo asignar; actualizá la selección'));
   end;
  end if;
 end loop;
 return v_result;
end $$;
revoke all on function public.hl_assign_reservation_tags(uuid,bigint[],uuid[]) from public,anon,authenticated;
grant execute on function public.hl_assign_reservation_tags(uuid,bigint[],uuid[]) to authenticated;
