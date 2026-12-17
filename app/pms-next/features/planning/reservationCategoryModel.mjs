export const selectableReservationRoom=r=>Boolean(r&&r.activa!==false&&r.available&&!["mantenimiento","fuera_servicio"].includes(r.estado))
export function categoryOffer(rooms,selected=[]){
 const used=new Set(selected.map(String)),available=rooms.filter(selectableReservationRoom),free=available.filter(r=>!used.has(String(r.id))),priced=free.filter(r=>!r.calendarRateMissing&&r.precio!==null&&r.precio!==undefined&&r.precio!==""&&Number.isFinite(Number(r.precio))&&Number(r.precio)>=0).sort((a,b)=>Number(a.precio)-Number(b.precio)||String(a.nombre||a.id).localeCompare(String(b.nombre||b.id),"es",{numeric:true}))
 return {available:available.length,free:free.length,priced,withoutRate:free.length-priced.length,max:Math.min(priced.length,Math.max(0,5-used.size)),minRate:priced.length?Number(priced[0].precio):null,capacity:free.reduce((sum,r)=>sum+Math.max(1,Number(r.capacidad)||1),0)}
}
export function categoryUnits(rooms,selected,count){const n=Number(count),offer=categoryOffer(rooms,selected);if(!Number.isInteger(n)||n<1||n>offer.max)return [];return offer.priced.slice(0,n).map(r=>String(r.id))}
export function selectionRate(ids,assignments,roomById){return [...new Set(ids.map(String))].reduce((sum,id)=>sum+(Number(assignments?.[id]?.rate??roomById.get(Number(id))?.precio)||0),0)}

// Keep the order provided by Planning for equivalent units. Never silently upgrade a party.
export function suggestRoomsForGuests(rooms=[],selected=[],guests){
 const used=new Set(selected.map(String)),requested=Number(guests)
 if(!Number.isSafeInteger(requested)||requested<1||used.size>=5)return []
 const capacity=r=>Number.isSafeInteger(+r.capacidad)&&+r.capacidad>0?+r.capacidad:0
 const chosen=rooms.filter(r=>used.has(String(r.id))&&selectableReservationRoom(r)&&!r.commercialRestriction)
 if(chosen.length!==used.size)return []
 const need=requested-chosen.reduce((n,r)=>n+capacity(r),0)
 if(need<=0)return []
 const priced=new Set(categoryOffer(rooms,selected).priced.map(r=>String(r.id)))
 const candidates=rooms.filter(r=>priced.has(String(r.id))&&!r.commercialRestriction&&capacity(r)>0)
 const exact=candidates.find(r=>capacity(r)===need)
 if(exact)return [String(exact.id)]
 // Find the fewest rooms adding up to exactly the requested places.
 const best=new Map([[0,[]]]),seen=new Set()
 for(const room of candidates){
  const id=String(room.id)
  if(seen.has(id))continue
  seen.add(id)
  for(const [sum,ids] of [...best]){
   const n=sum+capacity(room)
   if(sum>=need||ids.length+used.size>=5||best.has(n)&&best.get(n).length<=ids.length+1)continue
   best.set(n,[...ids,id])
  }
 }
 if(best.has(need))return best.get(need)
 // If a group must span rooms, offer the smallest sufficient combination.
 // Never offer a single larger unit to a party requesting two or three places.
 if(requested<=3||(!used.size&&candidates.some(r=>capacity(r)>need)))return []
 const larger=[...best.keys()].filter(n=>n>need).sort((a,b)=>a-b)[0]
 return larger?best.get(larger).sort((a,b)=>capacity(candidates.find(r=>String(r.id)===b))-capacity(candidates.find(r=>String(r.id)===a))):[]
}
