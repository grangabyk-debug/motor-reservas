-- Base: configurable internal labels and reviewed, non-destructive guest identity consolidation.
create table public.hotel_guest_statuses (
 id uuid primary key default gen_random_uuid(),
 property_id uuid not null references public.properties(id) on delete cascade,
 name text not null check (length(btrim(name)) between 1 and 60 and name=btrim(name)),
 description text not null default '' check (length(description)<=500),
 active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(property_id,id)
);
create unique index hotel_guest_statuses_property_name on public.hotel_guest_statuses(property_id,lower(name));
alter table public.hotel_guest_statuses enable row level security;
revoke all on public.hotel_guest_statuses from public,anon,authenticated;
grant select on public.hotel_guest_statuses to authenticated;
grant insert(property_id,name,description,active),update(name,description,active) on public.hotel_guest_statuses to authenticated;
create policy guest_status_read on public.hotel_guest_statuses for select to authenticated
 using (private.user_has_property_access(property_id) and private.hl_operational_property_access(property_id));
create policy guest_status_create on public.hotel_guest_statuses for insert to authenticated
 with check (auth.uid() is not null and private.hl_operational_property_role(property_id,array['owner','manager']));
create policy guest_status_update on public.hotel_guest_statuses for update to authenticated
 using (auth.uid() is not null and private.hl_operational_property_role(property_id,array['owner','manager']))
 with check (auth.uid() is not null and private.hl_operational_property_role(property_id,array['owner','manager']));
create function private.hl_guest_status_updated() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at:=now();return new;end $$;
revoke all on function private.hl_guest_status_updated() from public,anon,authenticated;
create trigger hl_guest_status_updated before update on public.hotel_guest_statuses for each row execute function private.hl_guest_status_updated();

alter table public.hotel_guest_profiles add column custom_status_id uuid;
alter table public.hotel_guest_profiles add constraint hotel_guest_profiles_custom_status_fkey
 foreign key(property_id,custom_status_id) references public.hotel_guest_statuses(property_id,id) on delete restrict;
create index hotel_guest_profiles_custom_status_idx on public.hotel_guest_profiles(property_id,custom_status_id) where custom_status_id is not null;

-- Prevent directly forging or deleting archive links. Historical reservations keep their original FK;
-- canonical directory resolves all aliases, and existing booking triggers resolve the primary.
create function private.hl_guard_reviewed_guest_identity() returns trigger language plpgsql set search_path='' as $$
declare v_email_changed boolean;v_phone_changed boolean;v_marketing jsonb;
begin
 if tg_op='DELETE' then
  if current_user in ('authenticated','anon') and
     (old.merged_into_id is not null or exists(select 1 from public.hotel_guest_profiles p where p.property_id=old.property_id and p.merged_into_id=old.id))
  then raise exception using errcode='42501',message='Un perfil unificado no se puede eliminar.';end if;
  return old;
 end if;
 if tg_op='INSERT' then
  if current_user in ('authenticated','anon') and (new.merged_into_id is not null or new.merged_at is not null or new.merged_by is not null or new.merge_snapshot is not null) then
   raise exception using errcode='42501',message='Usá la unificación supervisada.';end if;
 else
  if current_user in ('authenticated','anon') and (new.merged_into_id is distinct from old.merged_into_id or new.merged_at is distinct from old.merged_at or new.merged_by is distinct from old.merged_by or new.merge_snapshot is distinct from old.merge_snapshot or (old.merged_into_id is not null and new is distinct from old)) then
   raise exception using errcode='42501',message='Usá la unificación supervisada; los perfiles archivados son de sólo lectura.';end if;
  if new.property_id is distinct from old.property_id and (old.merged_into_id is not null or exists(select 1 from public.hotel_guest_profiles p where p.property_id=old.property_id and p.merged_into_id=old.id)) then
   raise exception using errcode='42501',message='No se puede trasladar un perfil unificado.';end if;
  -- Legacy contact upserts may encounter the archived canonical key. Preserve its audit row.
  if old.merged_into_id is not null and new.merged_into_id is not distinct from old.merged_into_id then return old;end if;
  v_email_changed:=lower(btrim(coalesce(new.email,''))) is distinct from lower(btrim(coalesce(old.email,'')));
  v_phone_changed:=regexp_replace(coalesce(new.phone,''),'\D','','g') is distinct from regexp_replace(coalesce(old.phone,''),'\D','','g');
  if v_email_changed or v_phone_changed then
   v_marketing:=case when jsonb_typeof(new.preferences->'marketing')='object' then new.preferences->'marketing' else '{}'::jsonb end;
   if v_email_changed then v_marketing:=v_marketing||jsonb_build_object('email',false);end if;
   if v_phone_changed then v_marketing:=v_marketing||jsonb_build_object('whatsapp',false);end if;
   new.preferences:=jsonb_set(new.preferences,'{marketing}',v_marketing||jsonb_build_object('source','pms_contact_changed','updated_at',now()),true);
  end if;
 end if;
 if new.custom_status_id is not null and (tg_op='INSERT' or new.custom_status_id is distinct from old.custom_status_id) then
  -- A disabled label stays on existing profiles but cannot be assigned again.
  if not exists(select 1 from public.hotel_guest_statuses s where s.property_id=new.property_id and s.id=new.custom_status_id and s.active) then
   raise exception using errcode='22023',message='Elegí un estado personalizado activo de esta propiedad.';end if;
 end if;
 if new.merged_into_id is not null and (tg_op='INSERT' or new.merged_into_id is distinct from old.merged_into_id) then
  if new.merged_into_id=new.id or not exists(select 1 from public.hotel_guest_profiles p where p.property_id=new.property_id and p.id=new.merged_into_id and p.merged_into_id is null) then
   raise exception using errcode='22023',message='El perfil principal debe estar activo y pertenecer a esta propiedad.';end if;
 end if;
 return new;
