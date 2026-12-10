create table public.hl_client_work_items (
 id uuid primary key default gen_random_uuid(),
 property_id uuid not null references public.properties(id) on delete cascade,
 author_id uuid not null default auth.uid() references auth.users(id),
 kind text not null check (kind in ('note','task')),
 body text not null check (char_length(trim(body)) between 1 and 3000),
 responsible text check (responsible in ('Gabriel','Vani')),
 due_on date,
 status text not null default 'open' check (status in ('open','done')),
 created_at timestamptz not null default now(),
 completed_at timestamptz,
 completed_by uuid references auth.users(id),
 check (kind='task' or (responsible is null and due_on is null and status='open'))
);
create index hl_client_work_items_property_created on public.hl_client_work_items(property_id,created_at desc);
alter table public.hl_client_work_items enable row level security;
revoke all on public.hl_client_work_items from anon,authenticated;
grant select on public.hl_client_work_items to authenticated;
grant insert(property_id,kind,body,responsible,due_on) on public.hl_client_work_items to authenticated;
grant update(status) on public.hl_client_work_items to authenticated;
create policy hl_client_work_items_read on public.hl_client_work_items for select to authenticated using ((select public.hl_is_platform_admin()));
create policy hl_client_work_items_add on public.hl_client_work_items for insert to authenticated with check ((select public.hl_is_platform_admin()) and author_id=(select auth.uid()));
create policy hl_client_work_items_complete on public.hl_client_work_items for update to authenticated using ((select public.hl_is_platform_admin()) and kind='task') with check ((select public.hl_is_platform_admin()) and kind='task');
create function public.hl_client_work_item_status() returns trigger language plpgsql set search_path='' as $$
begin
 if new.status is distinct from old.status then
  new.completed_at:=case when new.status='done' then now() else null end;
  new.completed_by:=case when new.status='done' then auth.uid() else null end;
 end if;
 return new;
end $$;
create trigger hl_client_work_item_status_trg before update on public.hl_client_work_items for each row execute function public.hl_client_work_item_status();
create function public.hl_platform_client_health(p_property_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare cfg jsonb; result jsonb;
begin
 if not public.hl_is_platform_admin() then raise exception 'Not authorized' using errcode='42501'; end if;
 if not exists(select 1 from public.properties where id=p_property_id) then raise exception 'Property not found' using errcode='P0002'; end if;
 select settings into cfg from public.property_settings where property_id=p_property_id;
 select jsonb_build_object(
 'rooms', (select count(*) from public.habitaciones where property_id=p_property_id and activa=true),
 'rooms_incomplete',(select count(*) from public.habitaciones where property_id=p_property_id and activa=true and (nullif(trim(nombre),'') is null or nullif(trim(tipo),'') is null or capacidad is null or capacidad not between 1 and 30 or precio is null or precio<=0)),
 'city_configured',(select nullif(trim(city),'') is not null from public.properties where id=p_property_id),
 'preferences_configured',coalesce(cfg->'preferences'->>'currency' in ('ARS','USD','EUR','BRL','CLP','UYU') and cfg->'preferences'->>'checkin_time' ~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' and cfg->'preferences'->>'checkout_time' ~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' and exists(select 1 from pg_catalog.pg_timezone_names where name=cfg->'preferences'->>'timezone'),false),
 'taxes_confirmed',coalesce(jsonb_typeof(cfg->'taxes'->'enabled')='boolean' and nullif(trim(cfg->'taxes'->>'country'),'') is not null,false),
 'owners',(select count(*) from public.property_members where property_id=p_property_id and role='owner'),
 'support_pending',(select count(*) from public.hotel_support_threads where property_id=p_property_id and status in ('open','waiting_support')),
 'support_urgent',(select count(*) from public.hotel_support_threads where property_id=p_property_id and status in ('open','waiting_support') and priority in ('high','urgent')),
 'ideas_pending',(select count(*) from public.hotel_product_feedback where property_id=p_property_id and status in ('received','reviewing')),
 'cash_open_hours',(select greatest(0,floor(extract(epoch from (now()-min(opened_at)))/3600)) from public.hotel_cash_sessions where property_id=p_property_id and status='open' having count(*)>0),
 'tasks_open',(select count(*) from public.hl_client_work_items where property_id=p_property_id and kind='task' and status='open'),
 'tasks_overdue',(select count(*) from public.hl_client_work_items where property_id=p_property_id and kind='task' and status='open' and due_on<(now() at time zone 'America/Argentina/Buenos_Aires')::date)
 ) into result;
 return result;
end $$;
revoke all on function public.hl_platform_client_health(uuid) from public,anon,authenticated;
grant execute on function public.hl_platform_client_health(uuid) to authenticated;
create table public.hl_admin_ai_daily (day date primary key, used integer not null default 0 check(used between 0 and 20));
alter table public.hl_admin_ai_daily enable row level security;
revoke all on public.hl_admin_ai_daily from public,anon,authenticated;
create function public.hl_admin_ai_claim() returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if not public.hl_is_platform_admin() then raise exception 'Not authorized' using errcode='42501'; end if;
 insert into public.hl_admin_ai_daily(day,used) values ((now() at time zone 'America/Argentina/Buenos_Aires')::date,1)
 on conflict(day) do update set used=public.hl_admin_ai_daily.used+1 where public.hl_admin_ai_daily.used<20 returning used into n;
 return case when n is null then -1 else 20-n end;
end $$;
revoke all on function public.hl_admin_ai_claim() from public,anon,authenticated;
grant execute on function public.hl_admin_ai_claim() to authenticated;
