import{unavailableRoomIds,validStayDate}from"../planning/reservationAvailability.mjs"
import{forecastDate}from"./dashboardForecastModel.mjs"
const cancelled=r=>["cancelada","cancelado","cancelled"].includes(String(r.estado||"").toLowerCase())
const valid=r=>!cancelled(r)&&!r.no_show&&r.estado!=="fusionada"
export function deskDateOffset(today,date){return validStayDate(today)&&validStayDate(date)?Math.round((Date.parse(date+"T12:00:00Z")-Date.parse(today+"T12:00:00Z"))/86400000):null}
export function receptionMovement(item,day,kind){
 const details=Array.isArray(item.habitaciones_detalle)?item.habitaciones_detalle:[],ids=[...new Set((item.habitaciones_ids?.length?item.habitaciones_ids:[item.habitacion_id]).filter(Boolean).map(String))],historical=d=>["previous_room","transient_room"].includes(String(d.segment_role||"").toLowerCase()),active=ids.filter(id=>!details.some(d=>String(d.habitacion_id)===id&&historical(d))),explicit=active.some(id=>details.some(d=>String(d.habitacion_id)===id&&!historical(d)&&d.checked_in_at));
 const movements=active.flatMap(id=>{const d=details.find(d=>String(d.habitacion_id)===id&&!historical(d)),start=validStayDate(d?.fecha_entrada)?d.fecha_entrada:item.fecha_entrada,end=validStayDate(d?.fecha_salida)?d.fecha_salida:item.fecha_salida,release=item.room_checkout_dates?.[id],depart=validStayDate(release)&&release<end?release:end;if(kind==="arrival"?(start!==day||depart<start):depart!==day)return [];const done=kind==="arrival"?Boolean(d?.checked_in_at||item.estado==="finalizada"||item.estado==="alojado"&&!explicit):Boolean(item.estado==="finalizada"||validStayDate(release)&&release<=day);return [{id,done}]});
 if(!ids.length)return (kind==="arrival"?item.fecha_entrada:item.fecha_salida)===day?{ids:[],total:1,pending:item.estado==="finalizada"||kind==="arrival"&&item.estado==="alojado"?0:1}:null;
 return movements.length?{ids:movements.map(m=>m.id),total:movements.length,pending:movements.filter(m=>!m.done).length}:null
}
const movementsOn=(rows,day,kind)=>rows.flatMap(item=>{const movement=receptionMovement(item,day,kind);return movement?[{...item,receptionMovement:movement}]:[]})
export function buildReceptionDay(rows,rooms,blocks,day,dateOf,actualDay=null){
 const next=forecastDate(day,1),live=rows.filter(valid),active=rooms.filter(r=>r.activa!==false),activeIds=new Set(active.map(r=>String(r.id))),byRoom=new Map()
 const overnight=live.filter(r=>r.fecha_entrada<=day&&r.fecha_salida>day&&r.estado!=="finalizada")
 const inhouse=live.filter(r=>overnight.includes(r)||(day===actualDay&&r.estado==="alojado"&&r.fecha_entrada<=day&&r.fecha_salida===day))
 for(const r of overnight)for(const id of unavailableRoomIds([r],[],day,next)){if(!activeIds.has(id))continue;if(!byRoom.has(id))byRoom.set(id,[]);byRoom.get(id).push(r)}
 const conflicts=new Map();for(const list of byRoom.values())if(list.length>1)for(const r of list)conflicts.set(r.id,r)
 const blocked=unavailableRoomIds([],blocks,day,next),offline=new Set(active.filter(r=>["mantenimiento","fuera_servicio"].includes(r.estado)).map(r=>String(r.id)))
 const unavailable=new Set([...byRoom.keys(),...blocked,...offline].filter(id=>activeIds.has(id)))
 return{day,arrivals:movementsOn(live,day,"arrival"),departures:movementsOn(live,day,"departure"),inhouse,bookings:rows.filter(r=>r.estado!=="fusionada"&&r.created_at&&dateOf(r.created_at)===day),cancellations:rows.filter(r=>cancelled(r)&&r.cancelled_at&&dateOf(r.cancelled_at)===day),overbookings:[...conflicts.values()],inventory:{total:active.length,reserved:byRoom.size,offline:offline.size,blocked:active.filter(r=>blocked.has(String(r.id))).length,free:active.length-unavailable.size,pct:active.length?Math.round(byRoom.size/active.length*100):null}}
}

export function receptionGroups(rows,group="none",sort="default"){
 const value=r=>group==="source"?r.canal_reserva||"Directa":group==="category"?[...new Set((r.rooms||[]).map(x=>x.tipo||"Sin categoría"))].sort().join(" / ")||"Sin habitación asignada":""
 const groups=new Map();for(const r of rows){const name=value(r);if(!groups.has(name))groups.set(name,[]);groups.get(name).push(r)}
 const cmp=(a,b)=>String(sort==="guest"?a.nombre_huesped||"":(a.roomNames||[]).join(",")).localeCompare(String(sort==="guest"?b.nombre_huesped||"":(b.roomNames||[]).join(",")),"es",{numeric:true,sensitivity:"base"})
 return [...groups].sort(([a],[b])=>a.localeCompare(b,"es")).map(([name,items])=>({name,rows:sort==="default"?items:items.slice().sort(cmp)}))
}
