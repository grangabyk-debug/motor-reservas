-- Catalog v14. No subscription, entitlement or published engine is activated.
insert into public.hotel_module_catalog(module_code,label,description,base_required,active,sort_order)
values
('maintenance','Mantenimiento','Incluido en el plan Base',true,true,10),
('purchasing','Inventario y compras','Incluido en el plan Base',true,true,11),
('groups','Grupos y eventos','Incluido en el plan Base',true,true,12),
('booking_engine','Motor de reservas directas','Enlace de reservas propio, calendario de precios y disponibilidad del PMS. Funciona sin contratar el sitio web.',false,true,13),
('channel_manager','Channel Manager','Sincronización con Booking y otros canales.',false,true,14),
('arca','Facturación electrónica ARCA','Emisión de comprobantes fiscales.',false,true,15),
('whatsapp','OlivIA Ventas 24/7','Atención comercial y seguimiento de consultas por WhatsApp.',false,true,16),
('ai','OlivIA Agents','Agentes para recepción, administración y operación. Rutinas y alertas con control humano.',false,true,17),
('revenue','Tarifas inteligentes','Herramientas para optimizar ingresos.',false,true,18),
('guest_crm','CRM Marketing','Segmentación, campañas y seguimiento de oportunidades comerciales.',false,true,19),
('intelligence','Inteligencia avanzada y multipropiedad','Indicadores avanzados y visión consolidada de propiedades autorizadas.',false,true,20),
('automations','Automatizaciones avanzadas','Flujos configurables, integraciones y acciones recurrentes.',false,true,21),
('keys_access','Llaves y accesos','Gestión de accesos e integraciones compatibles; hardware no incluido.',false,true,22),
('website_booking','Sitio web del hotel','Web personalizable con contacto directo. Integra reservas si se contrata el motor.',false,true,23)
on conflict(module_code) do update set base_required=excluded.base_required,label=excluded.label,description=excluded.description,active=true;
insert into public.hotel_plan_modules(plan_code,module_code,enabled)
select 'base',code,true from unnest(array['maintenance','purchasing','groups']) code
on conflict(plan_code,module_code) do update set enabled=true;

-- One resolver for authenticated, public site and background paths. Deny expired subscriptions before checking overrides.
create function private.hl_catalog_access(pid uuid,feature text) returns boolean language sql stable security definer set search_path='' as $$
 with sub as (select * from public.hotel_subscriptions where property_id=pid order by created_at desc,id desc limit 1)
 select exists(select from public.hotel_module_catalog where module_code=feature and active)
 and exists(select from public.properties where id=pid)
 and not exists(select from sub where not coalesce(status='active' or (status='trialing' and trial_ends_at>now()) or (status='grace' and grace_ends_at>now()),false))
 and (feature in ('core_pms','finance','housekeeping','groups','maintenance','purchasing')
 or coalesce((select enabled from public.hotel_feature_entitlements where property_id=pid and feature_code=feature order by updated_at desc limit 1),
 exists(select from sub join public.hotel_plan_modules pm using(plan_code) where sub.plan_code<>'base' and pm.enabled and pm.module_code=feature)))
$$;
revoke all on function private.hl_catalog_access(uuid,text) from public,anon,authenticated;
create or replace function private.property_has_module(p_property_id uuid,p_module_code text)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(private.user_has_property_access(p_property_id) and private.hl_catalog_access(p_property_id,p_module_code),false)
$$;
revoke all on function private.property_has_module(uuid,text) from public,anon;
grant execute on function private.property_has_module(uuid,text) to authenticated;
create or replace function private.hl_agent_enabled(pid uuid,feature text) returns boolean language sql stable security definer set search_path='' as $$
 select private.hl_catalog_access(pid,feature)
$$;
-- Trigger and admin both use core instead of paid marketing for the guest inbox.
do $migration$
declare f record; stmt text;
begin
 for f in select oid from pg_proc where pronamespace='private'::regnamespace and proname in ('hl_agent_manage','hl_agent_incoming') loop
  stmt:=pg_get_functiondef(f.oid);
  if position('''guest_crm''' in stmt)=0 then raise exception 'Agent dependency changed'; end if;
  execute replace(stmt,'''guest_crm''','''core_pms''');
 end loop;
