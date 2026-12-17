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
 assert.equal(normalizePlanningPreferences({rangeDays:6}).rangeDays,14)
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
test("short periods fit, extended view preserves 52 loaded days and zoom remains proportional",()=>{
 assert.equal(normalizePlanningPreferences({rangeDays:52,zoom:56}).rangeDays,52)
 assert.equal(planningPeriodDayWidth(1240,190,52,38),50)
 assert.equal(planningPeriodDayWidth(1240,190,52,76),100)
 assert.equal(planningPeriodDayWidth(1170,190,14,38),70)
 assert.equal(planningPeriodDayWidth(1170,190,14,76),140)
 assert.equal(planningPeriodDayWidth(400,190,14,38),48)
})

import{planningDayMoves,planningMoveSummary,dateRangeHeading,planningOccupancyText}from"../app/pms-next/features/planning/planningCalendarPresentation.mjs"
test("calendar header and clickable day detail reflect physical rooms across months",()=>{
 const day="2026-12-17",items=[{...stay,id:1,habitacion_id:1,fecha_salida:day},{...stay,id:2,habitacion_id:1,fecha_entrada:day}],rooms=[{id:1,nombre:"101"}]
 const moves=planningDayMoves(items,rooms,day)
 assert.equal(moves.arrivals[0].item.id,2)
 assert.equal(moves.departures[0].item.id,1)
 assert.equal(moves.departures[0].room.nombre,"101")
 assert.equal(planningOccupancyText({sold:6,total:13}),"46,15%")
 assert.equal(planningOccupancyText({sold:0,total:0}),"—")
 assert.match(dateRangeHeading(day,"2027-01-10"),/dic.*2026.*ene.*2027/i)
 assert.match(dateRangeHeading(day,day),/diciembre 2026/i)
 assert.equal(normalizePlanningPreferences(null).rangeDays,14)
})
test("moving across categories reviews the destination before the financial decision and uses the booked VAT",()=>{
 const change={kind:"room",netRates:true,vatRate:21,sourceRoom:{tipo:"Doble"},targetRoom:{tipo:"Suite"}}
 assert.deepEqual(planningMoveSummary(change,{before:100,net:125}),{before:121,after:151.25,delta:30.25,reviewCategory:true})
 assert.equal(planningMoveSummary({...change,targetRoom:{tipo:" doble "}},{}).reviewCategory,false)
 assert.equal(planningMoveSummary(change,{before:0,net:null}).delta,null)
 assert.equal(planningMoveSummary({...change,kind:"date",netRates:false},{before:10,net:0}).delta,-10)
 assert.equal(planningMoveSummary({...change,kind:"duration"},{}).reviewCategory,false)
})

import{planningDisplayPreferences,planningWindowLead}from"../app/pms-next/features/planning/planningPreferencesModel.mjs"
test("a fortnight fits even when the extended calendar uses 147 percent zoom",()=>{
 const prefs=normalizePlanningPreferences({zoom:56,rangeDays:14})
 const width=planningPeriodDayWidth(1186,178,14,planningDisplayPreferences(prefs).zoom)
 assert.equal(width*14,1186-178)
 assert.equal(planningWindowLead(14),2)
 assert.equal(planningWindowLead(7),1)
 assert.equal(planningWindowLead(4),0)
 assert.equal(planningDisplayPreferences({...prefs,rangeDays:52}).zoom,56)
 assert.equal(planningDisplayPreferences(normalizePlanningPreferences({...prefs,periodZoom:50})).zoom,50)
})

import{planningBarSignals}from"../app/pms-next/features/planning/planningCalendarPresentation.mjs"
test("bar signals separate room transfers, multiple units and actual reservation notes",()=>{
 const old={habitacion_id:1,segment_role:"previous_room",moved_to_room_id:2}
 const now={habitacion_id:2,segment_role:"active_room",moved_from_room_id:1}
 const item={habitacion_id:2,habitaciones_ids:[2],_reservation_room_ids:[1,2],habitaciones_detalle:[old,now],notas:"  "}
 assert.deepEqual(planningBarSignals(item,now),{split:true,units:1,hasNote:false})
 assert.equal(planningBarSignals(item,old).split,true)
 assert.deepEqual(planningBarSignals({...item,_reservation_room_ids:[1,2,3],notas:"Ver recepción"},now),{split:true,units:2,hasNote:true})
 assert.deepEqual(planningBarSignals({habitacion_id:1,habitaciones_ids:[1,2]},{}),{split:false,units:2,hasNote:false})
 assert.equal(normalizePlanningPreferences({showSources:false}).showSources,false)
 assert.equal(normalizePlanningPreferences({}).showSources,true)
})

