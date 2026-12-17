import {unavailableRoomIds,validStayRange} from "./reservationAvailability.mjs"
const next=(date,n=1)=>new Date(Date.parse(date+"T12:00:00Z")+86400000*n).toISOString().slice(0,10)
export const lastNight=end=>next(end,-1)
export const firstCut=start=>next(start)
export function groupNights(blocks,days,today){
 const counts={}
 for(const block of blocks||[]){
  if(!["firm","tentative"].includes(block.status)||block.release_date&&block.release_date<today||["cancelled","completed"].includes(block.hotel_groups?.status)||!(block.quantity>0))continue
  for(const day of days)if(block.arrival_date<=day&&day<block.departure_date){
   const fact=counts[day]??={firm:0,tentative:0,total:0}
   fact[block.status]+=Number(block.quantity)
   fact.total+=Number(block.quantity)
  }
 }
 return counts
}
export function manualPending(items){
 const pending=new Map()
 for(const reservation of items||[]){
  if(reservation.no_show||!["confirmada","pendiente","tentativa"].includes(reservation.estado))continue
  for(const unit of reservation.planning_pending_rooms||[]){
   if(!unit.key||!validStayRange(unit.start,unit.end))continue
   const key="manual-"+unit.key
   pending.set(key,{key,kind:"manual",unitKey:unit.key,reservationId:reservation.id,reservation,arrival:unit.start,departure:unit.end,roomType:unit.category,roomTypeId:unit.type_id,guests:unit.guests,places:unit.places,ota:reservation.canal_reserva||"Recepción",bookingCode:reservation.numero_reserva||reservation.id,reason:unit.reason,priorRoomId:unit.source})
  }
 }
 return [...pending.values()]
}
export function stayParts(start,end,rows){
 if(!validStayRange(start,end)||rows.length<2)return null
 const parts=rows.map(({room,start:a},i)=>({room:Number(room),start:a,end:rows[i+1]?.start??end}))
 if(parts[0].start!==start||new Set(parts.map(x=>x.room)).size!==parts.length||parts.some(x=>!(Number.isSafeInteger(x.room)&&x.room>0&&validStayRange(x.start,x.end))))return null
 return parts
}
export function eligibleStay(item,today){
 const detail=item?._room_detail||{}
 return Boolean(item?.habitacion_id&&["confirmada","pendiente","tentativa"].includes(item.estado)&&!item.no_show&&!item._room_checkout_date&&!detail.movement_locked&&!detail.checked_in_at&&item.tipo_estadia!=="day_use"&&item.fecha_entrada>=today&&validStayRange(item.fecha_entrada,item.fecha_salida))
}
export function freeSegmentRooms(rooms,reservations,blocks,item,start,end){
 if(!validStayRange(start,end))return []
 const detail=item._room_detail||{},places=Math.max(1,Number(detail.huespedes||item.cantidad_huespedes||1)-Number(detail.shared_children||0))
 const occupied=unavailableRoomIds(reservations,blocks,start,end)
 const used=new Set((item._reservation_room_ids||item.habitaciones_ids||[]).map(String))
 return rooms.filter(room=>{
  const id=String(room.id)
  return !used.has(id)&&room.activa!==false&&room.capacidad>=places&&!["mantenimiento","fuera_servicio"].includes(room.estado)&&
   !occupied.has(id)
 })
}