end $migration$;

-- Preserve existing validators, idempotency checks, role checks, signatures and grants.
create function private.hl_motor_available(sl text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.hotel_booking_engines e where e.slug=lower(trim(sl)) and e.enabled and private.hl_catalog_access(e.property_id,'booking_engine'))
$$;
revoke all on function private.hl_motor_available(text) from public,anon,authenticated;
grant usage on schema private to service_role;
grant execute on function private.hl_motor_available(text) to service_role;

do $migration$
declare f record; stmt text; n int:=0;
begin
 for f in select oid,proname from pg_proc where pronamespace='public'::regnamespace and proname in ('hl_public_booking_availability','hl_public_booking_create','hl_public_booking_create_validated','hl_public_booking_plan_availability','hl_public_booking_voucher_availability','hl_booking_checkout') loop
  stmt:=pg_get_functiondef(f.oid);
  if position('begin' in stmt)=0 then raise exception 'Unrecognized booking function %',f.proname; end if;
  execute regexp_replace(stmt,'\mbegin\M',$guard$begin
   if not private.hl_motor_available(p_slug) then raise exception 'Motor no disponible'; end if;
  $guard$);
  n:=n+1;
 end loop;
 if n<>6 then raise exception 'Unexpected booking signature count %',n; end if;
end $migration$;

-- A web-only subscription can publish contact details without enabling the booking engine.
do $migration$
declare stmt text; old_stmt text;
begin
 old_stmt:=pg_get_functiondef('public.hl_public_booking_config(text)'::regprocedure);
 stmt:=replace(old_stmt,'where slug=lower(trim(p_slug)) and enabled=true;', $code$where slug=lower(trim(p_slug)) and (private.hl_motor_available(p_slug) or (private.hl_catalog_access(property_id,'website_booking') and exists(select from public.hotel_websites ws where ws.property_id=hotel_booking_engines.property_id and ws.mode='managed' and ws.enabled)));$code$);
 stmt:=replace(stmt,$code$'website_enabled',coalesce(w.enabled,true)$code$,$code$'booking_enabled',private.hl_motor_available(p_slug),'website_enabled',coalesce(w.enabled and w.mode='managed',false) and private.hl_catalog_access(e.property_id,'website_booking')$code$);
 if position('''booking_enabled''' in stmt)=0 or position('ws.property_id' in stmt)=0 then raise exception 'Unexpected public configuration'; end if;
 execute stmt;
 stmt:=pg_get_functiondef('public.hl_public_site_by_domain(text)'::regprocedure);
 execute replace(stmt,'e.property_id=w.property_id and e.enabled=true',$code$e.property_id=w.property_id and private.hl_catalog_access(w.property_id,'website_booking')$code$);
end $migration$;
-- Restrictive policies intersect with existing per-property and staff role policies.
do $migration$
declare t record;
begin
 for t in select * from (values
 ('hotel_websites','website_booking'),('hotel_automations','automations'),
 ('hotel_revenue_recommendations','revenue'),('hotel_crm_opportunities','guest_crm'),
 ('hotel_crm_opportunity_activities','guest_crm'),('hotel_channel_connections','channel_manager'),
 ('hotel_access_points','keys_access'),('hotel_access_policies','keys_access'),('hotel_access_links','keys_access'),
 ('hotel_groups','groups'),('hotel_group_rooming','groups'),('hotel_group_inventory_blocks','groups'),
 ('hotel_group_quotes','groups'),('hotel_group_quote_lines','groups')) as x(tbl,feature)
 loop
  if not exists(select from information_schema.columns where table_schema='public' and table_name=t.tbl and column_name='property_id') then raise exception 'No scope for %',t.tbl; end if;
  execute format('create policy hl14_module_scope on public.%I as restrictive for all to authenticated using (private.property_has_module(property_id,%L)) with check (private.property_has_module(property_id,%L))',t.tbl,t.feature,t.feature);
 end loop;