import {groupNights,manualPending,firstCut,lastNight,eligibleStay,stayParts,freeSegmentRooms} from "../app/pms-next/features/planning/planningStayModel.mjs"
import {roomArrivalState as splitArrival} from "../app/pms-next/features/reservations/reservationRoomArrivalModel.mjs"
import {planningDayInventory as roomStock} from "../app/pms-next/features/planning/planningInventoryModel.mjs"
import {assignmentRoomCandidates as pendingCandidates} from "../app/pms-next/features/planning/planningUnassignedModel.mjs"
const jan="2027-01-01",feb="2027-02-01",dec="2026-12-31",jan2=firstCut(jan),jan3=firstCut(jan2)
const unit={key:"test",start:dec,end:jan2,category:"Doble",places:2,guests:3,source:1}
const pendingStay={id:2,estado:"confirmada",planning_pending_rooms:[unit]}
test("group blocks use exclusive checkout, release and active groups only",()=>{
 const block={arrival_date:dec,departure_date:jan2,quantity:2,status:"firm"}
 const result=groupNights([block,{...block,status:"released"},{...block,hotel_groups:{status:"cancelled"}},{...block,release_date:dec},{...block,status:"tentative",quantity:1,arrival_date:jan,release_date:jan}],[dec,jan,jan2],jan)
 assert.deepEqual(result,{[dec]:{total:2,firm:2,tentative:0},[jan]:{total:3,firm:2,tentative:1}})
})
test("manual units projected on multiple room rows are counted once, including on checkout boundaries",()=>{
 const rooms=[{id:1,tipo:"Doble"},{id:2,tipo:"Doble"}],pending=[pendingStay,pendingStay]
 assert.equal(manualPending(pending).length,1)
 assert.equal(manualPending([{...pendingStay,no_show:true},{...pendingStay,estado:"cancelada"}]).length,0)
 assert.deepEqual(roomStock(rooms,pending,jan,()=>false),{total:2,sold:1,free:1,blocked:0,occupancy:50})
 assert.equal(roomStock(rooms,pending,jan2,()=>false).sold,0)
 assert.equal(roomStock([{id:3,tipo:"Triple"}],pending,jan,()=>false).free,1)
})
test("manual reassignment respects real places, free category and other linked rooms",()=>{
 const candidate={id:1,tipo:"Doble",capacidad:2}
 const rows=[candidate,{...candidate,id:2,tipo:"Triple"},{...candidate,id:3,capacidad:1},{...candidate,id:4},{...candidate,id:5}]
 const [u]=manualPending([{...pendingStay,_reservation_room_ids:[4],planning_pending_rooms:[unit,{...unit,key:"other",source:5}]}])
 assert.deepEqual(pendingCandidates(u,rows,[]),[candidate])
 assert.deepEqual(pendingCandidates(u,rows,[{habitacion_id:1,fecha_entrada:jan,fecha_salida:feb,id:3}]),[])
})
test("future split assigns every night once and accepts three segments over New Year",()=>{
 const rows=[{room:1,start:dec},{room:2,start:jan},{room:3,start:jan2}]
 assert.equal(lastNight(jan),dec)
 assert.deepEqual(stayParts(dec,jan3,rows).map(x=>x.end),[jan,jan2,jan3])
 for(const patch of [{room:1},{room:""},{start:jan2},{start:""},{start:dec}])assert.equal(stayParts(dec,jan3,[rows[0],{...rows[1],...patch},rows[2]]),null)
 assert.equal(stayParts(dec,jan3,[rows[0]]),null)
})
test("future stays reject fixed or historical rooms, day use, past dates and checked-in guests",()=>{
 const item={...stay,estado:"confirmada",fecha_entrada:dec,fecha_salida:jan3}
 assert.ok(eligibleStay(item,dec))
 assert.ok(!eligibleStay(item,jan))
 for(const patch of [{estado:"alojado"},{estado:"cancelada"},{no_show:true},{tipo_estadia:"day_use"},{_room_detail:{movement_locked:true}},{_room_checkout_date:jan}])assert.ok(!eligibleStay({...item,...patch},dec))
})
test("split availability checks actual room dates across the entire stay",()=>{
 const rooms=[1,2,3,4,5].map(id=>({id,capacidad:2}))
 const taken=[{habitaciones_ids:[2,3],fecha_entrada:dec,fecha_salida:feb,habitaciones_detalle:[{habitacion_id:2,fecha_salida:jan}]}]
 assert.deepEqual(freeSegmentRooms(rooms,taken,[{habitacion_id:4,fecha_desde:jan2,fecha_hasta:feb}],{...stay,habitaciones_ids:[1]},jan,jan3).map(x=>x.id),[2,5])
})
test("the first check-in only admits the due segment and pending units prevent check-in",()=>{
 const item={habitaciones_ids:[1,2],fecha_entrada:dec,fecha_salida:jan3,habitaciones_detalle:[{habitacion_id:1,fecha_salida:jan},{habitacion_id:2,planning_chain:"chain",segment_role:"scheduled_room",fecha_entrada:jan}]}
 assert.deepEqual(splitArrival(item,dec).active,["1"])
 assert.deepEqual(splitArrival({...item,planning_pending_rooms:[unit]},dec).eligible,[])
 assert.equal(planningCanMove({...stay,_room_detail:item.habitaciones_detalle[1]}),false)
})

