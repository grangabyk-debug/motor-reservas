import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync,readdirSync} from "node:fs"
import {blockState,holdData,totals,routeTargets} from "../app/pms-next/features/groups/groupDesk.mjs"
import {capacityQuery,chainParts,holdFor,pickHold,reserveCategory,stayIssue,withGroupStock} from "../app/pms-next/features/planning/starterStay.mjs"
import {saveConsecutive,segmentDrafts,splitPrice,checkSegmentPrice} from "../app/pms-next/features/planning/consecutiveStayModel.mjs"
import {groupNights} from "../app/pms-next/features/planning/planningStayModel.mjs"

const today="2027-02-01",start="2027-02-10",cut="2027-02-12",end="2027-02-13"
const group={id:"g",status:"confirmed",arrival_date:start,departure_date:end}
const hold={arrival_date:start,departure_date:end,release_date:start,quantity:"2",room_type:"Doble"}
const selected=pickHold({start,end,roomIds:[9],rate:100,roomPlans:{9:{id:"test"}},deferRoom:true},{id:"b",category:"Doble"})
const rooms=[{id:1,tipo:"Doble"},{id:2,tipo:"Suite"}]
const segments=[{roomId:"1",category:"Doble",start,end:cut,nights:2,net:375},{roomId:"2",category:"Suite",start:cut,end,nights:1,net:200}]
const stay={start,end,guests:2,arrivalTime:"17:30",splitStay:{segments,expected:695.75}}

