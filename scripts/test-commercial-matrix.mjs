import test from "node:test"
import assert from "node:assert/strict"
import {intervalRows,nightPrice,ruleFor,packageCost} from "../app/pms-next/features/rates/commercialRules.mjs"
import {calendarIndex} from "../app/pms-next/features/rates/rateMatrixModel.mjs"
import {stayTerms} from "../app/pms-next/features/reservations/bookingMailTemplates.mjs"
const product={name:"Desayuno",charge_mode:"per_person_night",amount:5}
const p={price_mode:"percent",value:-20,package_items:[product]}
const r={category:"Doble",adults_included:1,children_included:0,adult_net:20,child_net:10}
test("Cobro de servicios incluidos proporcional o protegido sin duplicación",()=>{
 assert.equal(packageCost(p,2),10)
 assert.equal(nightPrice(110,p,null,2,0),88)
 assert.equal(nightPrice(110,{...p,protect_meals:true},null,2,0),90)
 assert.equal(nightPrice(110,{...p,protect_meals:true},r,1,1),100)
 assert.equal(nightPrice(110,{...p,extra_guest_net:6,included_guests:1},r,1,1),94)
 assert.match(stayTerms({habitaciones_detalle:[{rate_plan_name:"Pack",direct_rate_plan_snapshot:p}]}),/Incluye Desayuno/)
})
test("Una temporada sustituye la regla habitual sólo dentro del rango",()=>{
 const x={...r,valid_from:"2027-01-02",valid_to:"2027-01-03",child_net:25}
 const rules=[x,r]
 assert.deepEqual([1,2,3,4].map(i=>ruleFor(rules,"Doble","2027-01-0"+i).child_net),[10,25,25,10])
 assert.equal(ruleFor(rules,"Triple","2027-01-02"),undefined)
})
test("El diferencial mantiene restricciones del destino y exige referencia distinta",()=>{
 const rooms=[{id:1,tipo:"A"},{id:2,tipo:"B"}],day="2027-01-01"
 const index=calendarIndex(rooms,[{habitacion_id:1,stay_date:day,price:100},{habitacion_id:2,stay_date:day,price:120,min_stay:3}])
 const draft={mode:"derive",sourceId:"1",value:25,season:"Verano"}
 const options={rooms:[rooms[1]],days:[day],index,toNet:n=>n,toFinal:n=>n,percentage:(n,p)=>n*(1+p/100)}
 const [row]=intervalRows(draft,options,rooms,[])
 assert.deepEqual([row.price,row.min_stay,row.season_name],[125,3,"Verano"])
 assert.throws(()=>intervalRows(draft,{...options,rooms},rooms,[]))
})

