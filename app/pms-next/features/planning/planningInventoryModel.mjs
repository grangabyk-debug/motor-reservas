// Read-only projection of visible physical units; blocks are not sold nights.
export function planningDayInventory(rooms,items,day,covers){
 let sold=0,blocked=0,free=0
 for(const room of rooms){
  if(room.activa===false)continue
  const matches=items.filter(item=>covers(item,room.id,day))
  const reserved=matches.some(item=>!item.is_room_block&&!item.no_show&&item.estado!=="cancelada")
  const unavailable=["mantenimiento","fuera_servicio"].includes(room.estado)||matches.some(item=>item.is_room_block)
  if(reserved)sold++;else if(unavailable)blocked++;else free++
 }
 const total=sold+blocked+free
 return{total,sold,blocked,free,occupancy:total?Math.round(sold/total*100):0}
}