end $migration$;
create policy hl14_booking_insert on public.hotel_booking_engines as restrictive for insert to authenticated with check(private.property_has_module(property_id,'booking_engine') or (not enabled and private.property_has_module(property_id,'website_booking')));
create policy hl14_booking_edit on public.hotel_booking_engines as restrictive for update to authenticated using(private.property_has_module(property_id,'booking_engine') or private.property_has_module(property_id,'website_booking')) with check(private.property_has_module(property_id,'booking_engine') or private.property_has_module(property_id,'website_booking'));
create policy hl14_booking_delete on public.hotel_booking_engines as restrictive for delete to authenticated using(private.property_has_module(property_id,'booking_engine'));
create function private.hl14_engine_switch() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null and (new.enabled is distinct from old.enabled or new.property_id is distinct from old.property_id) and not private.property_has_module(new.property_id,'booking_engine') then raise exception 'Motor no contratado'; end if;
 return new;
end $$;
revoke all on function private.hl14_engine_switch() from public,anon,authenticated;
create trigger hl14_engine_state before update of enabled,property_id on public.hotel_booking_engines for each row execute function private.hl14_engine_switch();

create table private.hl_stock_items(
 id uuid primary key default gen_random_uuid(),property_id uuid not null references public.properties(id) on delete cascade,
 name text not null check(length(trim(name)) between 1 and 120),unit text not null check(length(trim(unit)) between 1 and 20),
 minimum numeric(14,3) not null default 0 check(minimum>=0),qty numeric(14,3) not null default 0 check(qty>=0),
 unique(property_id,id),unique(property_id,name));
create table private.hl_stock_moves(
 property_id uuid not null,item_id uuid not null,request_id uuid not null,
 kind text not null check(kind in ('purchase','in','out')),qty numeric(14,3) not null check(qty>0),
 vendor text,cost numeric(14,2) check(cost>=0),actor uuid not null,created_at timestamptz default now(),
 primary key(property_id,request_id),foreign key(property_id,item_id) references private.hl_stock_items(property_id,id) on delete cascade);
