-- Retire standalone sales without removing historical grants, keys or audit data.
update public.hotel_module_catalog set active=false
where module_code in ('keys_access','automations') and not base_required;

-- Preserve the existing property membership and management policies.
alter policy hl14_module_scope on public.hotel_automations
using (
 case when trigger_code='commercial_pipeline_stage' and action_code='prepare_followup'
       then private.property_has_module(property_id,'intelligence')
      when trigger_code in ('checkout','checkin','reservation_created') and action_code='housekeeping_priority'
       then private.property_has_module(property_id,'housekeeping')
      when trigger_code in ('checkout','checkin','reservation_created') and action_code='frontdesk_alert'
       then private.property_has_module(property_id,'core_pms')
      else false end
)
with check (
 case when trigger_code='commercial_pipeline_stage' and action_code='prepare_followup'
       then private.property_has_module(property_id,'intelligence')
      when trigger_code in ('checkout','checkin','reservation_created') and action_code='housekeeping_priority'
       then private.property_has_module(property_id,'housekeeping')
      when trigger_code in ('checkout','checkin','reservation_created') and action_code='frontdesk_alert'
       then private.property_has_module(property_id,'core_pms')
      else false end
);
create policy hl_commercial_followup_scope on public.hotel_automation_events as restrictive
for all to authenticated using (
 event_type is distinct from 'commercial_followup_due' or private.property_has_module(property_id,'intelligence')
);

-- Change only the feature guards, retaining expiry, role, import and deduplication checks.
-- Do not change the enabled/disabled state of any trigger.
do $migration$
declare f record; old_def text; new_def text; n int:=0;
begin
 for f in select oid,proname from pg_proc where pronamespace in ('private'::regnamespace,'public'::regnamespace)
 and prosecdef and proname in ('hl_emit_reservation_automation_events','hl_apply_automation_event_action','hl_agent_manage','hl_agent_incoming')
 and prosrc like '%''automations''%' loop
  old_def:=pg_get_functiondef(f.oid);
  new_def:=replace(old_def,'''automations''',quote_literal(case f.proname
   when 'hl_emit_reservation_automation_events' then 'core_pms'
   when 'hl_apply_automation_event_action' then 'housekeeping'
   else 'ai' end));
  new_def:=replace(replace(new_def,'Faltan permisos de mantenimiento o automatizaciones','Se requieren Mantenimiento y OlivIA Agents'),'Automatizaciones no habilitadas','OlivIA Agents no está habilitado');
  if new_def=old_def then raise exception 'No se encontró el control de %',f.proname;end if;
  execute new_def;
  n:=n+1;
 end loop;
 if n<>4 then raise exception 'Se esperaban cuatro funciones, se encontraron %',n; end if;
end $migration$;

-- Preserve explicit decisions for AI. Do not reactivate an explicitly revoked entitlement.
insert into public.hotel_feature_entitlements(property_id,feature_code,enabled,source,metadata)
select e.property_id,'ai',true,e.source,jsonb_build_object('previous_feature','whatsapp')
from public.hotel_feature_entitlements e
where e.feature_code='whatsapp' and e.enabled
and not exists(select from public.hotel_feature_entitlements a where a.property_id=e.property_id and a.feature_code='ai');
insert into public.hotel_plan_modules(plan_code,module_code,enabled)
select plan_code,'ai',true from public.hotel_plan_modules where module_code='whatsapp' and enabled and plan_code<>'base'
on conflict(plan_code,module_code) do nothing;
update public.hotel_module_catalog set active=false where module_code='whatsapp';
update public.hotel_module_catalog set label='OlivIA Pro',description='Atención comercial por WhatsApp y agentes de operación.' where module_code='ai';
update public.hotel_module_catalog set label='Inteligencia avanzada',description='Indicadores avanzados e informes consolidados.' where module_code='intelligence';
update public.hotel_module_catalog set description='Segmentación, campañas, seguimiento de oportunidades y reputación.' where module_code='guest_crm';

-- Keep CRM follow-up separate from the original guest responses and service tickets.
create table private.hl_review_followup(
 property_id uuid not null references public.properties(id) on delete cascade,
 origin text not null check(origin in ('portal','poststay')),
 review_id uuid not null,
 status text not null check(status in ('new','contacted','resolved','archived')),
 updated_at timestamptz not null default now(),
 primary key(property_id,origin,review_id)
);
alter table private.hl_review_followup enable row level security;
revoke all on private.hl_review_followup from public,anon,authenticated;

create function private.hl_crm_reviews(pid uuid,origin text,rid uuid,next_status text)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare source_sql text; result jsonb; found_review boolean;
begin
 if auth.uid() is null or not coalesce(private.property_has_module(pid,'guest_crm') and
    private.user_has_property_role(pid,array['owner','manager','admin','revenue']),false)
 then raise exception 'Sin acceso a CRM Marketing' using errcode='42501'; end if;
 source_sql:=$q$select 'portal'::text origin,id,property_id,reservation_id,score,comment,phase,status,created_at
 from public.hotel_guest_feedback where property_id=$1$q$;
 if to_regclass('public.hotel_guest_poststay_feedback') is not null then
  source_sql:=source_sql||$q$ union all select 'poststay',id,property_id,reservation_id,score,comment,'post_stay','new',created_at
  from public.hotel_guest_poststay_feedback where property_id=$1$q$;
 end if;
 if next_status is not null or rid is not null or origin is not null then
  if next_status is null or next_status not in ('new','contacted','resolved','archived') then raise exception 'Estado no válido';end if;
  execute 'select exists(select from ('||source_sql||') q where q.origin=$2 and q.id=$3)' into found_review using pid,origin,rid;
  if not found_review then raise exception 'Opinión no disponible';end if;
  insert into private.hl_review_followup(property_id,origin,review_id,status) values(pid,origin,rid,next_status)
  on conflict on constraint hl_review_followup_pkey do update set status=excluded.status,updated_at=now();
 end if;
 execute $q$select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc,t.id),'[]'::jsonb) from (
 select r.origin,r.id,r.reservation_id,r.score,r.comment,r.phase,r.created_at,coalesce(f.status,r.status) status
 from ($q$||source_sql||$q$) r left join private.hl_review_followup f on f.property_id=r.property_id and f.origin=r.origin and f.review_id=r.id
 order by r.created_at desc,r.id limit 200) t$q$ into result using pid;
 return result;
end $fn$;
create function public.hl_crm_reviews(pid uuid,origin text,rid uuid,next_status text)
returns jsonb language sql security invoker set search_path='' as $$select private.hl_crm_reviews(pid,origin,rid,next_status)$$;
revoke all on function public.hl_crm_reviews(uuid,text,uuid,text),private.hl_crm_reviews(uuid,text,uuid,text) from public,anon;
grant execute on function public.hl_crm_reviews(uuid,text,uuid,text),private.hl_crm_reviews(uuid,text,uuid,text) to authenticated;