end $$;
revoke all on function private.hl_guard_reviewed_guest_identity() from public,anon,authenticated;
create trigger hl_guard_reviewed_guest_identity before insert or update or delete on public.hotel_guest_profiles for each row execute function private.hl_guard_reviewed_guest_identity();

-- The old relink trigger touched historical reservations and fired inventory and rooming side effects.
-- Replace its body; logical consolidation is the canonical representation.
create or replace function private.hl_guest_profile_merge_relink_trigger() returns trigger
 language plpgsql security definer set search_path='' as $$
begin return new; end $$;

-- Ensure archived canonical keys resolve even when a legacy upsert fills the selected FK late.
create function private.hl_resolve_guest_alias_final() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.guest_profile_id is not null then
  new.guest_profile_id:=private.hl_canonical_guest_profile_id(new.property_id,new.guest_profile_id);
 end if;
 return new;
end $$;
revoke all on function private.hl_resolve_guest_alias_final() from public,anon,authenticated;
create trigger zzzz_hl_resolve_guest_alias_final before insert or update on public.reservas for each row execute function private.hl_resolve_guest_alias_final();
create trigger zzzz_hl_resolve_guest_alias_final before insert or update on public.hotel_reservation_guests for each row execute function private.hl_resolve_guest_alias_final();

