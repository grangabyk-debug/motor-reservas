import{unavailableRoomIds,validStayDate}from"../planning/reservationAvailability.mjs"
import{forecastDate}from"./dashboardForecastModel.mjs"
const cancelled=r=>["cancelada","cancelado","cancelled"].includes(String(r.estado||"").toLowerCase())
const valid=r=>!cancelled(r)&&!r.no_show&&r.estado!=="fusionada"
export function deskDateOffset(today,date){return validStayDate(today)&&validStayDate(date)?Math.round((Date.parse(date+"T12:00:00Z")-Date.parse(today+"T12:00:00Z"))/86400000):null}
export function buildReceptionDay(rows,rooms,blocks,day,dateOf){
 const next=forecastDate(day,1),live=rows.filter(valid),active=rooms.filter(r=>r.activa!==false),activeIds=new Set(active.map(r=>String(r.id))),byRoom=new Map()
 const inhouse=live.filter(r=>r.fecha_entrada<=day&&r.fecha_salida>day&&r.estado!=="finalizada")
 for(const r of inhouse)for(const id of unavailableRoomIds([r],[],day,next)){if(!activeIds.has(id))continue;if(!byRoom.has(id))byRoom.set(id,[]);byRoom.get(id).push(r)}
 const conflicts=new Map();for(const list of byRoom.values())if(list.length>1)for(const r of list)conflicts.set(r.id,r)
 const blocked=unavailableRoomIds([],blocks,day,next),offline=new Set(active.filter(r=>["mantenimiento","fuera_servicio"].includes(r.estado)).map(r=>String(r.id)))
 const unavailable=new Set([...byRoom.keys(),...blocked,...offline].filter(id=>activeIds.has(id)))
 return{day,arrivals:live.filter(r=>r.fecha_entrada===day),departures:live.filter(r=>r.fecha_salida===day),inhouse,bookings:rows.filter(r=>r.estado!=="fusionada"&&r.created_at&&dateOf(r.created_at)===day),cancellations:rows.filter(r=>cancelled(r)&&r.cancelled_at&&dateOf(r.cancelled_at)===day),overbookings:[...conflicts.values()],inventory:{total:active.length,reserved:byRoom.size,offline:offline.size,blocked:active.filter(r=>blocked.has(String(r.id))).length,free:active.length-unavailable.size,pct:active.length?Math.round(byRoom.size/active.length*100):null}}
}
