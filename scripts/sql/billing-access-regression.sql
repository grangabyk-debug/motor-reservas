set role authenticated;
select set_config('fixture.uid','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false);
do $t$
declare n int; denied boolean:=false;
begin
 if (select count(*) from public.reservas)<>3 then raise exception 'vigente, gracia, legado o aislamiento incorrectos';end if;
 if (select count(*) from public.hotel_support_threads)<>4 then raise exception 'soporte bloqueado';end if;
 if (select count(*) from public.hotel_subscriptions)<>4 then raise exception 'facturación bloqueada';end if;
 update public.reservas set property_id=property_id where property_id='22222222-2222-4222-8222-222222222222';
 get diagnostics n=row_count;if n<>0 then raise exception 'mora permite update';end if;
 begin insert into public.reservas(property_id) values('22222222-2222-4222-8222-222222222222'); exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'mora permite insert';end if;
 perform set_config('fixture.property','22222222-2222-4222-8222-222222222222',false);
 if public.hl_checkout_reservation_atomic(1) then raise exception 'RPC permite mora';end if;
 perform set_config('fixture.property','11111111-1111-4111-8111-111111111111',false);
 if not public.hl_checkout_reservation_atomic(1) then raise exception 'RPC bloquea vigente';end if;
 perform set_config('fixture.property','55555555-5555-4555-8555-555555555555',false);
 if public.hl_checkout_reservation_atomic(1) then raise exception 'RPC permite otro hotel';end if;
end;
$t$;
reset role;
update private.fixture_contracts set status='active' where property_id='22222222-2222-4222-8222-222222222222';
set role authenticated;
do $t$ begin if (select count(*) from public.reservas)<>4 then raise exception 'no reactivó';end if;end;$t$;
reset role;
