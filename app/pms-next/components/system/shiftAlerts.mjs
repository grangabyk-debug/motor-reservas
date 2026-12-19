export const shiftLabels={booked:"Nueva reserva",cancelled:"Reserva cancelada",ready:"Habitación lista"}
export const shiftHours=[4,8,12]
export const dayWindow=86400000
const cancelled=r=>["cancelada","cancelled","canceled","anulada","anulado"].includes(String(r.estado).toLowerCase())
const valid=r=>!r.no_show&&!r.merged_into_id&&!["fusionada","borrador","presupuesto","cotizacion","tentativa_expirada","no_show"].includes(r.estado)
const fresh=(t,now)=>Date.parse(t)<=now&&Date.parse(t)>now-dayWindow
export function reservationEvents(rows,ota,derived,reads,now=Date.now()){
 const matches=new Map(),covered=new Set(),items=[]
 for(const event of ota){
  const kind=String(event.event_type||"").toLowerCase()
  if(!["booking_new","booking_cancelled","booking_canceled"].includes(kind)||!event.reservation_id)continue
  const key=String(event.reservation_id)+":"+(kind==="booking_new"?"booked":"cancelled")
  const group=matches.get(key)||[]
  group.push(event);matches.set(key,group)
 }
 for(const r of rows){
  if(!r.id||!valid(r))continue
  const cancel=cancelled(r),category=cancel?"cancelled":"booked",events=matches.get(r.id+":"+category)||[]
  const event=events[0],createdAt=cancel?r.cancelled_at||event?.created_at:r.created_at
  if(!fresh(createdAt,now))continue
  for(const e of events)covered.add(String(e.id))
  const id=cancel?"reservation-cancelled-"+r.id+"-"+Date.parse(createdAt):"reservation-new-"+r.id
  const dates=[r.fecha_entrada,r.fecha_salida].filter(Boolean).join(" → ")
  items.push({id,category,kind:event?"ota":"reservations",target:"reservation",reservationId:r.id,
   reservationAlert:!cancel,priority:cancel?"high":"critical",icon:cancel?"out":"ota",title:shiftLabels[category],
   detail:[r.nombre_huesped||r.numero_reserva||"Reserva",event?.provider_name||r.canal_reserva||"Directa",dates].filter(Boolean).join(" · "),
   notificationId:events.length===1?event.id:null,createdAt,read:derived.has(id)||events.some(e=>reads.has(String(e.id)))})
 }
 return {items,covered}
}
export function arrivalUnits(r,day){
 const details=(r.habitaciones_detalle||[]).filter(d=>d?.habitacion_id)
 const ids=details.length?details.filter(d=>(d.fecha_entrada||r.fecha_entrada)<=day&&(d.fecha_salida||r.fecha_salida)>day).map(d=>d.habitacion_id):[r.habitacion_id,...(r.habitaciones_ids||[])]
 return [...new Set(ids.filter(id=>id&&(!r.room_checkout_dates?.[id]||r.room_checkout_dates[id]>day)).map(String))]
}
function occupies(other,id,day){
 if(other.room_checkout_dates?.[id]&&other.room_checkout_dates[id]<=day)return false
 const details=(other.habitaciones_detalle||[]).filter(d=>d?.habitacion_id)
 if(!details.length)return [other.habitacion_id,...(other.habitaciones_ids||[])].map(String).includes(id)
 return details.some(d=>String(d.habitacion_id)===id&&(d.fecha_entrada||other.fecha_entrada)<=day&&(!d.fecha_salida||d.fecha_salida>=day||d.fecha_salida===other.fecha_salida))
}
export function readyToReceive(r,day,rooms,reservations){
 if(!valid(r)||r.fecha_entrada!==day||r.estado!=="confirmada"||r.planning_pending_rooms?.length)return false
 const ids=arrivalUnits(r,day)
 return ids.length>0&&ids.every(id=>{
  const room=rooms.find(h=>String(h.id)===id)
  if(!room?.activa||!["limpia","inspeccionada","libre","disponible","ready"].includes(room.estado))return false
  return !reservations.some(other=>other.estado==="alojado"&&other.id!==r.id&&valid(other)&&
   occupies(other,id,day))
 })
}
export function arrivalNotice(r,day,rooms,reservations,reads){
 const ready=readyToReceive(r,day,rooms,reservations),ids=arrivalUnits(r,day)
 const names=ids.map(id=>rooms.find(h=>String(h.id)===id)?.nombre).filter(Boolean)
 const id=ready?"ready-"+r.id+"-"+day+"-"+ids.join("-"):"room-ready-"+r.id+"-"+day
 return {id,kind:"operation",category:ready?"ready":null,priority:ready?"info":"critical",icon:"room",title:ready?shiftLabels.ready:"Habitación no lista para llegada",
  detail:[r.nombre_huesped||r.numero_reserva||"Reserva",names.join(", ")||"Por asignar","Check-in hoy"].join(" · "),
  reservationId:r.id,target:ready?"reservation":"housekeeping",createdAt:r.created_at||day+"T00:00:00",read:reads.has(id)}
}
export const activeShift=(shift,now=Date.now())=>!!shift&&shift.start<=now&&shift.end>now&&shift.end-shift.start<=12*3600000
export function deviceNotice(item,shift,pid,now=Date.now()){
 if(!activeShift(shift,now)||item.read||!Object.hasOwn(shiftLabels,item.category)||!shift[item.category]||
  !/^[1-9]\d*$/.test(String(item.reservationId))||!pid||item.target!=="reservation")return null
 if(item.category!=="ready"&&!(Date.parse(item.createdAt)>=shift.start))return null
 return {title:shiftLabels[item.category],options:{body:"Abrí Habitación Llena para ver la ficha.",tag:"hl-turno-"+pid+"-"+item.id,
  data:{source:"hl-shift",property:String(pid),reservation:String(item.reservationId)},silent:true}}
}
