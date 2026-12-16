import{validStayRange,unavailableRoomIds,roomCapacity}from"./reservationAvailability.mjs"
import{dateWindow,resolveNight,restrictionReason}from"../rates/rateMatrixModel.mjs"
// Advisory only. The legacy ledger does not yet support segmented reservation writes.
export function splitStayCandidates({rooms=[],reservations=[],blocks=[],index,start,end,guests=1,limit=3}){
 if(!index||!validStayRange(start,end))return {kind:"invalid",options:[]}
 const nights=Math.round((Date.parse(end+"T12:00:00Z")-Date.parse(start+"T12:00:00Z"))/86400000)
 if(nights<2)return {kind:"short",options:[]}
 if(nights>30||rooms.length>250)return {kind:"limit",options:[]}
 const days=dateWindow(start,nights),ends=[...days.slice(1),end],pax=Math.max(1,Number(guests)||1)
 const occupied=days.map((day,i)=>unavailableRoomIds(reservations,blocks,day,ends[i]))
 const eligible=rooms.filter(r=>r.activa!==false&&!["mantenimiento","fuera_servicio"].includes(r.estado)&&roomCapacity(r)>=pax)
 const prepared=eligible.map(room=>{
  const prices=days.map(day=>resolveNight(room,day,index).price)
  const sum=[0],bad=[0]
  for(let i=0;i<nights;i++){sum.push(sum[i]+(prices[i]??0));bad.push(bad[i]+(prices[i]===null||occupied[i].has(String(room.id))?1:0))}
  const segment=(a,b)=>bad[b]===bad[a]&&!restrictionReason(room,days.slice(a,b),index,b===nights?end:days[b])?{roomId:String(room.id),name:room.nombre,category:room.tipo||"Habitación",start:days[a],end:b===nights?end:days[b],nights:b-a,net:sum[b]-sum[a]}:null
  return {segment}
 })
 if(prepared.some(x=>x.segment(0,nights)))return {kind:"continuous",options:[]}
 const order=(a,b)=>a.net-b.net||a.roomId.localeCompare(b.roomId)
 const options=[]
 for(let cut=1;cut<nights;cut++){
  const left=prepared.map(x=>x.segment(0,cut)).filter(Boolean).sort(order).slice(0,2)
  const right=prepared.map(x=>x.segment(cut,nights)).filter(Boolean).sort(order).slice(0,2)
  for(const a of left)for(const b of right)if(a.roomId!==b.roomId)options.push({segments:[a,b],net:a.net+b.net})
 }
 options.sort((a,b)=>a.net-b.net||a.segments[0].end.localeCompare(b.segments[0].end)||a.segments[0].roomId.localeCompare(b.segments[0].roomId)||a.segments[1].roomId.localeCompare(b.segments[1].roomId))
 return {kind:options.length?"found":"none",options:options.slice(0,Math.max(1,Math.min(5,Number(limit)||3)))}
}
