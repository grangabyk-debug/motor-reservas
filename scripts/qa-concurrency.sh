#!/usr/bin/env bash
# Two genuinely independent PostgreSQL sessions, disposable DB only.
set -euo pipefail
: "${QA_CONTAINER:?}"
db=structure_qa
psqlq(){ docker exec -i "$QA_CONTAINER" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d "$db" "$@"; }
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
auth="set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);"
create_res(){
 local main="$1" ids="$2" start="$3" end="$4"
 echo "select (public.hl_create_reservation_atomic(jsonb_build_object('property_id',md5('qa-hotel-1')::uuid,'user_id',auth.uid(),'alojamiento_id',1,'habitacion_id',$main,'habitaciones_ids',to_jsonb(array[$ids]::bigint[]),'fecha_entrada','$start','fecha_salida','$end','nombre_huesped','QA concurrent','cantidad_huespedes',1,'tarifa_noche',100000,'noches',2,'subtotal',200000,'precio_sin_impuestos_nacionales',200000,'estado','confirmada','moneda','ARS'),'[]')).id;"
}
race(){
 local label="$1" first="$2" second="$3"
 # The first connection holds its transaction while the other attempts to write.
 printf '%s\n' "begin;" "$auth" "$first" "select pg_sleep(3);" "commit;" | psqlq >"$tmp/$label-first" 2>&1 &
 local pid=$!
 local ready=0
 for i in $(seq 1 30); do
   if [ "$(psqlq -c "select count(*) from pg_stat_activity where datname='structure_qa' and wait_event='PgSleep' and pid<>pg_backend_pid()")" -ge 1 ]; then ready=1; break; fi
   sleep 0.1
 done
 if [ "$ready" -ne 1 ]; then cat "$tmp/$label-first"; wait "$pid" || true; return 1; fi
 local second_status=0
 printf '%s\n' "begin;" "$auth" "$second" "commit;" | psqlq >"$tmp/$label-second" 2>&1 || second_status=$?
 wait "$pid" || { cat "$tmp/$label-first"; return 1; }
 if [ "$second_status" -eq 0 ]; then echo "FAIL: competing operation committed: $label"; return 1; fi
 grep -Ei 'ya está ocupada|tiene un bloqueo operativo|invade una reserva activa|ya tiene una reserva|otro bloqueo que se superpone|exclusion constraint' "$tmp/$label-second"
 echo "PASS: $label"
}
race single "$(create_res 1 1 2032-03-01 2032-03-03)" "$(create_res 1 1 2032-03-01 2032-03-03)"
race secondary "$(create_res 2 2,3 2032-03-05 2032-03-07)" "$(create_res 4 4,3 2032-03-05 2032-03-07)"
race reservation_first "$(create_res 5 5 2032-03-09 2032-03-11)" "select (public.hl_block_room_atomic(5,'2032-03-09','2032-03-11','QA','QA')).id;"
race block_first "select (public.hl_block_room_atomic(6,'2032-03-13','2032-03-15','QA','QA')).id;" "$(create_res 6 6 2032-03-13 2032-03-15)"
direct_block(){
 local room="$1" start="$2" end="$3"
 echo "insert into public.bloqueos(property_id,user_id,habitacion_id,fecha_desde,fecha_hasta,motivo,detalle) values(md5('qa-hotel-1')::uuid,auth.uid(),$room,'$start','$end','QA','QA direct');"
}
race direct_reservation_first "$(create_res 7 7 2032-04-01 2032-04-03)" "$(direct_block 7 2032-04-01 2032-04-03)"
race direct_block_first "$(direct_block 8 2032-04-05 2032-04-07)" "$(create_res 8 8 2032-04-05 2032-04-07)"
race direct_block_overlap "$(direct_block 9 2032-04-09 2032-04-12)" "$(direct_block 9 2032-04-10 2032-04-13)"
# End is exclusive; adjacent blocks must be accepted.
printf '%s\n' 'begin;' "$auth" "$(direct_block 9 2032-04-12 2032-04-13)" 'commit;' | psqlq
# An existing block cannot be moved onto another active block.
status=0
printf '%s\n' 'begin;' "$auth" "update public.bloqueos set fecha_desde='2032-04-11' where habitacion_id=9 and fecha_desde='2032-04-12';" 'commit;' | psqlq >"$tmp/block-update" 2>&1 || status=$?
test "$status" -ne 0
grep -i 'otro bloqueo que se superpone' "$tmp/block-update"
test "$(psqlq -c "select count(*) from public.reservas where nombre_huesped='QA concurrent'")" = 4
test "$(psqlq -c "select count(*) from public.bloqueos where detalle='QA'")" = 1
test "$(psqlq -c "select count(*) from public.bloqueos where detalle='QA direct'")" = 3
# Test the actual cash integrity migration in its isolated fixture.
cash(){ docker exec -i "$QA_CONTAINER" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d cash_qa "$@"; }
sql="insert into public.hotel_cash_sessions(property_id,status) values('00000000-0000-4000-8000-000000000099','open');"
printf '%s\n' 'begin;' "$sql" 'select pg_sleep(3);' 'commit;' | cash >"$tmp/cash-first" 2>&1 &
pid=$!
ready=0
for i in $(seq 1 30); do
 if [ "$(cash -c "select count(*) from pg_stat_activity where datname='cash_qa' and wait_event='PgSleep'")" -ge 1 ]; then ready=1; break; fi
 sleep 0.1
done
test "$ready" = 1
status=0
cash -c "$sql" >"$tmp/cash-second" 2>&1 || status=$?
wait "$pid"
test "$status" -ne 0
grep -i 'duplicate key' "$tmp/cash-second"
test "$(cash -c "select count(*) from public.hotel_cash_sessions where property_id='00000000-0000-4000-8000-000000000099' and status='open'")" = 1
echo 'PASS: concurrent cash opening'
