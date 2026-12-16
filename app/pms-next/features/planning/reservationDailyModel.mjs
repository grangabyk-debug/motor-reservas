import {unavailableRoomIds,validStayRange} from "./reservationAvailability.mjs"
import {resolveNight,dateWindow} from "../rates/rateMatrixModel.mjs"
const nextDay=day=>dateWindow(day,2)[1]
export function dailyWindow(start,end,offset=0,limit=14){
 if(!validStayRange(start,end))return []
 const count=Math.round((Date.parse(end+"T12:00:00Z")-Date.parse(start+"T12:00:00Z"))/86400000)
 const skip=Math.max(0,Math.min(count-1,Math.floor(Number(offset)||0))),length=Math.min(14,Math.max(1,Math.floor(Number(limit)||14)),count-skip)
 const anchor=new Date(Date.parse(start+"T12:00:00Z")+skip*86400000).toISOString().slice(0,10)
 return dateWindow(anchor,length)
}
// Physical inventory and nightly base prices only; not a complete stay quote.
export function dailyCategoryMatrix({rooms=[],reservations=[],blocks=[],index,days=[],selectedIds=[]}){
 const selected=new Set(selectedIds.map(String)),groups=new Map()
 for(const room of rooms){if(room.activa===false||room.estado==="fuera_servicio"||room.estado==="mantenimiento")continue;const name=String(room.tipo||"Sin categoría"),key=room.room_type_id?String(room.room_type_id):name;const group=groups.get(key)||{key,name,rooms:[]};group.rooms.push(room);groups.set(key,group)}
 const occupied=days.map(day=>unavailableRoomIds(reservations,blocks,day,nextDay(day)))
 return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,"es")).map(group=>({key:group.key,name:group.name,cells:days.map((day,i)=>{
  const physical=group.rooms.filter(r=>!occupied[i].has(String(r.id))),free=physical.filter(r=>!selected.has(String(r.id))),open=free.map(room=>resolveNight(room,day,index)).filter(n=>!n.row?.stop_sell),prices=open.filter(n=>n.price!==null).map(n=>n.price)
  return {physical:physical.length,free:free.length,open:open.length,unpriced:open.length-prices.length,closed:free.length-open.length,minRate:prices.length?Math.min(...prices):null}
 })}))
}
