alter table public.bloqueos add column if not exists courtesy_expires_at timestamptz, add column if not exists courtesy_guest_name text, add column if not exists courtesy_contact text;
alter table public.bloqueos add constraint hl_courtesy_hold_fields check (courtesy_expires_at is null or (coalesce(motivo,'')='Cortesía' and nullif(btrim(coalesce(courtesy_guest_name,'')),'') is not null and nullif(btrim(coalesce(courtesy_contact,'')),'') is not null and courtesy_expires_at>created_at));
create index if not exists hl_courtesy_expiry_idx on public.bloqueos(courtesy_expires_at) where courtesy_expires_at is not null;

create or replace function public.hl_create_courtesy_hold(p_property_id uuid,p_room_ids bigint[],p_start date,p_end date,p_hours integer,p_guest_name text,p_contact text,p_detail text default null)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
 v_group uuid:=gen_random_uuid();
 v_rooms bigint[];
 v_room bigint;
 v_expiry timestamptz:=statement_timestamp()+make_interval(hours=>p_hours);
begin
 if auth.uid() is null or not private.hl_operational_property_role(p_property_id,array['owner','manager','reception','night_audit']::text[]) then raise exception using errcode='42501',message='No tenés permiso para crear una cortesía.'; end if;
 if p_hours is null or p_hours<1 or p_hours>168 or p_start is null or p_end is null or p_end<=p_start then raise exception using errcode='22023',message='Fechas o vencimiento inválidos (1 a 168 horas).'; end if;
 if nullif(btrim(coalesce(p_guest_name,'')),'') is null or nullif(btrim(coalesce(p_contact,'')),'') is null or length(p_guest_name)>200 or length(p_contact)>250 then raise exception using errcode='22023',message='Indicá el nombre y contacto del huésped.'; end if;
 select array_agg(distinct x order by x) into v_rooms from unnest(p_room_ids) x where x is not null;
 if coalesce(cardinality(v_rooms),0)=0 or cardinality(v_rooms)>100 then raise exception using errcode='22023',message='Elegí entre 1 y 100 habitaciones.'; end if;
 foreach v_room in array v_rooms loop
   perform pg_advisory_xact_lock(hashtextextended(p_property_id::text||':'||v_room::text,0));
   if not exists(select 1 from public.habitaciones h where h.id=v_room and h.property_id=p_property_id and h.activa is distinct from false and coalesce(h.estado,'') not in ('mantenimiento','fuera_servicio')) then raise exception using errcode='22023',message='Una habitación no está disponible para cortesía.'; end if;
 end loop;
 insert into public.bloqueos(property_id,user_id,habitacion_id,fecha_desde,fecha_hasta,motivo,detalle,block_group,courtesy_expires_at,courtesy_guest_name,courtesy_contact)
 select p_property_id,auth.uid(),x,p_start,p_end,'Cortesía',nullif(btrim(p_detail),''),v_group,v_expiry,btrim(p_guest_name),btrim(p_contact) from unnest(v_rooms) x;
 return v_group;
end;$$;
revoke all on function public.hl_create_courtesy_hold(uuid,bigint[],date,date,integer,text,text,text) from public,anon;
grant execute on function public.hl_create_courtesy_hold(uuid,bigint[],date,date,integer,text,text,text) to authenticated;
create or replace function private.hl_expire_courtesy_holds() returns bigint language plpgsql security invoker set search_path='' as $$
declare v_count bigint;
begin
 delete from public.bloqueos where motivo='Cortesía' and courtesy_expires_at is not null and courtesy_expires_at<=statement_timestamp();
 get diagnostics v_count=row_count;
 return v_count;
end;$$;
revoke all on function private.hl_expire_courtesy_holds() from public,anon,authenticated;
-- Use the existing release audit and queue triggers. Mark the automatic actor explicitly.
do $audit$
declare d text; old_expr constant text:='coalesce(auth.uid(),v_row.user_id),v_row.motivo'; new_expr constant text:='case when tg_op=''DELETE'' and auth.uid() is null and v_row.courtesy_expires_at<=statement_timestamp() then null else coalesce(auth.uid(),v_row.user_id) end,v_row.motivo';
begin
 select pg_get_functiondef('private.hl_room_block_audit_trigger()'::regprocedure) into d;
 if strpos(d,new_expr)=0 then
  if strpos(d,old_expr)=0 then raise exception 'Unexpected audit definition'; end if;
  execute replace(d,old_expr,new_expr);
 end if;
end;$audit$;
create extension if not exists pg_cron;
select cron.schedule('hl-expire-courtesy-holds','* * * * *','select private.hl_expire_courtesy_holds();');
