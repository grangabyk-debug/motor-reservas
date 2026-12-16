do $guard$
declare
  v_def text;
  v_old constant text := 'if not private.hl_operational_property_access(v_room.property_id) then raise exception using errcode=''42501'',message=''No tenés acceso a esta propiedad.''; end if;';
  v_new constant text := 'if auth.uid() is null or not private.hl_operational_property_role(v_room.property_id,array[''owner'',''manager'',''reception'',''housekeeping'']::text[]) or not private.property_has_module(v_room.property_id,''housekeeping'') then raise exception using errcode=''42501'',message=''No tenés permiso para modificar la condición de limpieza.''; end if;';
begin
  select pg_get_functiondef('public.hl_housekeeping_set_room_state(bigint,text,jsonb,text,text)'::regprocedure) into v_def;
  if strpos(v_def,v_new)>0 then return; end if;
  if strpos(v_def,v_old)=0 then raise exception 'Unexpected housekeeping function definition; review before applying'; end if;
  execute replace(v_def,v_old,v_new);
end;
$guard$;
