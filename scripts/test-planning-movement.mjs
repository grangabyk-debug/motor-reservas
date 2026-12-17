import test from "node:test"
import assert from "node:assert/strict"
import{planningMoveDates,resizeCheckout,planningTargetIssue}from"../app/pms-next/features/planning/planningMovementModel.mjs"
const stay={id:1,habitacion_id:1,cantidad_huespedes:2,fecha_entrada:"2026-12-15",fecha_salida:"2026-12-18"}
test("date shift preserves nights, resize uses relative pointer movement",()=>{assert.deepEqual(planningMoveDates(stay,"2026-12-20"),{start:"2026-12-20",end:"2026-12-23"});assert.equal(planningMoveDates(stay,"invalid"),null);assert.equal(resizeCheckout(stay.fecha_salida,stay.fecha_entrada,0,40),"2026-12-18");assert.equal(resizeCheckout(stay.fecha_salida,stay.fecha_entrada,40,40),"2026-12-19");assert.equal(resizeCheckout(stay.fecha_salida,stay.fecha_entrada,-500,40),"2026-12-16")})
test("drop preview ignores own reservation and rejects conflicts and unavailable rooms",()=>{const room={id:1,capacidad:2},overlaps=(o,id,start,end)=>o.habitacion_id===id&&o.fecha_entrada<end&&o.fecha_salida>start;assert.equal(planningTargetIssue(stay,room,"2026-12-15",[stay],overlaps),null);assert.match(planningTargetIssue(stay,room,"2026-12-15",[stay,{...stay,id:2,is_room_block:true}],overlaps),/bloqueo/);assert.match(planningTargetIssue(stay,{...room,estado:"mantenimiento"},"2026-12-15",[],overlaps),/no disponible/);assert.match(planningTargetIssue(stay,{...room,capacidad:1},"2026-12-15",[],overlaps),/Capacidad/)})

test("a clipped checkout is never shortened by a click",()=>{assert.equal(resizeCheckout("2027-02-01","2026-12-15",0,40,"2026-12-31"),"2027-02-01")})

import{planningCanMove,planningGroup,planningMoveRange}from"../app/pms-next/features/planning/planningMovementModel.mjs"
import{normalizePlanningPreferences}from"../app/pms-next/features/planning/planningPreferencesModel.mjs"
test("group drag validates individual segment capacity and does not shift dates or other units",()=>{
 const group={...stay,cantidad_huespedes:7,_reservation_room_ids:[1,2],_room_detail:{huespedes:3,shared_children:1}}
 const room={id:3,capacidad:2},overlap=(o,id,a,b)=>o.habitacion_id===id&&o.fecha_entrada<b&&o.fecha_salida>a
 assert.equal(planningGroup(group),true)
 assert.equal(planningTargetIssue(group,room,stay.fecha_entrada,[],overlap),null)
 assert.match(planningTargetIssue(group,{id:2,capacidad:4},stay.fecha_entrada,[],overlap),/pertenece/)
 assert.equal(planningMoveRange(group,"2026-12-16"),null)
 assert.deepEqual(planningMoveRange({...group,estado:"alojado"},"2026-12-16","2026-12-16"),{start:"2026-12-16",end:stay.fecha_salida})
 assert.equal(planningCanMove({...group,_room_checkout_date:"2026-12-16"}),false)
 assert.equal(planningCanMove({...group,_room_detail:{movement_locked:true}}),false)
})
test("in-house single-room drop preserves elapsed nights",()=>{
 assert.deepEqual(planningMoveRange({...stay,estado:"alojado"},stay.fecha_entrada,"2026-12-16"),{start:"2026-12-16",end:stay.fecha_salida})
 assert.equal(planningMoveRange({...stay,estado:"alojado"},"2026-12-17","2026-12-16"),null)
})
test("range and pinned action preferences retain only known options",()=>{
 assert.equal(normalizePlanningPreferences({rangeDays:7}).rangeDays,7)
 assert.equal(normalizePlanningPreferences({rangeDays:6}).rangeDays,52)
 assert.deepEqual(normalizePlanningPreferences({pinnedActions:["folio","bogus","folio","guest","stay","notes"]}).pinnedActions,["folio","guest","stay"])
})

import{planningMovementCounts,planningDailyPrice,planningPeriodDayWidth}from"../app/pms-next/features/planning/planningCalendarPresentation.mjs"
import{calendarIndex as planningRateIndex}from"../app/pms-next/features/rates/rateMatrixModel.mjs"
test("planning daily movement summary counts each room segment without blocked or cancelled stays",()=>{
 const day="2026-12-17",rooms=[{id:1},{id:2},{id:3,activa:false}],items=[{id:1,habitacion_id:1,habitaciones_ids:[1,2],fecha_entrada:day,fecha_salida:"2026-12-19"},{id:1,habitacion_id:1,fecha_entrada:day,fecha_salida:"2026-12-19"},{id:2,habitacion_id:2,fecha_entrada:"2026-12-15",fecha_salida:day},{id:3,habitacion_id:1,is_room_block:true,fecha_entrada:day,fecha_salida:day},{id:4,habitacion_id:3,fecha_entrada:day,fecha_salida:day},{id:5,habitacion_id:1,no_show:true,fecha_entrada:day,fecha_salida:day},{id:6,habitacion_id:1,estado:"cancelada",fecha_entrada:day,fecha_salida:day}]
 assert.deepEqual(planningMovementCounts(items,rooms,day),{arrivals:2,departures:1})
})
test("category daily prices read the canonical rate matrix and never fabricate a base price",()=>{
 const day="2026-12-17",rooms=[{id:1,tipo:"Doble",precio:999},{id:2,tipo:"Doble",precio:888},{id:3,tipo:"Triple",precio:777}],rates=[{habitacion_id:1,stay_date:day,price:100},{habitacion_id:2,stay_date:day,price:200}]
 const idx=planningRateIndex(rooms,rates)
 assert.deepEqual(planningDailyPrice(rooms.slice(0,2),day,idx,v=>v*2),{kind:"ready",min:200,max:400})
 assert.deepEqual(planningDailyPrice(rooms,day,idx),{kind:"missing"})
 assert.deepEqual(planningDailyPrice(rooms,day,null),{kind:"loading"})
 assert.deepEqual(planningDailyPrice([{id:4,tipo:"Doble",precio:42}],day,idx),{kind:"missing"})
})
test("short planning periods fit the available width while the 52 day view and relative zoom remain unchanged",()=>{
 assert.equal(planningPeriodDayWidth(1200,190,52,56),56)
 assert.equal(planningPeriodDayWidth(1170,190,14,38),70)
 assert.equal(planningPeriodDayWidth(1170,190,14,76),140)
 assert.equal(planningPeriodDayWidth(400,190,14,38),38)
})
