import test from "node:test"
import assert from "node:assert/strict"
import {availabilitySummary} from "../app/pms-next/features/rates/availabilitySummary.mjs"
import {calendarIndex} from "../app/pms-next/features/rates/rateMatrixModel.mjs"
import {party,recordChildren} from "../app/pms-next/features/planning/childOccupancy.mjs"
import {offerQuery,propose,applyPrices} from "../app/pms-next/features/planning/roomPlanModel.mjs"
import {stayTerms} from "../app/pms-next/features/reservations/bookingMailTemplates.mjs"
test("Una noche respeta salida, mínima, cupos por categoría y mantenimiento",()=>{
 const rooms=[1,2,3,4,5].map(id=>({id,tipo:id===5?"Suite":"Doble",estado:id===4?"mantenimiento":"libre"}))
 const day="2027-01-01",next="2027-01-02"
 const index=calendarIndex(rooms,[...rooms.map(r=>({habitacion_id:r.id,stay_date:day,price:100,min_stay:r.id===1?2:1})),{habitacion_id:2,stay_date:next,closed_to_departure:true}])
 const x=availabilitySummary(day,rooms,{groupBlocks:[{room_type:"Doble",quantity:2,arrival_date:day,departure_date:next}]},new Map(),index,day)
 assert.deepEqual([x.free,x.bookable,x.restricted],[4,1,2])
})
test("Edades cumplidas y menores con plaza",()=>{
 const d=party({},2,[36,48],36),lines=[{huespedes:d.guests,menores:d.minorCount}]
 assert.equal(recordChildren(d,lines),1)
 assert.equal(lines[0].huespedes,4)
 assert.equal(offerQuery("p",d,[{id:"1",guests:d.guests,minors:d.minorCount}]).rooms[0].minors,1)
})
test("La base conserva adicionales y la promoción se compara con el total equivalente",()=>{
 const rooms=[{id:"1"}],base={id:"occupancy",application:"base",base_total:100,compare_total:130,net_total:130,occupancy_fee:30,average:130,base_average:100}
 const plan={...base,id:"p",application:"automatic",net_total:110,average:110,name:"Estadía",snapshot:{board_basis:"half"}}
 const offers={1:[base,plan]}
 const chosen=propose(rooms,offers,{},"").chosen
 assert.equal(chosen[1],plan)
 assert.equal(propose(rooms,offers,{1:null},"").chosen[1],base)
 const lines=[{habitacion_id:1}]
 applyPrices(lines,chosen,{})
 assert.match(stayTerms({habitaciones_detalle:lines}),/Media pensión/)
 assert.equal(lines[0].tarifa_noche,110)
})
