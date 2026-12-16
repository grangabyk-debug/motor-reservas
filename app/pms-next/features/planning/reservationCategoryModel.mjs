export const selectableReservationRoom=r=>Boolean(r&&r.activa!==false&&r.available&&!["mantenimiento","fuera_servicio"].includes(r.estado))
export function categoryOffer(rooms,selected=[]){
 const used=new Set(selected.map(String)),available=rooms.filter(selectableReservationRoom),free=available.filter(r=>!used.has(String(r.id))),priced=free.filter(r=>!r.calendarRateMissing&&r.precio!==null&&r.precio!==undefined&&r.precio!==""&&Number.isFinite(Number(r.precio))&&Number(r.precio)>=0).sort((a,b)=>Number(a.precio)-Number(b.precio)||String(a.nombre||a.id).localeCompare(String(b.nombre||b.id),"es",{numeric:true}))
 return {available:available.length,free:free.length,priced,withoutRate:free.length-priced.length,max:Math.min(priced.length,Math.max(0,5-used.size)),minRate:priced.length?Number(priced[0].precio):null,capacity:free.reduce((sum,r)=>sum+Math.max(1,Number(r.capacidad)||1),0)}
}
export function categoryUnits(rooms,selected,count){const n=Number(count),offer=categoryOffer(rooms,selected);if(!Number.isInteger(n)||n<1||n>offer.max)return [];return offer.priced.slice(0,n).map(r=>String(r.id))}
export function selectionRate(ids,assignments,roomById){return [...new Set(ids.map(String))].reduce((sum,id)=>sum+(Number(assignments?.[id]?.rate??roomById.get(Number(id))?.precio)||0),0)}
