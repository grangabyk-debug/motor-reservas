-- ONLY isolated staging. QA fixtures are looked up by name; all changes rolled back.
begin;
select set_config('request.jwt.claim.sub',(select m.user_id::text from public.property_members m join public.properties p on p.id=m.property_id where p.name='Hotel QA Staging' and m.role='owner' limit 1),true);
set local role authenticated;
do $qa$
declare
 pid uuid;other_pid uuid;src public.hotel_guest_profiles%rowtype;main public.hotel_guest_profiles%rowtype;unrelated public.hotel_guest_profiles%rowtype;label_id uuid;
 old_res jsonb;old_guests jsonb;old_docs jsonb;old_inbox jsonb;old_crm jsonb;
 result jsonb;failed boolean;
begin
 select id into pid from public.properties where name='Hotel QA Staging';
 select id into other_pid from public.properties where name='Hostería Durazno — QA Staging';
 if pid is null or other_pid is null or not private.hl_operational_property_role(pid,array['owner','manager']) then raise exception 'QA fixture unavailable';end if;
 select * into src from public.hotel_guest_profiles where property_id=pid and full_name='QA-P5-IND-1612 Prueba' and merged_into_id is null;
 if src.id is null or src.email is null or not exists(select 1 from public.reservas where property_id=pid and guest_profile_id=src.id) then raise exception 'QA reservation fixture unavailable';end if;
 -- Catalog create and edit.
 insert into public.hotel_guest_statuses(property_id,name,description) values(pid,'QA estado revisado','Sólo pruebas') returning id into label_id;
 update public.hotel_guest_statuses set description='Editado' where id=label_id and property_id=pid;
 insert into public.hotel_guest_profiles(property_id,canonical_key,full_name,email,document_type,document_number,birth_date,status,notes,tags,preferences,custom_status_id)
 values(pid,'qa-reviewed:'||gen_random_uuid(),src.full_name,src.email,src.document_type,src.document_number,src.birth_date,'active','Nota principal',array['principal'],'{"marketing":{"email":true,"whatsapp":true}}',label_id) returning * into main;
 insert into public.hotel_guest_profiles(property_id,canonical_key,full_name,email,document_type,document_number,birth_date)
 values(pid,'qa-reviewed:'||gen_random_uuid(),'Persona diferente',src.email,'DNI','900001234',date '1980-01-01') returning * into unrelated;
 update public.hotel_guest_profiles set status='restricted',notes='Nota origen QA',tags=array['origen'],preferences='{"marketing":{"email":true,"email_unsubscribed":true,"whatsapp_suppressed":true},"preference":"QA"}',updated_at=clock_timestamp() where id=src.id returning * into src;
 -- Same contact alone must never merge two distinct identities.
 failed:=false;begin perform public.hl_merge_guest_profiles_reviewed(pid,main.id,unrelated.id,main.updated_at,unrelated.updated_at);exception when sqlstate '22023' then failed:=true;end;
 if not failed then raise exception 'weak identity accepted';end if;
 failed:=false;begin perform public.hl_merge_guest_profiles_reviewed(other_pid,main.id,src.id,main.updated_at,src.updated_at);exception when sqlstate '22023' then failed:=true;end;
 if not failed then raise exception 'cross-property identity accepted';end if;
 failed:=false;begin perform public.hl_merge_guest_profiles_reviewed(pid,main.id,src.id,main.updated_at-interval '1 second',src.updated_at);exception when sqlstate '40001' then failed:=true;end;
 if not failed then raise exception 'stale version accepted';end if;
 failed:=false;begin update public.hotel_guest_profiles set merged_into_id=main.id where id=src.id;exception when insufficient_privilege then failed:=true;end;
 if not failed then raise exception 'direct archive accepted';end if;
 select coalesce(jsonb_agg(to_jsonb(r) order by r.id),'[]') into old_res from public.reservas r where property_id=pid;
 select coalesce(jsonb_agg(to_jsonb(g) order by g.id),'[]') into old_guests from public.hotel_reservation_guests g where property_id=pid;
 select coalesce(jsonb_agg(to_jsonb(d) order by d.id),'[]') into old_docs from public.hotel_reservation_documents d where property_id=pid;
 result:=public.hl_merge_guest_profiles_reviewed(pid,main.id,src.id,main.updated_at,src.updated_at);
 select * into main from public.hotel_guest_profiles where id=main.id;
 if main.status<>'restricted' or main.notes not like '%Nota origen QA%' or not (main.tags @> array['principal','origen'])
    or main.custom_status_id<>label_id or main.preferences#>'{marketing,email}' is distinct from 'false'::jsonb
    or main.preferences#>'{marketing,whatsapp}' is distinct from 'false'::jsonb
    or main.preferences#>'{marketing,email_unsubscribed}' is distinct from 'true'::jsonb
    or main.preferences#>'{marketing,whatsapp_suppressed}' is distinct from 'true'::jsonb then raise exception 'merge preservation failed';end if;
 if not exists(select 1 from public.hotel_guest_profiles where id=src.id and merged_into_id=main.id and merge_snapshot->>'version'='reviewed_v2') or private.hl_canonical_guest_profile_id(pid,src.id)<>main.id then raise exception 'alias not preserved';end if;
 if old_res is distinct from (select coalesce(jsonb_agg(to_jsonb(r) order by r.id),'[]') from public.reservas r where property_id=pid)
 or old_guests is distinct from (select coalesce(jsonb_agg(to_jsonb(g) order by g.id),'[]') from public.hotel_reservation_guests g where property_id=pid)
 or old_docs is distinct from (select coalesce(jsonb_agg(to_jsonb(d) order by d.id),'[]') from public.hotel_reservation_documents d where property_id=pid)
 then raise exception 'historical records changed';end if;
 update public.hotel_guest_statuses set active=false where property_id=pid and id=label_id;
 if not exists(select 1 from public.hotel_guest_profiles where id=main.id and custom_status_id=label_id) then raise exception 'disabled label lost';end if;
 failed:=false;begin update public.hotel_guest_profiles set custom_status_id=label_id where id=unrelated.id;exception when sqlstate '22023' then failed:=true;end;
 if not failed then raise exception 'inactive status assigned';end if;
 failed:=false;begin delete from public.hotel_guest_profiles where id=src.id;exception when insufficient_privilege then failed:=true;end;
 if not failed then raise exception 'archived profile deleted';end if;
end $qa$;
rollback;
select 'QA: merge, archive, RLS, stale versions, history, consent and disabled status passed; rolled back' as result;
