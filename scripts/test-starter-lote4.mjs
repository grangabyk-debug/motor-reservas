import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import vm from "node:vm"
import {menuPosition} from "../app/pms-next/components/system/menuPosition.mjs"
import {loadCopy,snapshot,assignedOn} from "../app/pms-next/features/reports/shiftCopy.mjs"
import {packPdf} from "../app/pms-next/features/reports/shiftPdf.mjs"
import {localDay} from "../app/pms-next/features/reports/reportCenterModel.mjs"
import {activeShift,arrivalNotice,deviceNotice,readyToReceive,reservationEvents} from "../app/pms-next/components/system/shiftAlerts.mjs"
import {PUBLIC_LAUNCH_VIEWS,publicMenuGroups,publicNotificationAllowed,menuDestination} from "../app/pms-next/core/publicLaunchMenu.mjs"

const day="2026-12-19",now=Date.parse(day+"T12:00:00Z"),zone="America/Argentina/Buenos_Aires"
const stay={id:14,fecha_entrada:day,fecha_salida:"2026-12-21",estado:"confirmada",habitacion_id:1,nombre_huesped:"Titular de prueba",numero_reserva:"HL-14",created_at:day+"T11:58:00Z",cantidad_huespedes:1}
const room={id:1,nombre:"101",tipo:"Doble",activa:true,estado:"limpia"}
const model={day,hotel:"Hotel",now,zone,rooms:[room],tasks:[],reservations:[stay]}
const alerts=(rows,ota=[],reads=[])=>reservationEvents(rows,ota,new Set(reads),new Set(),now)
test("El respaldo filtra cancelaciones, ausentes y fusiones, y protege nombres, notas y dinero",()=>{
 const rows=[{...stay,notas:"nota privada",precio_total:9999},...["cancelada","anulada","fusionada","presupuesto"].map(estado=>({...stay,estado})),{...stay,no_show:true},{...stay,merged_into_id:5}]
 const copy=snapshot({...model,reservations:rows})
 assert.deepEqual(copy.sections.map(s=>s.rows.length),[1,0,0,1,0])
 assert.doesNotMatch(JSON.stringify(copy),/Titular de prueba|nota privada|9999/)
 assert.match(JSON.stringify(snapshot({...model,includeNames:true})),/Titular de prueba/)
})
test("Los cambios de habitación reflejan el tramo real, sin perder las salidas parciales",()=>{
 const split={...stay,fecha_entrada:"2026-12-17",estado:"alojado",habitaciones_detalle:[{habitacion_id:1,fecha_salida:day},{habitacion_id:2,fecha_entrada:day}]}
 assert.deepEqual(assignedOn(split,day),["2"])
 assert.deepEqual(assignedOn(split,day,true),["1"])
 const s=snapshot({...model,rooms:[room,{...room,id:2,nombre:"102"}],reservations:[split]}).sections
 assert.deepEqual(s[3].rows.map(r=>r.at(-1)),["Cambio saliente","Cambio entrante"])
 assert.equal(s[2].rows[0][2],"102")
 assert.deepEqual(assignedOn({...stay,habitaciones_ids:[1,2],room_checkout_dates:{1:day}},day),["2"])
})
test("Las tareas usan el día del hotel aunque el reloj UTC cambie antes",()=>{
 const task={scheduled_for:"2026-12-20T01:00:00Z",status:"scheduled",room_id:1,task_type:"clean"}
 const copy=snapshot({...model,tasks:[task,{...task,status:"done"},{...task,scheduled_for:"2026-12-19T01:00:00Z"}]})
 assert.deepEqual(copy.sections[4].rows,[["101","Limpieza","Programada","Sin asignar"]])
})
test("El respaldo vuelve a consultar cada tabla por propiedad y se cancela ante un error parcial",async()=>{
 const options={pid:"a",day:localDay(new Date(),zone),role:"reception",zone}
 await assert.rejects(loadCopy(null,{...options,role:"housekeeping"}),/copia/)
 const fields=[],filters=[]
 const client={from(table){return {select(s){fields.push(s);return this},eq(k,v){filters.push([k,v]);return this},order(){return this},lte(){return this},gte(){return this},lt(){return this},range(){return {data:[],error:table==="hotel_housekeeping_tasks"?Error("incompleto"):null}}}}}
 await assert.rejects(loadCopy(client,options),/incompleto/)
 assert.equal(filters.filter(([k,v])=>k==="property_id"&&v==="a").length,3)
 assert.doesNotMatch(fields.join(),/nombre_huesped|dni|telefono|notas|precio|email/)
})
test("El PDF agrupa las páginas A4 y conserva referencias binarias exactas",async()=>{
 const doc=packPdf([new Uint8Array([1,0,255,2]),new Uint8Array([0,0,1])])
 const bytes=Buffer.from(await doc.arrayBuffer()).toString("latin1")
 assert.match(bytes,/\/Count 2 /)
 assert.equal(bytes.match(/\/MediaBox \[0 0 595 842\]/g).length,2)
 const xref=Number(bytes.match(/startxref\n(\d+)/)[1])
 const refs=bytes.slice(xref).split("\n")
 assert.equal(refs[0],"xref")
 for(let i=1;i<=8;i++)assert.ok(bytes.slice(Number(refs[i+2].slice(0,10))).startsWith(i+" 0 obj"))
})
test("Nuevo aviso con ficha solo para quien tiene acceso, incluso al recibir dos eventos del canal",()=>{
 const ota=[1,2].map(id=>({id,event_type:"booking_new",reservation_id:14}))
 const data=alerts([stay],ota)
 assert.equal(data.covered.size,2)
 assert.equal(data.items.length,1)
 const item=data.items[0]
 assert.ok(publicNotificationAllowed(item,["reservations"]))
 assert.equal(publicNotificationAllowed(item,["guests"]),false)
 assert.ok(alerts([stay],ota,[item.id]).items[0].read)
})
test("Una cancelación reciente sustituye la reserva nueva incluso si se reservó hace meses",()=>{
 const row={...stay,estado:"cancelada",created_at:"2026-06-01T02:00:00Z",cancelled_at:stay.created_at}
 assert.deepEqual(alerts([row]).items.map(i=>i.category),["cancelled"])
 assert.equal(alerts([{...row,cancelled_at:row.created_at},{...stay,no_show:true},{...stay,merged_into_id:1}]).items.length,0)
})
test("Habitación lista exige todas las unidades limpias, asignadas y sin otra estadía en curso",()=>{
 const r={...stay,habitaciones_ids:[1,2]}
 const rooms=[room,{...room,id:2}]
 assert.ok(readyToReceive(r,day,rooms,[r]))
 assert.equal(readyToReceive(r,day,[room,{...room,id:2,estado:"sucia"}],[]),false)
 assert.equal(readyToReceive({...r,planning_pending_rooms:[{}]},day,rooms,[]),false)
 assert.equal(readyToReceive(r,day,rooms,[{...r,id:6,estado:"alojado",fecha_entrada:"2026-12-18",fecha_salida:day}]),false)
 assert.equal(arrivalNotice(r,day,rooms,[r],new Set()).target,"reservation")
})
test("Los avisos son opcionales, tienen vencimiento y omiten datos del titular",()=>{
 const shift={start:now-600000,end:now+10000,booked:true},item=alerts([stay]).items[0]
 assert.ok(activeShift(shift,now))
 assert.equal(activeShift(shift,shift.end),false)
 const payload=deviceNotice(item,shift,"p",now)
 assert.equal(payload.options.data.reservation,"14")
 assert.doesNotMatch(JSON.stringify(payload),/Titular de prueba|HL-14/)
 for(const settings of [null,{...shift,start:now-1},{...shift,booked:false},{...shift,end:now}])assert.equal(deviceNotice(item,settings,"p",now),null)
 assert.equal(deviceNotice({...item,read:true},shift,"p",now),null)
})
test("Al tocar el aviso se abre únicamente la reserva en la propiedad y el origen que corresponden",()=>{
 let listener
 const urls=[],property="10000000-0000-4000-8000-000000000001"
 const self={location:{origin:"https://hotel.invalid"},addEventListener(k,fn){if(k==="notificationclick")listener=fn},clients:{openWindow:url=>urls.push(url)}}
 vm.runInNewContext(readFileSync("public/pms-shift-worker.js","utf8"),{self,URL})
 for(const reservation of ["14","0","-1","2&view=finance","https://elsewhere.invalid/"])listener({notification:{data:{property,reservation,source:"hl-shift"},close(){}},waitUntil(){}})
 assert.deepEqual(urls,["https://hotel.invalid/pms-next?property="+property+"&view=reservations&reservation=14"])
})
test("El menú conserva los destinos del Starter y respeta los roles de acceso limitado",()=>{
 for(const allowed of [PUBLIC_LAUNCH_VIEWS,["receptionreports","help","inventory"],["dashboard","settings"],[...PUBLIC_LAUNCH_VIEWS,"channelmanager","directbooking"]]){
  for(const g of publicMenuGroups(allowed))for(const item of g.items)assert.ok(allowed.includes(menuDestination(item.id,allowed)))
 }
 assert.equal(menuDestination("reports",["receptionreports"]),"receptionreports")
})

test("El menú de acciones se abre hacia arriba si el botón está en la última fila",()=>{
 assert.deepEqual(menuPosition({right:985,top:592,bottom:628},215,224,1024,645),{left:770,top:362})
 assert.deepEqual(menuPosition({right:985,top:90,bottom:126},215,224,1024,645),{left:770,top:132})
})
test("El menú conserva los márgenes incluso en un teléfono en horizontal",()=>{
 for(const [w,h] of [[320,640],[390,844],[640,320],[480,230],[1024,645],[1314,645]]){
  const height=Math.min(250,h-16)
  for(const right of [38,w/2,w])for(const top of [0,h/2,h-36]){
   const point=menuPosition({right,top,bottom:top+36},215,height,w,h)
   assert.ok(point.left>=8&&point.left+215<=w-8)
   assert.ok(point.top>=8&&point.top+height<=h-8)
  }
 }
})
