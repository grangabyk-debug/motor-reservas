-- La autorización de automatizaciones del portal está incluida en OlivIA Pro desde 20261218042500.
-- Mantener la misma comprobación que hl_agent_manage sin cambiar permisos ni activar el portal.
do $alignment$
declare
 body text:=pg_get_functiondef('private.hl_agent_studio_rpc(uuid,text,jsonb)'::regprocedure);
begin
 if position('private.property_has_module(pid,''automations'')' in body)=0 then
  raise exception 'No se encontró el control de capacidad esperado';
 end if;
 execute replace(body,'private.property_has_module(pid,''automations'')','private.property_has_module(pid,''ai'')');
end $alignment$;
