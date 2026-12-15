import{resolveNight}from"./rateMatrixModel.mjs"
export function categoryDay(rooms,day,index,physical){
 const units=rooms.filter(r=>r.activa!==false),occupied=physical.get(day)||new Set()
 const nights=units.map(room=>{const n=resolveNight(room,day,index);return{...n,free:!occupied.has(String(room.id))&&!["mantenimiento","fuera_servicio"].includes(room.estado)}})
 const prices=nights.map(n=>n.price).filter(p=>p!==null)
 const free=nights.filter(n=>n.free),closed=free.filter(n=>n.row?.stop_sell).length,missing=free.filter(n=>!n.row?.stop_sell&&n.price===null).length
 return{total:units.length,free:free.length,closed,missing,min:prices.length?Math.min(...prices):null,max:prices.length?Math.max(...prices):null,allPriced:prices.length===units.length,arrivalClosed:nights.filter(n=>n.row?.closed_to_arrival).length,departureClosed:nights.filter(n=>n.row?.closed_to_departure).length,minStay:Math.max(1,...nights.map(n=>Number(n.row?.min_stay)||1))}
}
