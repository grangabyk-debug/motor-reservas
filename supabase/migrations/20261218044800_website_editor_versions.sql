-- The existing role restrictions and property membership still apply.
create policy hl_website_history_module on public.hotel_website_revisions as restrictive
for all to authenticated using (private.property_has_module(property_id,'website_booking')
 and private.user_has_property_role(property_id,array['owner','admin','manager']));
grant select,insert on public.hotel_website_revisions to authenticated;

create function public.hl_site_save_draft(pid uuid,expected integer,content jsonb)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if not coalesce(private.property_has_module(pid,'website_booking') and private.user_has_property_role(pid,array['owner','admin','manager']),false)
 then raise exception 'Sin permiso para editar este sitio' using errcode='42501'; end if;
 if jsonb_typeof(content->'website') is distinct from 'object' or jsonb_typeof(content->'engine') is distinct from 'object' then raise exception 'Borrador incompleto';end if;
 insert into public.hotel_websites(property_id,mode,enabled,published_version)
 values(pid,'managed',false,0) on conflict(property_id) do nothing;
 update public.hotel_websites set draft_snapshot=content,draft_saved_at=now(),updated_at=now()
 where property_id=pid and coalesce(published_version,0)=expected;
 if not found then raise exception 'La versión publicada cambió. Recargá el editor antes de guardar.';end if;
end $$;

create function public.hl_site_publish(pid uuid,expected integer,content jsonb,branding jsonb,settings jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 w public.hotel_websites; e public.hotel_booking_engines; revision public.hotel_website_revisions;
 old_domain text; booking boolean;
begin
 perform public.hl_site_save_draft(pid,expected,content);
 select * into strict w from public.hotel_websites where property_id=pid for update;
 select * into strict e from public.hotel_booking_engines where property_id=pid for update;
 booking:=coalesce(private.property_has_module(pid,'booking_engine'),false);
 old_domain:=w.custom_domain;
 w:=jsonb_populate_record(w,settings-'domain_status'-'domain_verification'-'property_id');
 if not booking and w.mode='external' then raise exception 'Se requiere el motor para conectar un sitio externo';end if;
 if w.mode='external' then w.enabled:=false;end if;
 if w.custom_domain is distinct from old_domain then
  w.domain_status:=case when nullif(trim(w.custom_domain),'') is null then 'not_connected' else 'pending' end;
  w.domain_verification:=null;
 end if;
 if not booking then
  select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) into branding from jsonb_each(branding)
  where key in ('display_name','primary_color','accent_color','logo_url','hero_url','contact_phone','contact_email','template','gallery','seo_title','seo_description');
 end if;
 e:=jsonb_populate_record(e,branding-'id'-'slug'-'property_id');
 if booking and e.payment_mode is distinct from 'at_property' then raise exception 'Seleccioná pago en el alojamiento';end if;
 update public.hotel_booking_engines set display_name=e.display_name,primary_color=e.primary_color,accent_color=e.accent_color,
 logo_url=e.logo_url,hero_url=e.hero_url,contact_phone=e.contact_phone,contact_email=e.contact_email,template=e.template,
 gallery=e.gallery,seo_title=e.seo_title,seo_description=e.seo_description,enabled=e.enabled,currency=e.currency,
 booking_message=e.booking_message,confirmation_message=e.confirmation_message,allowed_origins=e.allowed_origins,
 min_advance_days=e.min_advance_days,max_advance_days=e.max_advance_days,min_nights=e.min_nights,cancellation_policy=e.cancellation_policy,
 terms_url=e.terms_url,privacy_url=e.privacy_url,payment_mode=e.payment_mode,deposit_percent=e.deposit_percent,room_type_rules=e.room_type_rules,
 allow_self_cancel=e.allow_self_cancel,self_cancel_cutoff_hours=e.self_cancel_cutoff_hours,updated_at=now()
 where property_id=pid returning * into strict e;
 update public.hotel_websites set mode=w.mode,enabled=w.enabled,custom_domain=w.custom_domain,domain_status=w.domain_status,
 domain_verification=w.domain_verification,seo_indexable=w.seo_indexable,seo_canonical_url=w.seo_canonical_url,
 analytics_ga4_id=w.analytics_ga4_id,analytics_gtm_id=w.analytics_gtm_id,analytics_meta_pixel_id=w.analytics_meta_pixel_id,
 analytics_enabled=w.analytics_enabled,sections=w.sections,published_sections=w.sections,studio_config=w.studio_config,
 published_studio_config=w.studio_config,default_language=w.default_language,languages=w.languages,
 floating_booking_enabled=w.floating_booking_enabled,floating_booking_label=w.floating_booking_label,
 floating_booking_position=w.floating_booking_position,external_platform=w.external_platform,published_snapshot=content,
 published_version=expected+1,published_at=now(),draft_snapshot=null,draft_saved_at=null,updated_at=now()
 where property_id=pid returning * into strict w;
 update public.properties set description=nullif(trim(content->>'description'),'') where id=pid and description is distinct from nullif(trim(content->>'description'),'');
 insert into public.hotel_website_revisions(property_id,version,snapshot) values(pid,expected+1,content) returning * into strict revision;
 return jsonb_build_object('site',to_jsonb(w),'engine',to_jsonb(e),'revision',to_jsonb(revision));
end $$;
revoke all on function public.hl_site_save_draft(uuid,integer,jsonb),public.hl_site_publish(uuid,integer,jsonb,jsonb,jsonb) from public,anon;
grant execute on function public.hl_site_save_draft(uuid,integer,jsonb),public.hl_site_publish(uuid,integer,jsonb,jsonb,jsonb) to authenticated;
