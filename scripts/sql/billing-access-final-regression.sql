set role authenticated;
select set_config('fixture.uid','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false);
do $t$
begin
 perform set_config('fixture.property','22222222-2222-4222-8222-222222222222',false);
 if not private.hl_checkin_rooms_confirmed_core(1,array[1]::bigint[],false) then raise exception 'fixture no reactivado';end if;
 perform set_config('fixture.property','55555555-5555-4555-8555-555555555555',false);
 if private.hl_checkin_rooms_confirmed_core(1,array[1]::bigint[],false) or public.hl_merge_reservations_atomic_impl_v1(1,2) then raise exception 'hotel ajeno';end if;
end;$t$;
reset role;
update private.fixture_contracts set status='past_due' where property_id='22222222-2222-4222-8222-222222222222';
set role authenticated;
do $t$ begin
 perform set_config('fixture.property','22222222-2222-4222-8222-222222222222',false);
 if private.hl_checkin_rooms_confirmed_core(1,array[1]::bigint[],false) or public.hl_merge_reservations_atomic_impl_v1(1,2) then raise exception 'mora permite RPC';end if;
end;$t$;
reset role;

set role authenticated;
do $t$
declare denied boolean:=false;
begin
 perform set_config('fixture.property','22222222-2222-4222-8222-222222222222',false);
 if public.hl_housekeeping_assign_task(null,null) or public.hl_import_commit_batch(null) or public.hl_move_inhouse_same_day_room_atomic(1,2,3,false) then raise exception 'mora permite operaciones';end if;
 begin perform public.hl_set_reservation_room_movement_lock(1,2,true,'test');exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'mora permite bloqueo habitación';end if;
 perform set_config('fixture.property','11111111-1111-4111-8111-111111111111',false);
 if not public.hl_set_reservation_room_movement_lock(1,2,true,'test') then raise exception 'vigente bloqueado';end if;
end;$t$;
reset role;
