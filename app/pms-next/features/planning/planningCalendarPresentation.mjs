import{resolveNight}from"../rates/rateMatrixModel.mjs"

export function planningMovementCounts(items,rooms,day){
 const allowed=new Set(rooms.filter(r=>r.activa!==false).map(r=>String(r.id))),arrivals=new Set(),departures=new Set()
 for(const item of items){
  if(item.is_room_block||item.no_show||["cancelada","fusionada"].includes(item.estado))continue
  const ids=[...new Set([item.habitacion_id,...(item.habitaciones_ids||[])].filter(Boolean).map(String))]
  for(const id of ids){
   if(!allowed.has(id))continue
   const key=String(item.id)+":"+id
   if(item.fecha_entrada===day)arrivals.add(key)
   if(item.fecha_salida===day)departures.add(key)
  }
 }
 return{arrivals:arrivals.size,departures:departures.size}
}

// Minimum/maximum are calculated only from the actual commercial calendar; never use a room's template price.
export function planningDailyPrice(rooms,day,index,toCommercial=value=>value){
 if(!index)return{kind:"loading"}
 const active=rooms.filter(r=>r.activa!==false)
 if(!active.length)return{kind:"empty"}
 const values=active.map(room=>resolveNight(room,day,index).price)
 if(values.some(value=>value===null))return{kind:"missing"}
 const amounts=values.map(toCommercial)
 if(amounts.some(value=>!Number.isFinite(value)||value<0))return{kind:"missing"}
 return{kind:"ready",min:Math.min(...amounts),max:Math.max(...amounts)}
}
export function planningPeriodDayWidth(viewportWidth,roomWidth,range,zoom){
 const value=Number(zoom)||38
 if(range===52||!Number.isFinite(viewportWidth)||viewportWidth<=roomWidth||!Number.isFinite(range)||range<=0)return value
 return Math.max(38,(viewportWidth-roomWidth)/range)*value/38
}
