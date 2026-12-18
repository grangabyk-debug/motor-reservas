-- Solo para staging con un hotel QA completo, calendario uniforme y otro Base.
-- La transacción revierte también el historial y las notificaciones de inventario.
begin;
do $test$
declare
  p record; b record; r jsonb; first_row jsonb; picked jsonb; cfg jsonb; request jsonb;
  before_rates jsonb; after_rates jsonb; audit uuid;
begin
  select * into strict p from public.properties where private.hl_catalog_access(id,'revenue') and owner_id is not null limit 1;
  select * into strict b from public.properties where not private.hl_catalog_access(id,'revenue') and owner_id is not null limit 1;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b.owner_id,'role','authenticated')::text,true);
  begin
    perform public.hl_smart_rates(b.id,'read','{}');
    raise exception 'Base pudo consultar';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
  begin
    perform public.hl_smart_rates(p.id,'read','{}');
    raise exception 'Acceso cruzado';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',p.owner_id,'role','authenticated')::text,true);
  r:=public.hl_smart_rates(p.id,'read','{}');
  if not (r->>'canWrite')::boolean then raise exception 'Faltan permisos'; end if;
  select value into strict first_row from jsonb_array_elements(r->'rows') where value->>'blocked' is null and value->>'decision' is null and (value->>'occ')::numeric<70 limit 1;
  cfg:=r->'rules'||jsonb_build_object('high',75,'low',35,'eventUp',10,'events',jsonb_build_array(jsonb_build_object(
    'name','Festival QA','from',first_row->>'day','to',first_row->>'day')),
    'bounds',jsonb_build_object(first_row->>'type',jsonb_build_object('min',1,'max',(first_row->>'current')::numeric+1)));
  perform public.hl_smart_rates(p.id,'save',jsonb_build_object('version',r->'version','rules',cfg));
  begin
    perform public.hl_smart_rates(p.id,'save',jsonb_build_object('version',r->'version','rules',cfg));
    raise exception 'Se pisaron reglas';
  exception when raise_exception then if sqlerrm not like 'Las reglas cambiaron%' then raise; end if; end;
  r:=public.hl_smart_rates(p.id,'read','{}');
  select value into strict picked from jsonb_array_elements(r->'rows') where value->>'type'=first_row->>'type' and value->>'day'=first_row->>'day';
  if picked->>'reason'<>'event' or not (picked->>'limited')::boolean or (picked->>'target')::numeric<>(picked->>'current')::numeric+1
    then raise exception 'Falló el tope'; end if;
  request:=jsonb_build_object('items',jsonb_build_array(picked));
  begin
    perform public.hl_smart_rates(p.id,'apply',jsonb_build_object('items',jsonb_build_array(picked,picked)));
    raise exception 'Aceptó fechas duplicadas';
  exception when raise_exception then if sqlerrm not like 'La selección%' then raise; end if; end;
  select jsonb_agg(to_jsonb(c)-'updated_at' order by id) into before_rates from public.hotel_rate_calendar c where property_id=p.id;
  perform public.hl_smart_rates(p.id,'apply',request);
  r:=public.hl_smart_rates(p.id,'read','{}');
  audit:=(r#>>'{history,0,id}')::uuid;
  if not exists(select from jsonb_array_elements(r->'rows') i where i->>'day'=picked->>'day' and i->>'type'=picked->>'type'
    and i->'current'=picked->'target' and i->>'decision'='apply' and i->'current'=i->'target') then raise exception 'Precio final incorrecto'; end if;
  begin
    perform public.hl_smart_rates(p.id,'apply',request);
    raise exception 'Doble aplicación';
  exception when raise_exception then if sqlerrm not like 'Cambió la propuesta%' then raise; end if; end;
  begin
    update public.hotel_rate_calendar c set updated_at=clock_timestamp() from public.habitaciones h
      where c.property_id=p.id and h.property_id=p.id and c.habitacion_id=h.id and trim(h.tipo)=picked->>'type' and c.stay_date=(picked->>'day')::date;
    perform public.hl_smart_rates(p.id,'undo',jsonb_build_object('id',audit));
    raise exception 'Deshizo una edición posterior';
  exception when raise_exception then if sqlerrm not like 'Cambió el calendario%' then raise; end if; end;
  perform public.hl_smart_rates(p.id,'undo',jsonb_build_object('id',audit));
  select jsonb_agg(to_jsonb(c)-'updated_at' order by id) into after_rates from public.hotel_rate_calendar c where property_id=p.id;
  if before_rates is distinct from after_rates then raise exception 'Quedaron diferencias'; end if;
  begin
    perform public.hl_smart_rates(p.id,'apply',request);
    raise exception 'Aceptó versión vieja';
  exception when raise_exception then if sqlerrm not like 'Cambió la propuesta%' then raise; end if; end;
  r:=public.hl_smart_rates(p.id,'read','{}');
  select value into strict picked from jsonb_array_elements(r->'rows') where value->>'type'=first_row->>'type' and value->>'day'=first_row->>'day';
  perform public.hl_smart_rates(p.id,'dismiss',jsonb_build_object('items',jsonb_build_array(picked)));
  r:=public.hl_smart_rates(p.id,'read','{}');
  perform public.hl_smart_rates(p.id,'undo',jsonb_build_object('id',r#>>'{history,0,id}'));
  cfg:=cfg||'{"custom":[{"name":"Pico","test":"gte","threshold":0,"scope":"hotel","types":[],"enabled":true,"earliest":0,"latest":364,"round":10,"change":12}]}'::jsonb;
  perform public.hl_smart_rates(p.id,'save',jsonb_build_object('version',r->'version','rules',cfg));
  r:=public.hl_smart_rates(p.id,'read','{}');
  select value into strict picked from jsonb_array_elements(r->'rows') where value->>'type'=first_row->>'type' and value->>'day'=first_row->>'day';
  if picked->>'reason' is distinct from 'rule' or picked->>'rule' is distinct from 'Pico' then raise exception 'Prioridad inválida'; end if;
  begin
    perform public.hl_smart_rates(p.id,'apply',jsonb_build_object('items',jsonb_build_array(picked||jsonb_build_object('manual',(picked->>'current')::numeric+10))));
    raise exception 'Ignoró límites';
  exception when raise_exception then if sqlerrm not like 'El precio manual%' then raise; end if; end;
  perform public.hl_smart_rates(p.id,'apply',jsonb_build_object('items',jsonb_build_array(picked||jsonb_build_object('manual',(picked->>'current')::numeric-0.01))));
  r:=public.hl_smart_rates(p.id,'read','{}');
  perform public.hl_smart_rates(p.id,'undo',jsonb_build_object('id',r#>>'{history,0,id}'));
  select jsonb_agg(value) into request from (select value from jsonb_array_elements(r->'rows')
    where value->>'blocked' is null and value->'current'<>value->'target' and value->>'type'<>first_row->>'type' limit 3) a;
  if jsonb_array_length(request)<>3 then raise exception 'Se requieren 3 propuestas QA adicionales'; end if;
  perform public.hl_smart_rates(p.id,'apply',jsonb_build_object('items',request));
  if (select count(*) from private.hl_smart_decisions where property_id=p.id and undone_at is null and after_signature is not null)<3
    then raise exception 'Lote sin verificar'; end if;
  update public.hotel_feature_entitlements set enabled=false where property_id=p.id and feature_code='revenue';
  begin
    perform public.hl_smart_rates(p.id,'apply',jsonb_build_object('items',jsonb_build_array(picked)));
    raise exception 'Acceso después de deshabilitar el módulo';
  exception when insufficient_privilege then null; end;
end $test$;
select 'OK' as smart_rates;
rollback;