-- Keep the original row and its immutable-at-merge snapshot. No reservation, document, cash, payment,
-- message or opportunity rows are written. The directory groups history by alias; old FK remains valid.
create function private.hl_merge_guest_profiles_reviewed(
 p_property_id uuid,p_primary_id uuid,p_duplicate_id uuid,p_primary_version timestamptz,p_duplicate_version timestamptz
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 a public.hotel_guest_profiles%rowtype;b public.hotel_guest_profiles%rowtype;
 v_name_match boolean;v_doc_match boolean;v_email_match boolean;v_phone_match boolean;v_birth_match boolean;
 v_notes text;v_custom uuid;v_vip text;v_status text;v_preferences jsonb;
 v_res_count integer;v_guest_count integer;v_doc_count integer;v_inbox_count integer;v_crm_count integer;
begin
 if auth.uid() is null or not private.hl_operational_property_role(p_property_id,array['owner','manager']) then
  raise exception using errcode='42501',message='Sólo un propietario o gerente puede unificar huéspedes.';end if;
 if p_primary_version is null or p_duplicate_version is null then raise exception using errcode='22023',message='Actualizá los perfiles antes de unificar.';end if;
 if p_primary_id is null or p_duplicate_id is null or p_primary_id=p_duplicate_id then
  raise exception using errcode='22023',message='Elegí dos perfiles distintos.';end if;
 perform 1 from public.hotel_guest_profiles where property_id=p_property_id and id in (p_primary_id,p_duplicate_id) order by id for update;
 select * into a from public.hotel_guest_profiles where property_id=p_property_id and id=p_primary_id;
 select * into b from public.hotel_guest_profiles where property_id=p_property_id and id=p_duplicate_id;
 if a.id is null or b.id is null or a.merged_into_id is not null or b.merged_into_id is not null then
  raise exception using errcode='22023',message='Los dos perfiles deben estar vigentes en esta propiedad.';end if;
 if (p_primary_version is not null and a.updated_at is distinct from p_primary_version) or (p_duplicate_version is not null and b.updated_at is distinct from p_duplicate_version) then
  raise exception using errcode='40001',message='Los perfiles cambiaron. Actualizá y revisá nuevamente.';end if;
 v_name_match:=lower(btrim(a.full_name))=lower(btrim(b.full_name)) and length(btrim(a.full_name))>0;
 v_doc_match:=coalesce(length(btrim(a.document_number))>=5 and lower(btrim(a.document_number))=lower(btrim(b.document_number)) and lower(btrim(coalesce(a.document_type,'')))=lower(btrim(coalesce(b.document_type,''))),false);
 v_email_match:=coalesce(length(btrim(a.email))>0 and lower(btrim(a.email))=lower(btrim(b.email)),false);
 v_phone_match:=coalesce(length(regexp_replace(a.phone,'\D','','g'))>=7 and regexp_replace(a.phone,'\D','','g')=regexp_replace(b.phone,'\D','','g'),false);
 v_birth_match:=coalesce(a.birth_date=b.birth_date,false);
 if (nullif(btrim(a.document_number),'') is not null and nullif(btrim(b.document_number),'') is not null and not v_doc_match)
  or (a.birth_date is not null and b.birth_date is not null and a.birth_date<>b.birth_date)
  or not (v_doc_match or (v_name_match and (v_birth_match or v_email_match or v_phone_match))) then
  raise exception using errcode='22023',message='No hay evidencia suficiente de identidad o los documentos/fechas de nacimiento son distintos. Revisá los perfiles.';end if;
 v_status:=case when 'restricted' in(a.status,b.status) then 'restricted' when 'watch' in(a.status,b.status) then 'watch' else 'active' end;
 v_vip:=case when 'signature' in(a.vip_level,b.vip_level) then 'signature' when 'vip' in(a.vip_level,b.vip_level) then 'vip' when 'frequent' in(a.vip_level,b.vip_level) then 'frequent' else 'standard' end;
 v_notes:=case when nullif(btrim(a.notes),'') is null then b.notes when nullif(btrim(b.notes),'') is null or btrim(a.notes)=btrim(b.notes) then a.notes else a.notes||E'\n\n— Nota del perfil unificado —\n'||b.notes end;
 v_custom:=a.custom_status_id;
 if v_custom is null and exists(select 1 from public.hotel_guest_statuses s where s.property_id=p_property_id and s.id=b.custom_status_id and s.active) then v_custom:=b.custom_status_id;end if;
 -- Non-marketing values from both retained; primary wins conflicts. Authorization is deliberately reset.
 v_preferences:=(coalesce(b.preferences,'{}'::jsonb)-'marketing')||(coalesce(a.preferences,'{}'::jsonb)-'marketing')
  ||jsonb_build_object('marketing',
   (case when jsonb_typeof(b.preferences->'marketing')='object' then b.preferences->'marketing' else '{}'::jsonb end)
   ||(case when jsonb_typeof(a.preferences->'marketing')='object' then a.preferences->'marketing' else '{}'::jsonb end)
   ||jsonb_build_object('email',false,'whatsapp',false,'do_not_contact', (a.preferences#>'{marketing,do_not_contact}' is not distinct from 'true'::jsonb) or (b.preferences#>'{marketing,do_not_contact}' is not distinct from 'true'::jsonb),'suppressed', (a.preferences#>'{marketing,suppressed}' is not distinct from 'true'::jsonb) or (b.preferences#>'{marketing,suppressed}' is not distinct from 'true'::jsonb),'email_unsubscribed', (a.preferences#>'{marketing,email_unsubscribed}' is not distinct from 'true'::jsonb) or (b.preferences#>'{marketing,email_unsubscribed}' is not distinct from 'true'::jsonb),'email_suppressed', (a.preferences#>'{marketing,email_suppressed}' is not distinct from 'true'::jsonb) or (b.preferences#>'{marketing,email_suppressed}' is not distinct from 'true'::jsonb),'whatsapp_unsubscribed', (a.preferences#>'{marketing,whatsapp_unsubscribed}' is not distinct from 'true'::jsonb) or (b.preferences#>'{marketing,whatsapp_unsubscribed}' is not distinct from 'true'::jsonb),'whatsapp_suppressed', (a.preferences#>'{marketing,whatsapp_suppressed}' is not distinct from 'true'::jsonb) or (b.preferences#>'{marketing,whatsapp_suppressed}' is not distinct from 'true'::jsonb),'source','pms_reviewed_merge','updated_at',now()));
 select count(*) into v_res_count from public.reservas where property_id=p_property_id and guest_profile_id=b.id;
 select count(*) into v_guest_count from public.hotel_reservation_guests where property_id=p_property_id and guest_profile_id=b.id;
 select count(*) into v_doc_count from public.hotel_reservation_documents where property_id=p_property_id and guest_profile_id=b.id;
 select count(*) into v_inbox_count from public.inbox_conversations where property_id=p_property_id and guest_profile_id=b.id;
 select count(*) into v_crm_count from public.hotel_crm_opportunities where property_id=p_property_id and guest_profile_id=b.id;
 update public.hotel_guest_profiles set
  email=coalesce(nullif(btrim(a.email),''),b.email),phone=coalesce(nullif(btrim(a.phone),''),b.phone),
  document_type=case when nullif(btrim(a.document_number),'') is null and nullif(btrim(b.document_number),'') is not null then b.document_type else a.document_type end,
  document_number=coalesce(nullif(btrim(a.document_number),''),b.document_number),
  birth_date=coalesce(a.birth_date,b.birth_date),nationality=coalesce(nullif(btrim(a.nationality),''),b.nationality),
  language=coalesce(nullif(btrim(a.language),''),b.language),address=coalesce(nullif(btrim(a.address),''),b.address),
  city=coalesce(nullif(btrim(a.city),''),b.city),province=coalesce(nullif(btrim(a.province),''),b.province),country=coalesce(nullif(btrim(a.country),''),b.country),
  sex=coalesce(a.sex,b.sex),marital_status=coalesce(a.marital_status,b.marital_status),cuil=coalesce(a.cuil,b.cuil),
  postal_code=coalesce(a.postal_code,b.postal_code),occupation=coalesce(a.occupation,b.occupation),travel_reason=coalesce(a.travel_reason,b.travel_reason),
  -- Do not move document images between identities; archived source still owns its images.
  preferences=v_preferences,tags=(select coalesce(array_agg(distinct x order by x),'{}'::text[]) from unnest(a.tags||b.tags) x),
  vip_level=v_vip,status=v_status,custom_status_id=v_custom,notes=v_notes,last_stay_at=greatest(a.last_stay_at,b.last_stay_at),updated_at=clock_timestamp()
 where property_id=p_property_id and id=a.id;
 -- Flatten direct aliases to prevent chains on repeat merges. Their original audit stays intact.
 update public.hotel_guest_profiles set merged_into_id=a.id,updated_at=clock_timestamp()
 where property_id=p_property_id and merged_into_id=b.id;
 update public.hotel_guest_profiles set merged_into_id=a.id,merged_at=clock_timestamp(),merged_by=auth.uid(),
  merge_snapshot=jsonb_build_object('version','reviewed_v2','primary_before',to_jsonb(a)-'merge_snapshot','source_before',to_jsonb(b)-'merge_snapshot','linked_reservations',v_res_count,'linked_guests',v_guest_count,'linked_documents',v_doc_count,'linked_conversations',v_inbox_count,'linked_opportunities',v_crm_count),
  updated_at=clock_timestamp()
 where property_id=p_property_id and id=b.id;
 return jsonb_build_object('primary_profile_id',a.id,'merged_profile_id',b.id,'reservations_preserved',v_res_count,'guests_preserved',v_guest_count,'documents_preserved',v_doc_count,'conversations_preserved',v_inbox_count,'opportunities_preserved',v_crm_count);
end $$;
revoke all on function private.hl_merge_guest_profiles_reviewed(uuid,uuid,uuid,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function private.hl_merge_guest_profiles_reviewed(uuid,uuid,uuid,timestamptz,timestamptz) to authenticated;
create function public.hl_merge_guest_profiles_reviewed(p_property_id uuid,p_primary_id uuid,p_duplicate_id uuid,p_primary_version timestamptz,p_duplicate_version timestamptz)
 returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if p_primary_version is null or p_duplicate_version is null then raise exception using errcode='22023',message='Actualizá los perfiles antes de unificar.';end if;
 return private.hl_merge_guest_profiles_reviewed(p_property_id,p_primary_id,p_duplicate_id,p_primary_version,p_duplicate_version);
end $$;
revoke all on function public.hl_merge_guest_profiles_reviewed(uuid,uuid,uuid,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.hl_merge_guest_profiles_reviewed(uuid,uuid,uuid,timestamptz,timestamptz) to authenticated;
-- Retire unsafe old entrypoints; same canonical reviewed flow and explicit version check are required.
create or replace function public.hl_merge_guest_profiles(p_property_id uuid,p_primary_profile_id uuid,p_duplicate_profile_id uuid)
 returns jsonb language plpgsql security invoker set search_path='' as $$
begin raise exception using errcode='22023',message='Actualizá el PMS y usá la unificación supervisada de Huéspedes.';end $$;
create or replace function public.hl_merge_guest_profiles_atomic(p_primary_id uuid,p_duplicate_id uuid)
 returns public.hotel_guest_profiles language plpgsql security invoker set search_path='' as $$
begin raise exception using errcode='22023',message='Actualizá el PMS y usá la unificación supervisada de Huéspedes.';end $$;
revoke execute on function public.hl_merge_guest_profiles(uuid,uuid,uuid),public.hl_merge_guest_profiles_atomic(uuid,uuid) from public,anon,authenticated;
