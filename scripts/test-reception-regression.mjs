import test from "node:test"
import assert from "node:assert/strict"
import {suggestRoomsForGuests} from "../app/pms-next/features/planning/reservationCategoryModel.mjs"
import {party,recordChildren,validAges,totalPeople} from "../app/pms-next/features/planning/childOccupancy.mjs"
import {propose,prices,roomRequest} from "../app/pms-next/features/planning/roomPlanModel.mjs"
import {buildTemplate,defaultMessage,stayTerms,BUILT_INS} from "../app/pms-next/features/reservations/bookingMailTemplates.mjs"
import {groupRoomsForView} from "../app/pms-next/core/roomOrder.js"
const room=(id,tipo,capacidad,floor_sort=1,precio=100)=>({id,tipo,capacidad,nombre:String(id),floor_sort,precio,available:true})
const inventory=[room(8,"Cuádruple",4),room(6,"Triple",3),room(7,"Doble Superior",2,1,20),room(4,"Doble",2,2,10),room(3,"Doble",2),room(2,"Doble",2),{...room(1,"Doble",2),available:false}]
const advise=(n,rooms=inventory,ids=[])=>suggestRoomsForGuests(groupRoomsForView(rooms).flatMap(g=>g.rooms),ids,n)
test("misma capacidad, categoría, piso y orden del planning",()=>{
 assert.deepEqual(advise(2),["2"])
 assert.deepEqual(advise(3),["6"])
 assert.deepEqual(advise(4),["8"])
 assert.deepEqual(advise(2,inventory.filter(r=>r.capacidad>2)),[])
 assert.deepEqual(advise(2,inventory.map(r=>r.id===2?{...r,commercialRestriction:"stop_sell"}:r)),["3"])
})
test("completa una selección manual sin sumar plazas de más",()=>{
 assert.deepEqual(advise(4,inventory,["3"]),["2"])
 assert.deepEqual(advise(5),["2","6"])
 assert.deepEqual(advise(6,inventory,["8"]),["2"])
})
test("el límite por hotel se aplica al mes de ingreso",()=>{
 for(const [age,limit,id] of [[0,36,"2"],[36,36,"2"],[37,36,"6"],[36,35,"6"],[0,-1,"6"]]){
  const d=party({},2,[age],limit)
  assert.equal(totalPeople(d),3)
  assert.deepEqual(advise(d.guests),[id])
  const details=[{huespedes:d.guests,menores:d.minorCount}]
  recordChildren(d,details)
  assert.equal(details[0].huespedes,3);assert.equal(details[0].adultos,2);assert.equal(details[0].menores,1)
 }
 assert.equal(validAges(party({},2,[null],36)),false)
})
test("dos dobles con ocho noches y menor compartiendo cama",()=>{
 const d=party({start:"2026-12-22",end:"2026-12-30",roomAssignments:{2:{guests:2},3:{guests:2}}},4,[36],36)
 const ids=["2","3"],req=roomRequest(d,ids)
 const plan={name:"Estadía prolongada",application:"automatic",id:"p",base_total:360000,net_total:288000}
 const {chosen}=propose(req.rooms,{2:[plan],3:[plan]},{},"")
 assert.equal(req.ready,true)
 assert.deepEqual(prices({...d,roomPlans:chosen},ids,8),{before:720000,after:576000,delta:-144000})
 const details=req.rooms.map(r=>({huespedes:r.guests,menores:0,rate_plan_name:plan.name,tarifa_noche:36000,tarifa_base_noche:45000}))
 recordChildren(d,details)
 const context={hotel:"Hostería",guest:"Prueba",reservation:"123",arrival:d.start,departure:d.end,rooms:"Dos dobles",pax:5,total:"696960",stayTerms:stayTerms({habitaciones_detalle:details})}
 const message=buildTemplate(defaultMessage("confirmada"),context).text
 assert.equal(message.match(/20 % de descuento/g).length,2)
 assert.match(message,/comparten cama: 1/);assert.match(message,/696960/)
 assert.equal(defaultMessage("pendiente"),"preconfirmation")
 for(const [key] of BUILT_INS)assert.doesNotMatch(buildTemplate(key,context).text,/undefined/)
})
