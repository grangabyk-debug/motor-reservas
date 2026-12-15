-- Shared private AI conversation. Existing external write-only sender and human chat grants stay unchanged.
create table private.hl_admin_ai_requests(
 id uuid primary key references public.hl_admin_internal_messages(id) on delete cascade,
 requested_by uuid not null references auth.users(id) on delete cascade,
 answer_id uuid not null unique default extensions.gen_random_uuid(),
 context_id uuid,
 status text not null default 'pending' check(status in ('pending','completed','failed')),
 created_at timestamptz not null default clock_timestamp()
);
alter table private.hl_admin_ai_requests enable row level security;
revoke all on private.hl_admin_ai_requests from public,anon,authenticated,service_role;
create index hl_admin_ai_requests_recent on private.hl_admin_ai_requests(created_at desc);
-- This RPC creates only an expressly addressed message for the authenticated two-person team.
create function public.hl_admin_ai_claim(p_id uuid,p_question text,p_context_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); q text:=btrim(p_question); old_request private.hl_admin_ai_requests%rowtype;
 selected_context text; conversation jsonb; speaker text;
begin
 if actor is null or not public.hl_is_internal_team() then raise exception 'Not authorized' using errcode='42501'; end if;
 if p_id is null or q is null or char_length(q) not between 1 and 2000 then raise exception 'Invalid question' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(61381267510001::bigint);
 select * into old_request from private.hl_admin_ai_requests where id=p_id;
 if found then
  if old_request.requested_by<>actor or old_request.context_id is distinct from p_context_id or not exists(select 1 from public.hl_admin_internal_messages where id=p_id and body='@ChatGPT '||q) then raise exception 'Invalid request' using errcode='22023';end if;
  return jsonb_build_object('status',old_request.status);
 end if;
 if (select count(*) from private.hl_admin_ai_requests where created_at>=clock_timestamp()-interval '1 day')>=50 then return jsonb_build_object('status','daily_limit');end if;
 if exists(select 1 from private.hl_admin_ai_requests where created_at>=clock_timestamp()-interval '10 seconds') then return jsonb_build_object('status','cooldown');end if;
 update private.hl_admin_ai_requests set status='failed' where status='pending' and created_at<clock_timestamp()-interval '90 seconds';
 if exists(select 1 from private.hl_admin_ai_requests where status='pending') then return jsonb_build_object('status','busy');end if;
 if p_context_id is not null then
  select left(body,3000) into selected_context from public.hl_admin_assistant_messages where id=p_context_id;
  if not found then raise exception 'Invalid context' using errcode='22023';end if;
 end if;
 select coalesce(left(display_name,80),'Equipo') into speaker from public.platform_admins where user_id=actor;
 select coalesce(jsonb_agg(jsonb_build_object('speaker',t.speaker,'question',t.question,'answer',t.answer) order by t.created_at),'[]'::jsonb) into conversation
 from (select r.created_at,coalesce(left(p.display_name,80),'Equipo') as speaker,left(substr(m.body,10),2000) as question,left(a.body,2200) as answer
 from private.hl_admin_ai_requests r join public.hl_admin_internal_messages m on m.id=r.id
 join public.hl_admin_assistant_messages a on a.id=r.answer_id
 left join public.platform_admins p on p.user_id=r.requested_by
 where r.status='completed' order by r.created_at desc limit 6) t;
 insert into public.hl_admin_internal_messages(id,sender_id,body) values(p_id,actor,'@ChatGPT '||q);
 insert into private.hl_admin_ai_requests(id,requested_by,context_id) values(p_id,actor,p_context_id);
 return jsonb_build_object('status','claimed','speaker',speaker,'history',conversation,'selected_context',selected_context);
end $$;
revoke all on function public.hl_admin_ai_claim(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.hl_admin_ai_claim(uuid,text,uuid) to authenticated;
-- Only the server can finish a claimed request. Cannot insert unrelated assistant messages.
create function public.hl_admin_ai_finish(p_id uuid,p_answer text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare req private.hl_admin_ai_requests%rowtype; a text:=btrim(p_answer);
begin
 if p_id is null then raise exception 'Invalid request' using errcode='22023';end if;
 select * into req from private.hl_admin_ai_requests where id=p_id for update;
 if not found or req.status<>'pending' then return false;end if;
 if req.created_at<clock_timestamp()-interval '90 seconds' or a is null then
  update private.hl_admin_ai_requests set status='failed' where id=p_id;return false;
 end if;
 if char_length(a) not between 1 and 4000 then raise exception 'Invalid answer' using errcode='22023';end if;
 insert into public.hl_admin_assistant_messages(id,body) values(req.answer_id,a);
 update private.hl_admin_ai_requests set status='completed' where id=p_id;
 return true;
end $$;
revoke all on function public.hl_admin_ai_finish(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.hl_admin_ai_finish(uuid,text) to service_role;
