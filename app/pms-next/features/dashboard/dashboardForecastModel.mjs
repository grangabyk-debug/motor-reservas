import{unavailableRoomIds}from"../planning/reservationAvailability.mjs"
export function forecastDate(day,offset){const date=new Date(day+"T12:00:00Z");date.setUTCDate(date.getUTCDate()+offset);return date.toISOString().slice(0,10)}
// Assigned physical room-nights only; not sellable inventory or a revenue forecast.
export function dashboardForecast(rooms,reservations,start,length=14){
 const active=rooms.filter(r=>r.activa!==false),groups=new Map()
 for(const room of active){const name=String(room.tipo||"Sin categoría").trim()||"Sin categoría";if(!groups.has(name))groups.set(name,[]);groups.get(name).push(String(room.id))}
 const days=Array.from({length},(_,i)=>{const date=forecastDate(start,i),occupied=unavailableRoomIds(reservations,[],date,forecastDate(date,1)),count=ids=>ids.filter(id=>occupied.has(id)).length,reserved=count(active.map(r=>String(r.id)));return{date,reserved,total:active.length,pct:active.length?Math.round(reserved/active.length*100):null,categories:[...groups].map(([name,ids])=>({name,reserved:count(ids),total:ids.length}))}})
 const nights=days.reduce((n,d)=>n+d.reserved,0),capacity=active.length*days.length
 return{days,nights,capacity,pct:capacity?Math.round(nights/capacity*100):null,categories:[...groups.keys()]}
}
