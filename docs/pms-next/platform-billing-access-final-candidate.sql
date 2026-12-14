-- Incremental operational guard, preserving the existing roles and logic.
begin;
do $guard$
declare v record; target regprocedure; ddl text;
begin
 for v in select * from (values
 ('private.hl_checkin_rooms_confirmed_core(bigint, bigint[], boolean)','d79722bd5d1838df0d0597b9ed296f95'),
 ('public.hl_merge_reservations_atomic_impl_v1(bigint, bigint)','b32ec1c98c0dcb77ab37596c5e1e05a2'),
 ('public.hl_assign_channel_booking_room_atomic(uuid, bigint)','6fb56f9693063fc143f72171b0c3513e'),
 ('public.hl_charge_to_partner_account_atomic(bigint, uuid, jsonb, date, text)','aa3d9e0d110aa4f1436cac53716b308c'),
 ('public.hl_housekeeping_assign_task(uuid, uuid)','fd7a7cb289eb9e7dcc1e56e36968ce58'),
 ('public.hl_import_commit_batch(uuid)','4d6cc3183fdbd4195e625ee9262aee12'),
 ('public.hl_move_inhouse_group_room_segment_atomic_legacy_folios_v1(bigint, bigint, bigint, date, boolean)','9aea3417356aef93cbc71b5cdf231c5b'),
 ('public.hl_move_inhouse_room_segment_atomic(bigint, bigint, bigint, date, boolean, text)','1c36d77ef053966486f6618ef250e963'),
 ('public.hl_move_inhouse_same_day_room_atomic(bigint, bigint, bigint, boolean)','d28a694a7f127ce1b24ef1598c5bd781')
 ) x(signature,expected_hash) loop
  target:=to_regprocedure(v.signature);
  if target is null then raise exception 'RPC missing %',v.signature;end if;
  ddl:=pg_get_functiondef(target);
  if md5(ddl)<>v.expected_hash or strpos(ddl,'private.user_has_property_role(')=0 then raise exception 'RPC changed %',v.signature;end if;
  execute replace(ddl,'private.user_has_property_role(','private.hl_operational_property_role(');
 end loop;
end;
$guard$;
-- Preserve direct membership check on movement lock; add commercial access before any writes.
do $guard$
declare target regprocedure:=to_regprocedure('public.hl_set_reservation_room_movement_lock(bigint, bigint, boolean, text)'); ddl text; anchor text:='  v_assigned_ids := array(';
begin
 if target is null then raise exception 'RPC missing movement lock';end if;
 ddl:=pg_get_functiondef(target);
 if md5(ddl)<>'b9467db8ac60fb8ef4ebd39772e1fd17' or strpos(ddl,anchor)=0 then raise exception 'RPC changed movement lock';end if;
 execute replace(ddl,anchor,'  if not private.hl_operational_property_access(v_res.property_id) then raise exception using errcode=''42501'',message=''Suscripción no vigente.'';end if;'||chr(10)||anchor);
end;
$guard$;
commit;
