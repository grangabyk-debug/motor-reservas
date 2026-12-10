create table public.hl_admin_message_templates (
 id uuid primary key default gen_random_uuid(), title text not null check(char_length(trim(title)) between 1 and 100),
 category text not null default 'General' check(category in ('General','Bienvenida','Soporte','Seguimiento','Comercial')),
 body text not null check(char_length(trim(body)) between 1 and 3000), created_by uuid default auth.uid() references auth.users(id), created_at timestamptz not null default now()
);
alter table public.hl_admin_message_templates enable row level security;
revoke all on public.hl_admin_message_templates from public,anon,authenticated;
grant select,delete on public.hl_admin_message_templates to authenticated;
grant insert(title,category,body),update(title,category,body) on public.hl_admin_message_templates to authenticated;
create policy hl_admin_templates_select on public.hl_admin_message_templates for select to authenticated using ((select public.hl_is_platform_admin()));
create policy hl_admin_templates_insert on public.hl_admin_message_templates for insert to authenticated with check ((select public.hl_is_platform_admin()) and created_by=(select auth.uid()));
create policy hl_admin_templates_update on public.hl_admin_message_templates for update to authenticated using ((select public.hl_is_platform_admin())) with check ((select public.hl_is_platform_admin()));
create policy hl_admin_templates_delete on public.hl_admin_message_templates for delete to authenticated using ((select public.hl_is_platform_admin()));
insert into public.hl_admin_message_templates(title,category,body) values
 ('Bienvenida al PMS','Bienvenida','¡Hola! Les damos la bienvenida a Habitación Llena. Estamos para acompañarlos durante la configuración inicial. Si necesitan ayuda con las habitaciones, tarifas o el planning, pueden escribirnos por este canal.'),
 ('Consulta recibida','Soporte','¡Hola! Recibimos su consulta. Vamos a revisar lo que nos comentan y les responderemos por este mismo canal. Gracias por avisarnos.'),
 ('Pedir información de una incidencia','Soporte','¿Podrían indicarnos qué estaban intentando hacer, en qué sección del PMS ocurrió y qué mensaje apareció? Si pueden, adjunten una captura sin datos personales de huéspedes. Así podremos revisar el caso con mayor precisión.'),
 ('Seguimiento de puesta en marcha','Seguimiento','¡Hola! Queríamos saber cómo vienen con la puesta en marcha de Habitación Llena. ¿Hay algún paso de la configuración en el que necesiten que los acompañemos?'),
 ('Seguimiento de prueba','Comercial','¡Hola! Queríamos conocer su experiencia con el PMS durante la prueba. ¿Hay alguna funcionalidad que quieran revisar con nosotros o alguna duda antes de continuar?');
create function public.hl_admin_open_tasks() returns table(id uuid,property_id uuid,property_name text,has_subscription boolean,body text,responsible text,due_on date,created_at timestamptz) language plpgsql stable security definer set search_path='' as $$
begin
 if not public.hl_is_platform_admin() then raise exception 'Not authorized' using errcode='42501'; end if;
 return query select w.id,w.property_id,p.name,exists(select 1 from public.hotel_subscriptions s where s.property_id=w.property_id),w.body,w.responsible,w.due_on,w.created_at from public.hl_client_work_items w join public.properties p on p.id=w.property_id where w.kind='task' and w.status='open' order by w.due_on nulls last,w.created_at desc limit 200;
end $$;
revoke all on function public.hl_admin_open_tasks() from public,anon,authenticated;
grant execute on function public.hl_admin_open_tasks() to authenticated;
