import test from "node:test";
import assert from "node:assert/strict";
import {roomIdsForNight,guestsForNight} from "../app/pms-next/features/reports/occupancySegments.mjs";
const base={habitacion_id:1,habitaciones_ids:[1,2],fecha_entrada:"2030-01-01",fecha_salida:"2030-01-05",cantidad_huespedes:4,habitaciones_detalle:[{habitacion_id:1,fecha_entrada:"2030-01-01",fecha_salida:"2030-01-05",huespedes:2},{habitacion_id:2,fecha_entrada:"2030-01-02",fecha_salida:"2030-01-05",cantidad_huespedes:2}],room_checkout_dates:{"1":"2030-01-03","2":"2030-01-04"}};
test("group staggered arrival and early departure",()=>{
 assert.deepEqual(roomIdsForNight(base,"2030-01-01"),[1]);assert.equal(guestsForNight(base,"2030-01-01"),2);
 assert.deepEqual(roomIdsForNight(base,"2030-01-02"),[1,2]);assert.equal(guestsForNight(base,"2030-01-02"),4);
 assert.deepEqual(roomIdsForNight(base,"2030-01-03"),[2]);assert.equal(guestsForNight(base,"2030-01-03"),2);
 assert.deepEqual(roomIdsForNight(base,"2030-01-04"),[]);assert.equal(guestsForNight(base,"2030-01-04"),0);
});
test("legacy rooms without details still respect dates and checkout",()=>{
 const r={...base,habitaciones_detalle:[]};
 assert.deepEqual(roomIdsForNight(r,"2030-01-03"),[2]);assert.deepEqual(roomIdsForNight(r,"2030-01-05"),[]);
});
test("moved and transient segments are not resurrected by legacy ids",()=>{
 const r={...base,habitaciones_ids:[1,2,3],room_checkout_dates:{},habitaciones_detalle:[{habitacion_id:1,fecha_entrada:"2030-01-01",fecha_salida:"2030-01-02",segment_role:"previous_room",huespedes:2},{habitacion_id:2,fecha_entrada:"2030-01-02",fecha_salida:"2030-01-05",huespedes:2},{habitacion_id:3,segment_role:"transient_room"}]};
 assert.deepEqual(roomIdsForNight(r,"2030-01-03"),[2]);assert.equal(guestsForNight(r,"2030-01-03"),2);
});
test("closed reservation with guest counts in details preserves historical occupancy",()=>{
 const r={...base,cantidad_huespedes:0};assert.equal(guestsForNight(r,"2030-01-02"),4);
});
