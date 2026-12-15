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
export function planningTargetIssue(item,room,day,items,overlapsRoom){
 const range=planningMoveDates(item,day);if(!range)return "Fechas inválidas"
 if(room?.activa===false||["mantenimiento","fuera_servicio"].includes(room?.estado))return "Habitación no disponible"
 if(Number(item?.cantidad_huespedes||1)>Number(room?.capacidad||1))return "Capacidad insuficiente"
 const conflict=items.some(other=>!other.no_show&&!["cancelada","fusionada","finalizada"].includes(other.estado)&&(other.is_room_block||String(other.id)!==String(item.id))&&overlapsRoom(other,room.id,range.start,range.end))
 return conflict?"Hay una reserva o bloqueo en el destino":null
}
