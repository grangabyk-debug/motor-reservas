import{manualPending}from"./planningStayModel.mjs"
// Read-only projection of visible physical units; blocks are not sold nights.
export function planningDayInventory(rooms,items,day,covers,includePending=true){
 let sold=0,blocked=0,free=0
 for(const room of rooms){
  if(room.activa===false)continue
  const matches=items.filter(item=>covers(item,room.id,day))
  const reserved=matches.some(item=>!item.is_room_block&&!item.no_show&&item.estado!=="cancelada")
  const unavailable=["mantenimiento","fuera_servicio"].includes(room.estado)||matches.some(item=>item.is_room_block)
  if(reserved)sold++;else if(unavailable)blocked++;else free++
 }
 const total=sold+blocked+free
 const pending=includePending?manualPending(items).filter(unit=>unit.arrival<=day&&unit.departure>day&&rooms.some(r=>r.activa!==false&&r.tipo===unit.roomType)).length:0
 const held=Math.min(pending,free)
 sold+=held;free-=held
 return{total,sold,blocked,free,occupancy:total?Math.round(sold/total*100):0}
}

// Collapse affects visible rows only; all inventory continues to use full groups.
export function expandedPlanningRooms(groups,collapsed,searchActive=false){return groups.flatMap(group=>group.flat||searchActive||!collapsed[group.key]?group.rooms:[])}
export function planningRoomsBetween(rooms,anchor,current){const a=rooms.findIndex(room=>String(room.id)===String(anchor)),b=rooms.findIndex(room=>String(room.id)===String(current));return a<0||b<0?[]:rooms.slice(Math.min(a,b),Math.max(a,b)+1).map(room=>String(room.id))}

// A room detail is a read-only projection, never a booking authorization.
export function planningRoomPanelState(room,days,today,inventory){const outOfService=room.activa===false||["mantenimiento","fuera_servicio"].includes(room.estado);if(outOfService)return{outOfService,canReserve:false,label:"Fuera de servicio / mantenimiento"};if(!days.includes(today))return{outOfService,canReserve:false,label:"Hoy fuera del período cargado"};if(inventory?.sold>0)return{outOfService,canReserve:false,label:"Reservada"};if(inventory?.blocked>0)return{outOfService,canReserve:false,label:"Bloqueada"};if(inventory?.free===1)return{outOfService,canReserve:true,label:"Libre según el inventario cargado"};return{outOfService,canReserve:false,label:"Disponibilidad sin confirmar"}}