create index hl_stock_recent on private.hl_stock_moves(property_id,created_at desc);
alter table private.hl_stock_items enable row level security;
alter table private.hl_stock_moves enable row level security;
revoke all on private.hl_stock_items,private.hl_stock_moves from public,anon,authenticated;
create function private.hl_stock_desk(pid uuid,op text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare item uuid; amount numeric(14,3); req uuid;
begin
 if auth.uid() is null or not private.property_has_module(pid,'purchasing') or not coalesce(private.user_has_property_role(pid,array['owner','admin','manager','reception','night_audit','housekeeping','maintenance']),false) then raise exception 'Sin acceso a inventario'; end if;
 if op='create' then
  insert into private.hl_stock_items(property_id,name,unit,minimum) values(pid,trim(payload->>'name'),trim(payload->>'unit'),(payload->>'minimum')::numeric);
 elsif op in ('purchase','in','out') then
  item:=(payload->>'item')::uuid; amount:=(payload->>'qty')::numeric; req:=(payload->>'request')::uuid;
  if amount::text='NaN' or amount<=0 then raise exception 'Cantidad inválida';end if;
  perform from private.hl_stock_items where property_id=pid and id=item for update;
  if not found then raise exception 'Artículo inexistente';end if;
  insert into private.hl_stock_moves(property_id,item_id,request_id,kind,qty,vendor,cost,actor)
  values(pid,item,req,op,amount,left(payload->>'vendor',160),nullif(payload->>'cost','')::numeric,auth.uid()) on conflict do nothing;
  if found then
   update private.hl_stock_items set qty=qty+case when op='out' then -amount else amount end where property_id=pid and id=item and (op<>'out' or qty>=amount);
   if not found then raise exception 'Stock insuficiente';end if;
  end if;
 elsif op is distinct from 'list' then raise exception 'Operación inválida';end if;
 return jsonb_build_object('items',(select jsonb_agg(i order by i.name) from private.hl_stock_items i where property_id=pid),
 'moves',(select jsonb_agg(m order by m.created_at desc) from (select item_id,kind,qty,vendor,cost,created_at from private.hl_stock_moves where property_id=pid order by created_at desc limit 50)m));
end $$;
create function public.hl_stock_desk(pid uuid,op text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select private.hl_stock_desk(pid,op,payload)$$;
create function private.hl_link_group(pid uuid,gid uuid,num text) returns void language plpgsql security definer set search_path='' as $$
declare r public.reservas%rowtype;
begin
 if auth.uid() is null or not private.property_has_module(pid,'groups') or not coalesce(private.user_has_property_role(pid,array['owner','admin','manager','reception','night_audit','revenue']),false) then raise exception 'Sin acceso a grupos'; end if;
 perform from public.hotel_groups where property_id=pid and id=gid and status not in ('cancelled','completed') for update;
 if not found then raise exception 'Grupo cerrado o inexistente';end if;
 select * into strict r from public.reservas where property_id=pid and numero_reserva=trim(num) and merged_into_id is null for update;
 if r.group_id is not null and r.group_id<>gid then raise exception 'La reserva ya pertenece a otro grupo'; end if;
 if r.group_id is null then update public.reservas set group_id=gid where id=r.id and property_id=pid;end if;
 if not exists(select from public.hotel_group_rooming where group_id=gid and property_id=pid and reservation_id=r.id) then
 insert into public.hotel_group_rooming(property_id,group_id,reservation_id,room_id,guest_name,status) values(pid,gid,r.id,r.habitacion_id,coalesce(r.nombre_huesped,'Huésped'),'reserved');
 end if;
exception when no_data_found then raise exception 'No se encontró la reserva';end $$;
create function public.hl_link_group(pid uuid,gid uuid,num text) returns void language sql security invoker set search_path='' as $$select private.hl_link_group(pid,gid,num)$$;
revoke all on function private.hl_stock_desk(uuid,text,jsonb),public.hl_stock_desk(uuid,text,jsonb),private.hl_link_group(uuid,uuid,text),public.hl_link_group(uuid,uuid,text) from public,anon;
grant execute on function private.hl_stock_desk(uuid,text,jsonb),public.hl_stock_desk(uuid,text,jsonb),private.hl_link_group(uuid,uuid,text),public.hl_link_group(uuid,uuid,text) to authenticated;
notify pgrst,'reload schema';

-- Skip paid jobs after expiry. Keep the core transitions and door credential revocation intact.
do $jobs$
declare f record; stmt text; n int:=0;
begin
 for f in select oid,proname from pg_proc where pronamespace in ('public'::regnamespace,'private'::regnamespace) and prosecdef and proname in ('hl_channel_queue_change','hl_emit_reservation_automation_events','hl_apply_automation_event_action','hl_access_ensure_grant','hl_access_readiness') loop
  stmt:=pg_get_functiondef(f.oid);
  case f.proname
   when 'hl_channel_queue_change' then stmt:=regexp_replace(stmt,'\mbegin\M',$guard$begin if not private.hl_catalog_access(p_property_id,'channel_manager') then return; end if;$guard$);
   when 'hl_access_ensure_grant' then stmt:=replace(stmt,'if r.habitacion_id is null then',$guard$if not private.hl_catalog_access(r.property_id,'keys_access') then raise exception 'Accesos no contratados';end if;if r.habitacion_id is null then$guard$);
   when 'hl_access_readiness' then stmt:=replace(stmt,'if not private.user_has_property_access(v_property) then',$guard$if not private.property_has_module(v_property,'keys_access') then$guard$);
   else stmt:=regexp_replace(stmt,'\mbegin\M',$guard$begin if not private.hl_catalog_access(new.property_id,'automations') then return new; end if;$guard$);
  end case;
  if stmt=pg_get_functiondef(f.oid) then raise exception 'Guard missing %',f.proname;end if;
  execute stmt;n:=n+1;
 end loop;
 if n<>5 then raise exception 'Unexpected job signature count %',n;end if;
end $jobs$;
