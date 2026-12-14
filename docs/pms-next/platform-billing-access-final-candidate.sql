-- Incremental operational guard, preserving the existing roles and logic.
begin;
do $guard$
declare v record; target regprocedure; ddl text;
begin
 for v in select * from (values
 ('private.hl_checkin_rooms_confirmed_core(bigint, bigint[], boolean)','d79722bd5d1838df0d0597b9ed296f95'),
 ('public.hl_merge_reservations_atomic_impl_v1(bigint, bigint)','b32ec1c98c0dcb77ab37596c5e1e05a2')
 ) x(signature,expected_hash) loop
  target:=to_regprocedure(v.signature);
  if target is null then raise exception 'RPC missing %',v.signature;end if;
  ddl:=pg_get_functiondef(target);
  if md5(ddl)<>v.expected_hash or strpos(ddl,'private.user_has_property_role(')=0 then raise exception 'RPC changed %',v.signature;end if;
  execute replace(ddl,'private.user_has_property_role(','private.hl_operational_property_role(');
 end loop;
end;
$guard$;
commit;