test("El cupo solo vale dentro de las fechas del grupo y antes de la llegada",()=>{
 assert.deepEqual(holdData(group,hold,today),{...hold,group_id:"g",quantity:2,status:"firm"})
 for(const patch of [{room_type:" "},{quantity:1.1},{quantity:0},{quantity:251},{release_date:cut},{release_date:"2027-01-31"},{arrival_date:today},{departure_date:start},{departure_date:"2027-02-14"}]){
  assert.throws(()=>holdData(group,{...hold,...patch},today))
 }
 for(const status of ["completed","cancelled"])assert.throws(()=>holdData({...group,status},hold,today))
})
test("Se libera después del día de vencimiento y se excluye la noche de salida",()=>{
 const block=holdData(group,hold,today)
 assert.equal(blockState(block,start),"Firme")
 assert.equal(blockState(block,cut),"Vencido")
 assert.equal(blockState({...block,status:"released"},cut),"Liberado")
 assert.deepEqual(Object.keys(groupNights([block],[start,cut,end],start)),[start,cut])
 assert.deepEqual(groupNights([block],[start,cut],cut),{})
})
test("El inventario de Planning descuenta firmes sin duplicar ocupación ni restar tentativos",()=>{
 const stock={free:4,sold:2,blocked:1}
 const firm=holdData(group,hold,today)
 const quota=groupNights([firm,{...firm,status:"tentative"}],[start],today)[start]
 assert.deepEqual(withGroupStock(stock,quota),{...stock,free:2,firm:2})
 assert.equal(withGroupStock(stock,{firm:5}).free,0)
 assert.equal(withGroupStock(stock,{tentative:3}),stock)
})
test("Cambiar de cupo reinicia la cotización y evita utilizar un cupo de otras fechas",()=>{
 assert.equal(selected.deferRoom,false)
 assert.deepEqual(selected.roomIds,[])
 assert.deepEqual(selected.roomPlans,{})
 assert.deepEqual(capacityQuery("p",selected),{pid:"p",a:start,b:end,pickup:"b"})
 assert.equal(holdFor({...selected,quoteId:"q"}),null)
 assert.equal(capacityQuery("p",{...selected,end:cut}).pickup,null)
 assert.equal(holdFor(pickHold(selected,null)),null)
})
test("La reserva por categoría exige una unidad compatible, sin extras ni planes especiales",()=>{
 assert.equal(stayIssue(selected,["1"],rooms),"")
 assert.ok(stayIssue(selected,[2],rooms))
 const defer={deferRoom:true}
 assert.equal(stayIssue(defer,[1],rooms),"")
 for(const patch of [{quoteId:"x"},{extraLines:[{}]},{roomPlans:{1:{application:"offer"}}},{roomAssignments:{1:{soldAs:"Suite"}}}])assert.ok(stayIssue({...defer,...patch},[1],rooms))
 assert.ok(stayIssue(defer,[1,2],rooms))
})
test("Reserva, consumo de cupo y asignación posterior usan una sola operación",async()=>{
 const calls=[],client={rpc:async(...args)=>{calls.push(args);return {data:{id:54}}}}
 const payload={property_id:"p"}
 await reserveCategory(client,{...selected,deferRoom:true},payload,[1],rooms)
 assert.deepEqual(calls,[["hl_starter_reserve",{booking:payload,defer_room:true,pickup:"b"}]])
 await assert.rejects(reserveCategory(client,selected,payload,[2],rooms))
 assert.equal(calls.length,1)
})
test("La cotización de ambos tramos redondea IVA antes del total como la reserva",()=>{
 assert.equal(splitPrice(575,{vat_rate:21}),695.75)
 assert.equal(splitPrice(575,{enabled:false}),575)
 assert.equal(splitPrice(100.023,{vat_rate:21}),121.02)
})
test("Los dos tramos conservan sus propias noches y tarifas y una única llegada",()=>{
 const [a,b]=segmentDrafts(stay)
 assert.deepEqual([a.rate,b.rate],[187.5,200])
 assert.deepEqual([a.arrivalTime,b.arrivalTime],["17:30",""])
 assert.equal(a.end,b.start)
 assert.equal(a.roomAssignments["1"].guests,b.roomAssignments["2"].guests)
})
test("Rechaza tramos discontinuos, superpuestos o de la misma habitación",()=>{
 for(const patch of [{roomId:"1"},{start:end},{start},{end:cut},{net:-1},{nights:2}]){
  assert.throws(()=>segmentDrafts({...stay,splitStay:{segments:[segments[0],{...segments[1],...patch}]}}))
 }
 for(const patch of [{deferRoom:true},{groupHold:selected.groupHold},{discountType:"amount"},{extraLines:[{}]},{quoteId:"abc"}])assert.throws(()=>segmentDrafts({...stay,...patch}))
})
test("Crea una sola reserva para ambos tramos y verifica el total final mostrado",async()=>{
 const calls=[],client={rpc:async(...args)=>{calls.push(args);return {data:{id:45,chain:"c"}}}}
 const prepare=async d=>({payload:{room:d.roomId}})
 assert.equal((await saveConsecutive(stay,prepare,client)).id,45)
 assert.deepEqual(calls,[["hl_starter_split",{first_stay:{room:"1"},second_stay:{room:"2"},expected:695.75}]])
 await assert.rejects(saveConsecutive({...stay,splitStay:{segments}},prepare,client))
 await assert.rejects(saveConsecutive(stay,d=>d.roomId==="2"?Promise.reject(Error("Sin cupo")):prepare(d),client))
 assert.equal(calls.length,1)
})
test("La ficha ordena los tramos y distingue una reserva de habitaciones simultáneas",()=>{
 const a={planning_chain:"c",fecha_entrada:start},b={planning_chain:"c",fecha_entrada:cut}
 assert.deepEqual(chainParts({habitaciones_detalle:[b,a]}),[a,b])
 assert.deepEqual(chainParts({habitaciones_detalle:[a,{}]}),[])
})
const rows=[{id:1,currency:"ARS",total:100,company:80,applied:20,lodging:80},{id:2,currency:"USD",total:15,company:10,applied:2},{id:3,currency:"ARS",total:500,lodging:425,match:[[22,"f",425]]},{id:4,currency:"USD",total:null,company:1000}]
test("La cuenta separa monedas, pagos aplicados, importes a trasladar y cuentas sin conciliar",()=>{
 assert.deepEqual(totals(rows),[{currency:"ARS",company:80,applied:20,balance:60,move:425},{currency:"USD",company:10,applied:2,balance:8,move:0}])
})
test("Solo se trasladan líneas de alojamiento de la selección revisada",()=>{
 assert.deepEqual(routeTargets(rows,new Set([3])),[{id:3,currency:"ARS",total:500,match:[[22,"f",425]]}])
 for(const ids of [[],[1],[2,3],[3,45]])assert.throws(()=>routeTargets(rows,new Set(ids)))
})
test("El servidor valida permisos, existencias, saldo y vigencia del traslado",()=>{
 const dir=new URL("../supabase/migrations/",import.meta.url)
 const path=readdirSync(dir).find(f=>f.endsWith("_hl_starter_category_split_groups.sql"))
 assert.ok(path)
 const sql=readFileSync(new URL(path,dir),"utf8")
 for(const rpc of ["hl_starter_capacity","hl_starter_reserve","hl_starter_split","hl_group_statement","hl_group_route_lodging"]){
  assert.ok(sql.includes("revoke all on function public."+rpc+"("))
  assert.ok(sql.includes("grant execute on function public."+rpc+"("))
 }
 assert.match(sql,/g\.quantity-case when g\.id=pickup then 1 else 0/)
 assert.match(sql,/release_date>=public.hl_operational_date\(pid\) for update/)
 assert.match(sql,/r.precio_total is distinct from expected/)
 assert.match(sql,/item->'match' is distinct from request->'match'/)
 assert.match(sql,/filter\(where l.source_type='lodging' and l.total>0\)/)
 assert.doesNotMatch(sql,/insert into public.pagos/i)
})
test("Una estadía a tarifa base no puede omitir un recargo por ocupación",async()=>{
 const [a]=segmentDrafts(stay)
 const client=options=>({rpc:async()=>({data:{"1":options}})})
 await checkSegmentPrice(client([]),"p",a,["1"])
 await assert.rejects(checkSegmentPrice(client([{application:"base",occupancy_fee:500}]),"p",a,["1"]),/adicional por ocupación/)
 await assert.rejects(checkSegmentPrice(client(null),"p",a,["1"]))
})
