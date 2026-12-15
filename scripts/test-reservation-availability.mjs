import test from "node:test"
import assert from "node:assert/strict"
import {validStayRange,unavailableRoomIds,reservationAvailabilityState} from "../app/pms-next/features/planning/reservationAvailability.mjs"
const room=(id,capacidad=2,available=true)=>({id,capacidad,available,activa:true,estado:"libre"})
test("exact-range availability honors group room dates, early checkout, no-show and operational blocks",()=>{const reservations=[{habitacion_id:1,habitaciones_ids:[1,2],habitaciones_detalle:[{habitacion_id:2,fecha_entrada:"2026-12-18",fecha_salida:"2026-12-22"}],fecha_entrada:"2026-12-14",fecha_salida:"2026-12-22",room_checkout_dates:{"1":"2026-12-16"}},{habitacion_id:3,fecha_entrada:"2026-12-14",fecha_salida:"2026-12-22",no_show:true},{habitacion_id:4,fecha_entrada:"2026-12-14",fecha_salida:"2026-12-22",estado:"cancelada"}];assert.deepEqual([...unavailableRoomIds(reservations,[{habitacion_id:5,fecha_desde:"2026-12-15",fecha_hasta:"2026-12-17"},{habitacion_id:6,fecha_desde:"2026-12-17",fecha_hasta:"2026-12-19"}],"2026-12-16","2026-12-17")],["5"]);assert.deepEqual([...unavailableRoomIds(reservations,[],"2026-12-18","2026-12-19")],[ "2" ].map(String))})
test("sold out or insufficient combined capacity never displays a zero price or permits continuation",()=>{for(const [rooms,guests,kind] of [[[room(1,2,false)],2,"unavailable"],[[room(1,2)],3,"capacity"],[[],1,"unavailable"]]){const a=reservationAvailabilityState({status:"ready",rooms,guests,selectedIds:["1"]});assert.equal(a.kind,kind);assert.equal(a.showPrice,false);assert.equal(a.canContinue,false)}})
test("group selection remains possible; show amount only when chosen rooms fit",()=>{const rooms=[room(1),room(2)];const a=reservationAvailabilityState({status:"ready",rooms,guests:4,selectedIds:["1"]});assert.equal(a.canContinue,true);assert.equal(a.showPrice,false);assert.equal(reservationAvailabilityState({status:"ready",rooms,guests:4,selectedIds:["1","2"]}).showPrice,true);assert.equal(reservationAvailabilityState({status:"ready",rooms,guests:2,selectedIds:["1"]}).showPrice,true)})
test("loading, failure and invalid dates never pretend sold out or display price",()=>{for(const status of ["loading","error","invalid"]){const a=reservationAvailabilityState({status,rooms:[room(1)],selectedIds:["1"]});assert.equal(a.kind,status);assert.equal(a.canContinue,false);assert.equal(a.showPrice,false)}assert.equal(validStayRange("2026-12-14","2026-12-17"),true);assert.equal(validStayRange("2026-02-30","2026-03-03"),false);assert.equal(validStayRange("","2026-12-17"),false);assert.equal(validStayRange("2026-12-17","2026-12-17"),false)})

import{calendarIndex,reservationRateIssue}from"../app/pms-next/features/rates/rateMatrixModel.mjs"
test("fresh reservation price check preserves negotiated rates but never bypasses restrictions",()=>{
 const room={id:1,tipo:"Triple"},dates=["2026-12-15","2026-12-16"],checkout="2026-12-17",rows=[{habitacion_id:1,stay_date:dates[0],price:100},{habitacion_id:1,stay_date:dates[1],price:150}],idx=calendarIndex([room],rows)
 assert.equal(reservationRateIssue(room,dates,idx,checkout,{rate:125}),null)
 assert.equal(reservationRateIssue(room,dates,idx,checkout,{rate:120}),"changed")
 assert.equal(reservationRateIssue(room,dates,idx,checkout,{rate:120,manualRate:true}),null)
 assert.equal(reservationRateIssue(room,dates,idx,checkout,{rate:120},true),null)
 assert.equal(reservationRateIssue(room,dates,calendarIndex([room],rows.slice(0,1)),checkout,{rate:125}),"missing")
 const closed=calendarIndex([room],[...rows,{habitacion_id:1,stay_date:checkout,closed_to_departure:true}])
 assert.equal(reservationRateIssue(room,dates,closed,checkout,{rate:120},true),"ctd")
})
test("completed, merged and no-show stays do not consume current physical inventory",()=>{
 const items=["finalizada","fusionada","cancelada","confirmada"].map((estado,i)=>({estado,habitacion_id:i+1,fecha_entrada:"2026-12-15",fecha_salida:"2026-12-17"}))
 assert.deepEqual([...unavailableRoomIds(items,[],"2026-12-15","2026-12-17")],["4"])
})

import{reservationSelectionReady}from"../app/pms-next/features/planning/reservationAvailability.mjs"
test("confirmation requires every selected unit to remain available and enough combined capacity",()=>{const rooms=[room(1),room(2),{...room(3),estado:"fuera_servicio"}];assert.equal(reservationSelectionReady({rooms,selectedIds:["1","2"],guests:4}),true);for(const ids of [["1","9"],["1","3"],[],["1","2","3","4","5","6"]])assert.equal(reservationSelectionReady({rooms,selectedIds:ids,guests:1}),false);assert.equal(reservationSelectionReady({rooms,selectedIds:["1"],guests:3}),false)})
