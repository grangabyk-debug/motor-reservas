import{validStayDate,validStayRange}from"./reservationAvailability.mjs"
const normalize=value=>String(value??"").trim().toLocaleLowerCase("es")
const roomIds=item=>[item?.habitacion_id,...(item?.habitaciones_ids||[])].filter(Boolean).map(String)
export function assignmentPendingView(items,day="",arrivalsOnly=false){
 return (items||[]).filter(item=>validStayRange(item.arrival,item.departure)&&(!day||(validStayDate(day)&&(arrivalsOnly?item.arrival===day:item.arrival<=day&&day<item.departure)))).sort((a,b)=>String(a.roomType||"").localeCompare(String(b.roomType||""),"es")||String(a.arrival).localeCompare(String(b.arrival))||String(a.key).localeCompare(String(b.key)))
}
export function assignmentRoomCandidates(item,rooms,availabilityItems){
 if(!validStayRange(item?.arrival,item?.departure))return[]
 const assigned=new Set([...roomIds(item.reservation),...(item.reservation?._reservation_room_ids||[]).map(String)]),guests=Number(item.places??item.guests),category=String(item.roomTypeId||"");
 for(const u of item.reservation?.planning_pending_rooms||[])if(u.key!==item.unitKey)assigned.add(String(u.source))
 return (rooms||[]).filter(room=>{
  if(room.activa===false||["mantenimiento","fuera_servicio"].includes(normalize(room.estado))||assigned.has(String(room.id)))return false
  if(category&&room.room_type_id){if(String(room.room_type_id)!==category)return false}else if(!item.roomType||normalize(room.tipo)!==normalize(item.roomType))return false
  if(Number.isFinite(guests)&&guests>0&&Number(room.capacidad)<guests)return false
  return !(availabilityItems||[]).some(existing=>(existing.is_room_block||String(existing.id)!==String(item.reservationId))&&!existing.no_show&&!["cancelada","fusionada","finalizada"].includes(normalize(existing.estado))&&roomIds(existing).includes(String(room.id))&&existing.fecha_entrada<item.departure&&existing.fecha_salida>item.arrival)
 }).sort((a,b)=>String(a.nombre||"").localeCompare(String(b.nombre||""),"es",{numeric:true}))
}
