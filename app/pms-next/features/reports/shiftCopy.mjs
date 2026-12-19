import {localDay,normalize,roomIds} from "./reportCenterModel.mjs"
import {shiftDay} from "./reportPerformance.mjs"
import {HK_STATUS,HK_TYPE,labels} from "../housekeeping/housekeepingStatus.mjs"
import {readAll,prettyDay} from "../reception/deskModel.mjs"

export const copyRoles=["owner","manager","admin","reception","night_audit"]
const excluded=new Set(["fusionada","presupuesto","cotizacion","borrador","tentativa_expirada","no_show","no show","cancelada","cancelled","canceled","anulada","anulado"])
const done=new Set(["completed","completada","cerrada","done","cancelada","cancelled","canceled","verified","inspected","finalizada"])
const label=v=>String(v||"—").replaceAll("_"," ")
const taskTypes={...HK_TYPE,cleaning:"Limpieza",checkout:"Limpieza de salida",stayover:"Repaso",inspection:"Inspección",deep_clean:"Limpieza profunda",maintenance:"Mantenimiento"}
const taskStatus={...HK_STATUS,in_progress:"En curso",pending:"Pendiente",assigned:"Asignada",blocked:"Bloqueada",open:"Abierta"}
export function assignedOn(r,day,departure=false){
 const details=(r.habitaciones_detalle||[]).filter(d=>d?.habitacion_id)
 const night=departure&&r.fecha_entrada<day?shiftDay(day,-1):day
 const ids=details.length?details.filter(d=>(d.fecha_entrada||r.fecha_entrada)<=night&&
  (d.fecha_salida||r.fecha_salida)>night&&(!r.room_checkout_dates?.[d.habitacion_id]||r.room_checkout_dates[d.habitacion_id]>night)).map(d=>String(d.habitacion_id)):roomIds(r).filter(id=>!r.room_checkout_dates?.[id]||r.room_checkout_dates[id]>night)
 return [...new Set(ids)]
}
export function snapshot({day,hotel,zone,now,rooms,reservations,tasks,includeNames=false}){
 const stamp=new Intl.DateTimeFormat("es-AR",{timeZone:zone,dateStyle:"short",timeStyle:"short",hourCycle:"h23"}).format(now)
 const active=reservations.filter(r=>!excluded.has(normalize(r.estado))&&!r.no_show&&!r.merged_into_id&&r.fecha_entrada<=day&&r.fecha_salida>=day)
 const lookup=new Map(rooms.map(h=>[String(h.id),h.nombre]))
 const room=id=>lookup.get(String(id))||"Revisar unidad"
 const roomFor=(r,out)=>{
  const names=assignedOn(r,day,out).map(room)
  for(const slot of r.planning_pending_rooms||[])names.push((slot.category||"Habitación")+" por asignar")
  return names.join(", ")||"Por asignar"
 }
 const list=(key,rows,clock)=>{
  const out=key==="Salidas"
  const cols=[clock?"Hora":"Salida","Reserva",...(includeNames?["Titular"]:[]),"Hab.","Pax","Estado"]
  return {title:key,widths:includeNames?[58,88,133,104,36,96]:[70,116,164,45,120],cols,rows:rows.map(r=>[
   clock?r[clock]?.slice(0,5)||"—":prettyDay(r.fecha_salida),String(r.numero_reserva||r.id),...(includeNames?[r.nombre_huesped||"—"]:[]),roomFor(r,out),r.cantidad_huespedes??"—",label(r.estado)
  ]).sort((a,b)=>a[0].localeCompare(b[0],"es",{numeric:true}))}
 }
 const sections=[
  list("Llegadas",active.filter(r=>r.fecha_entrada===day),"hora_llegada_estimada"),
  list("Salidas",active.filter(r=>r.fecha_salida===day),"hora_salida_estimada"),
  list("Alojados al emitir",active.filter(r=>normalize(r.estado)==="alojado")),
  {title:"Habitaciones activas",cols:["Habitación","Categoría","Estado actual","Movimiento del día"],widths:[85,130,130,170],
   rows:rooms.map(h=>{
    const id=String(h.id),moves=new Set()
    for(const r of active){
     const inside=assignedOn(r,day).includes(id)&&r.fecha_salida>day
     const previous=assignedOn(r,day,true).includes(id)&&r.fecha_entrada<day
     if(inside&&previous)moves.add("Continúa")
     else if(inside)moves.add(day===r.fecha_entrada?"Llegada":"Cambio entrante")
     else if(previous)moves.add(day===r.fecha_salida?"Salida":"Cambio saliente")
    }
    return [h.nombre,h.tipo,labels[h.estado]||label(h.estado),[...moves].join(" + ")||"Sin movimiento"]
   })},
  {title:"Tareas de limpieza pendientes",cols:["Habitación","Tarea","Estado","Asignación"],widths:[90,180,125,120],
   rows:tasks.filter(t=>localDay(t.scheduled_for,zone)===day&&!done.has(normalize(t.status))).map(t=>[room(t.room_id),taskTypes[t.task_type]||label(t.task_type),taskStatus[t.status]||label(t.status),t.assigned_to?"Asignada":"Sin asignar"])}
 ]
 return {hotel,day,stamp,zone,sections,includeNames}
}
export async function loadCopy(client,{pid,role,zone,day,hotel,includeNames}){
 if(!pid||!copyRoles.includes(role)||!day||day!==localDay(new Date(),zone))throw Error("La copia de turno está disponible solo para hoy en el horario del hotel.")
 const stays="id,numero_reserva,habitacion_id,habitaciones_ids,habitaciones_detalle,room_checkout_dates,planning_pending_rooms,fecha_entrada,fecha_salida,estado,no_show,merged_into_id,cantidad_huespedes,hora_llegada_estimada,hora_salida_estimada"+(includeNames?",nombre_huesped":"")
 const [rooms,reservations,tasks]=await Promise.all([
  readAll(()=>client.from("habitaciones").select("id,nombre,tipo,estado").eq("property_id",pid).eq("activa",true).order("sort_order")),
  readAll(()=>client.from("reservas").select(stays).eq("property_id",pid).lte("fecha_entrada",day).gte("fecha_salida",day)),
  readAll(()=>client.from("hotel_housekeeping_tasks").select("id,room_id,task_type,status,assigned_to,scheduled_for").eq("property_id",pid).gte("scheduled_for",shiftDay(day,-1)+"T00:00:00Z").lt("scheduled_for",shiftDay(day,2)+"T00:00:00Z").order("scheduled_for"))
 ])
 const now=new Date()
 if(localDay(now,zone)!==day)throw Error("Cambió el día del hotel. Actualizá el informe.")
 return snapshot({hotel,day,now,zone,rooms,reservations,tasks,includeNames})
}
