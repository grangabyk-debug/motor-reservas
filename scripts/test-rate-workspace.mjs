import test from "node:test"
import assert from "node:assert/strict"
import {calendarIndex,resolveNight,restrictionReason} from "../app/pms-next/features/rates/rateMatrixModel.mjs"
import {allocate} from "../app/pms-next/features/rates/allocation.mjs"
import {firstAllowed,parseCell,updateGrid,gridPayload,validateSnapshot,combinedRows,copyFromCategory,planDates} from "../app/pms-next/features/rates/matrixEdits.mjs"
const days=["2027-01-01","2027-01-02","2027-01-03"],[day,next,end]=days
const rooms=[{id:1,tipo:"Doble"},{id:2,tipo:"Doble"},{id:3,tipo:"Suite"}]
const rates=rooms.map(r=>({habitacion_id:r.id,stay_date:day,price:r.id===3?150:100,season_name:"Alta",notes:"original",min_stay:1,max_stay:8,closed_to_arrival:false,stop_sell:r.id===3}))
const index=calendarIndex(rooms,rates),final=n=>n*1.21,net=n=>n/1.21
const change=(draft,field,value,when=day,units=rooms.slice(0,2))=>updateGrid(draft,units,when,field,value,index,final,day)
const payload=d=>gridPayload(d,rooms,index,net,day)

test("La consulta histórica llega al inicio del mes anterior incluso al cambiar el año",()=>{
 assert.equal(firstAllowed(day),"2026-12-01")
 assert.equal(firstAllowed("2028-03-31"),"2028-02-01")
 assert.throws(()=>change({},"price",100,"2026-12-31"))
 assert.throws(()=>change({},"price",100,"2027-02-30"))
})
test("Los importes admiten decimales locales y rechazan montos ambiguos o inválidos",()=>{
 assert.equal(parseCell("price","151,05"),151.05)
 for(const v of ["","1.000","00","-2","111,2.3",Infinity,"1e3"])assert.throws(()=>parseCell("price",v))
 for(const v of ["",0,-5,366,1.2])assert.throws(()=>parseCell("min_stay",v))
 assert.equal(parseCell("max_stay",0),0)
})
test("Agrupa cambios de una noche sin pisar otros campos ni repetir el impuesto",()=>{
 let d=change({},"price","242,00")
 d=change(d,"min_stay",3)
 d=change(d,"closed_to_arrival",true)
 d=change(d,"stop_sell",true,next,[rooms[0]])
 const rows=payload(d)
 assert.equal(rows.length,3)
 assert.deepEqual(rows.map(r=>r.habitacion_id),[1,2,1])
 assert.equal(rows[0].season_name,"Alta")
 assert.equal(rows[0].price,200)
 assert.equal(rows[0].max_stay,8)
 assert.equal(rows[0].min_stay,3)
 assert.equal(rows[0].notes,"original")
 assert.equal(rows[0].closed_to_arrival,true)
 assert.equal(rows[2].stop_sell,true)
 assert.equal(rows[2].price,null)
 assert.equal(rates[0].price,100)
 assert.equal(restrictionReason(rooms[0],[day],calendarIndex(rooms,rows),next),"cta")
})
test("Restaurar el valor limpia el borrador y no crea un precio específico",()=>{
 assert.deepEqual(change(change({},"price","222"),"price","121"),{})
 assert.deepEqual(change(change({},"closed_to_arrival",true),"closed_to_arrival",false),{})
 assert.deepEqual(change({},"max_stay",0,next),{})
})
test("Valida mínimo y máximo juntos y permite quitar el límite",()=>{
 const d=change({},"min_stay",10)
 assert.throws(()=>payload(d),/mínima/)
 assert.equal(payload(change(d,"max_stay",12))[0].max_stay,12)
 assert.equal(payload(change(d,"max_stay",0))[0].max_stay,null)
})
test("Revisión rechaza tarifa cambiada, baja de habitación y modificación fiscal",()=>{
 const d=change({},"min_stay",2),snapshot={rooms,rates,settings:{}}
 const validate=patch=>validateSnapshot(d,rooms,index,{}, {...snapshot,...patch})
 assert.ok(validate({}))
 assert.throws(()=>validate({settings:{taxes:{enabled:false}}}))
 assert.throws(()=>validate({rooms:rooms.slice(1)}))
 assert.throws(()=>validate({rates:rates.map(x=>({...x,price:120}))}))
 assert.throws(()=>gridPayload(d,rooms.slice(1),index,net,day))
 assert.throws(()=>gridPayload(d,rooms,index,net,next))
})
test("La copia entre categorías recupera precio y restricciones conservando identidad del destino",()=>{
 const patch=copyFromCategory(rooms[0],day,day,index,rooms,"Suite")
 assert.equal(patch.habitacion_id,1)
 assert.equal(patch.price,150)
 assert.equal(patch.stop_sell,true)
 assert.equal(patch.notes,"original")
 const other=calendarIndex(rooms,rates.map(r=>r.habitacion_id===1?{...r,min_stay:2}:r))
 assert.throws(()=>copyFromCategory(rooms[2],next,day,other,rooms,"Doble"),/diferentes/)
 assert.throws(()=>copyFromCategory(rooms[0],day,next,index,rooms,"Suite"),/tarifa/)
})
test("El intervalo admite condiciones simultáneas y las omitidas se conservan",()=>{
 const combined=conditions=>combinedRows({mode:"weekly",conditions},rates)
 const [p]=combined({min_stay:"4",max_stay:"0",closed_to_departure:"true",stop_sell:""})
 assert.equal(p.max_stay,null)
 assert.equal(p.min_stay,4)
 assert.equal(p.closed_to_departure,true)
 assert.equal(p.stop_sell,false)
 assert.throws(()=>combined({min_stay:"4",max_stay:"2"}))
})
test("Plan con cierres de varias fechas preserva las demás y rechaza fuera de vigencia",()=>{
 const p={valid_from:day,valid_to:end,closed_dates:[day,end]}
 assert.deepEqual(planDates(p,[day,next],true,day),days)
 assert.deepEqual(planDates(p,[day],false,day),[end])
 assert.deepEqual(p.closed_dates,[day,end])
 assert.throws(()=>planDates(p,[day],true,next))
 assert.throws(()=>planDates(p,["2027-01-04"],false,day))
})
test("Asignación de venta por categoría acotada a las unidades seleccionadas",()=>{
 const changes=allocate(rooms.slice(0,2),days,index,1)
 assert.equal(changes.length,3)
 assert.ok(changes.every(x=>x.habitacion_id===2&&x.stop_sell))
 assert.equal(changes[0].price,100)
 assert.equal(changes[0].max_stay,8)
 assert.throws(()=>allocate(rooms,[day],index,2),/Suite/)
 assert.throws(()=>allocate(rooms,[day],index,""))
 const reset=allocate(rooms,[day],index,"all")
 assert.equal(reset.length,1)
 assert.equal(reset[0].habitacion_id,3)
 assert.equal(reset[0].stop_sell,false)
 assert.equal(resolveNight(rooms[2],day,index).row.stop_sell,true)
})
