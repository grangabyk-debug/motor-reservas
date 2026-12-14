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
