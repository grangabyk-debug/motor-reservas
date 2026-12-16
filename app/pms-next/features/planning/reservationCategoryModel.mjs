export const selectableReservationRoom=r=>Boolean(r&&r.activa!==false&&r.available&&!["mantenimiento","fuera_servicio"].includes(r.estado))
export function categoryOffer(rooms,selected=[]){
 const used=new Set(selected.map(String)),available=rooms.filter(selectableReservationRoom),free=available.filter(r=>!used.has(String(r.id))),priced=free.filter(r=>!r.calendarRateMissing&&r.precio!==null&&r.precio!==undefined&&r.precio!==""&&Number.isFinite(Number(r.precio))&&Number(r.precio)>=0).sort((a,b)=>Number(a.precio)-Number(b.precio)||String(a.nombre||a.id).localeCompare(String(b.nombre||b.id),"es",{numeric:true}))
 return {available:available.length,free:free.length,priced,withoutRate:free.length-priced.length,max:Math.min(priced.length,Math.max(0,5-used.size)),minRate:priced.length?Number(priced[0].precio):null,capacity:free.reduce((sum,r)=>sum+Math.max(1,Number(r.capacidad)||1),0)}
}
export function categoryUnits(rooms,selected,count){const n=Number(count),offer=categoryOffer(rooms,selected);if(!Number.isInteger(n)||n<1||n>offer.max)return [];return offer.priced.slice(0,n).map(r=>String(r.id))}
export function selectionRate(ids,assignments,roomById){return [...new Set(ids.map(String))].reduce((sum,id)=>sum+(Number(assignments?.[id]?.rate??roomById.get(Number(id))?.precio)||0),0)}

export function suggestRoomsForGuests(rooms,selected,guests){
 const used=new Set((selected||[]).map(String)),requested=Number(guests);
 if(!Number.isSafeInteger(requested)||requested<1||used.size>=5)return [];
 const capacity=r=>Number.isSafeInteger(Number(r?.capacidad))&&Number(r.capacidad)>0?Number(r.capacidad):0;
 const chosen=(rooms||[]).filter(r=>used.has(String(r.id))&&selectableReservationRoom(r));
 if(chosen.length!==used.size)return [];
 const remaining=requested-chosen.reduce((sum,r)=>sum+capacity(r),0);
 if(remaining<=0)return [];
 const candidates=categoryOffer(rooms||[],[...used]).priced.filter(r=>capacity(r)>0&&!r.commercialRestriction).sort((a,b)=>capacity(b)-capacity(a)||Number(a.precio)-Number(b.precio)||String(a.nombre||a.id).localeCompare(String(b.nombre||b.id),"es",{numeric:true}));
 const ids=[];let supplied=0;
 for(const room of candidates){if(ids.length+used.size>=5)break;if(ids.includes(String(room.id)))continue;ids.push(String(room.id));supplied+=capacity(room);if(supplied>=remaining)return ids}
 return [];
}
