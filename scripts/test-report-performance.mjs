import test from "node:test"
import assert from "node:assert/strict"
import{buildPerformance,previousPeriod,validRange}from "../app/pms-next/features/reports/reportPerformance.mjs"
const rooms=[{id:1,tipo:"Doble"},{id:2,tipo:"Triple"}],base={id:1,fecha_entrada:"2026-12-01",fecha_salida:"2026-12-04",estado:"confirmada",habitacion_id:1,habitaciones_ids:[1,2],habitaciones_detalle:[{habitacion_id:1,tarifa_noche:100},{habitacion_id:2,tarifa_noche:200}],moneda:"ARS",canal_reserva:"Directa",descuento_importe:90}
const calc=(reservations,currency="ARS")=>buildPerformance({rooms,reservations,from:"2026-12-02",to:"2026-12-03",currency})
test("counts room nights and allocates discount over whole stay",()=>{const r=calc([base]);assert.equal(r.sold,4);assert.equal(r.available,4);assert.equal(r.occupancy,100);assert.equal(r.revenue,540);assert.equal(r.adr,135);assert.equal(r.revpar,135);assert.equal(r.channels[0].bookings,1)})
test("partial checkout, excluded statuses and separate currencies",()=>{const r=calc([{...base,room_checkout_dates:{"2":"2026-12-03"}},{...base,id:2,estado:"cancelada"},{...base,id:3,no_show:true}],"USD");assert.equal(r.sold,3);assert.equal(r.revenue,0);assert.equal(r.adr,null);assert.equal(r.otherNights,3)})
test("overlapping room nights never inflate occupancy",()=>{const r=calc([base,{...base,id:2}]);assert.equal(r.occupancy,100);assert.equal(r.conflicts,4)})
test("previous period is equally long and adjacent",()=>{assert.deepEqual(previousPeriod("2026-12-02","2026-12-03"),{from:"2026-11-30",to:"2026-12-01"});assert.equal(validRange("2026-12-03","2026-12-02"),false)})
