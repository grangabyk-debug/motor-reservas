import{validStayDate,validStayRange}from"./reservationAvailability.mjs"
const DAY=86400000
const stamp=d=>Date.parse(d+"T12:00:00Z")
const shift=(d,n)=>new Date(stamp(d)+n*DAY).toISOString().slice(0,10)
export function planningMoveDates(item,day){if(!validStayRange(item?.fecha_entrada,item?.fecha_salida)||!validStayDate(day))return null;const nights=Math.round((stamp(item.fecha_salida)-stamp(item.fecha_entrada))/DAY);return{start:day,end:shift(day,nights)}}
export function resizeCheckout(original,start,pixels,dayWidth,limit){
 if(!validStayRange(start,original)||!Number.isFinite(pixels)||!Number.isFinite(dayWidth)||dayWidth<=0)return original
 const delta=Math.round(pixels/dayWidth);if(delta===0)return original
 const candidate=shift(original,delta),minimum=shift(start,1)
 return candidate<minimum?minimum:limit&&original<=limit&&candidate>limit?limit:candidate
}
export const planningGroup=item=>new Set([...(item?._reservation_room_ids||[]),item?.habitacion_id,...(item?.habitaciones_ids||[])].filter(Boolean).map(String)).size>1
export function planningCanMove(item){const detail=item?._room_detail||{};return Boolean(item?.habitacion_id&&!item.planning_pending_rooms?.length&&!detail.planning_chain&&!item.no_show&&!["cancelada","fusionada","finalizada"].includes(item.estado)&&!item._room_checkout_date&&!detail.movement_locked&&detail.segment_role!=="previous_room")}
export function planningMoveRange(item,day,today){
 if(!planningCanMove(item))return null
 if(planningGroup(item)){
  const start=item.estado==="alojado"&&validStayDate(today)&&today>item.fecha_entrada?today:item.fecha_entrada
  return validStayRange(start,item.fecha_salida)&&(day===item.fecha_entrada||day===start)?{start,end:item.fecha_salida}:null
 }
 if(item.estado==="alojado"){
  const start=validStayDate(today)&&today>item.fecha_entrada?today:item.fecha_entrada
  return validStayRange(start,item.fecha_salida)&&(day===item.fecha_entrada||day===start)?{start,end:item.fecha_salida}:null
 }
 return planningMoveDates(item,day)
}
export function planningTargetIssue(item,room,day,items,overlapsRoom,today){
 const range=planningMoveRange(item,day,today);if(!range)return "Movimiento no disponible: conservá las fechas de una habitación grupal o alojada"
 if(!room?.id)return "Habitación no disponible"
 const sameRoom=String(room.id)===String(item.habitacion_id)
 if(planningGroup(item)&&!sameRoom&&(item._reservation_room_ids||item.habitaciones_ids||[]).map(String).includes(String(room.id)))return "La habitación ya pertenece a esta reserva"
 if(room?.activa===false||["mantenimiento","fuera_servicio"].includes(room?.estado))return "Habitación no disponible"
 const detail=item._room_detail||{},detailPax=Number(detail.huespedes),places=Number.isFinite(detailPax)&&detailPax>0?Math.max(1,detailPax-(Number(detail.shared_children)||0)):Number(item.cantidad_huespedes||1)
 if(places>Number(room?.capacidad||1))return "Capacidad insuficiente"
 const conflict=items.some(other=>!other.no_show&&!["cancelada","fusionada","finalizada"].includes(other.estado)&&(other.is_room_block||String(other.id)!==String(item.id)||String(other.habitacion_id)!==String(item.habitacion_id))&&overlapsRoom(other,room.id,range.start,range.end))
 return conflict?"Hay una reserva o bloqueo en el destino":null
}
