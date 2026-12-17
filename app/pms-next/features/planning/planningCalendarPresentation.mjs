import{resolveNight}from"../rates/rateMatrixModel.mjs"

export function planningMovementCounts(items,rooms,day){
 const{arrivals,departures}=planningDayMoves(items,rooms,day)
 return{arrivals:arrivals.length,departures:departures.length}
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
 if(!Number.isFinite(viewportWidth)||viewportWidth<=roomWidth||!Number.isFinite(range)||range<=0)return value
 if(range===52)return Math.max(48,(viewportWidth-roomWidth)/21)*value/38
 return Math.max(48,(viewportWidth-roomWidth)/range)*value/38
}

export function dateRangeHeading(start,end=start){
 const date=d=>new Date(d+"T12:00:00Z"),month=(d,year)=>new Intl.DateTimeFormat("es-AR",{timeZone:"UTC",month:year?"long":"short",...(year?{year:"numeric"}:{})}).format(date(d)).replace(" de "," ").replace(".","")
 if(!start||!end)return ""
 if(start.slice(0,7)===end.slice(0,7))return month(start,true)
 const cross=start.slice(0,4)!==end.slice(0,4)
 return month(start,false)+(cross?" "+start.slice(0,4):"")+" – "+month(end,false)+" "+end.slice(0,4)
}
export function planningOccupancyText(stock){
 if(!stock.total)return "—"
 return (100*stock.sold/stock.total).toLocaleString("es-AR",{maximumFractionDigits:2})+"%"
}
export function planningDayMoves(items,rooms,day){
 const byRoom=new Map(rooms.filter(r=>r.activa!==false).map(room=>[String(room.id),room])),seen=new Set(),arrivals=[],departures=[]
 for(const item of items){
  if(item.is_room_block||item.no_show||["cancelada","fusionada"].includes(item.estado)||item.fecha_entrada!==day&&item.fecha_salida!==day)continue
  for(const id of [item.habitacion_id,...(item.habitaciones_ids||[])].filter(Boolean).map(String)){
   const room=byRoom.get(id),key=String(item.id)+":"+id
   if(!room||seen.has(key))continue
   seen.add(key)
   const move={item,room,key}
   if(item.fecha_entrada===day)arrivals.push(move)
   if(item.fecha_salida===day)departures.push(move)
  }
 }
 return{arrivals,departures}
}

export function planningMoveSummary(change,quote){
 const rate=change.netRates?Math.max(0,Number(change.vatRate)||0):0
 const total=value=>{
  if(value==null||value===""||!Number.isFinite(Number(value))||Number(value)<0)return null
  const base=Number(value),vat=Math.round(base*rate)/100
  return Math.round((base+vat)*100)/100
 }
 const before=total(quote?.before),after=total(quote?.net)
 const category=room=>String(room?.tipo||"").trim().toLocaleLowerCase("es")
 const source=change.sourceRoom,target=change.targetRoom
 const hasIds=source?.room_type_id!=null&&target?.room_type_id!=null
 const different=hasIds?String(source.room_type_id)!==String(target.room_type_id):category(source)!==category(target)
 return{before,after,delta:before===null||after===null?null:Math.round((after-before)*100)/100,reviewCategory:change.kind==="room"&&different}
}

// These are independent of movement permissions: a room transfer is not itself a multi-unit booking.
export function planningBarSignals(item,detail={}){
 const ids=new Set([...(item._reservation_room_ids||[]),...(item.habitaciones_ids||[]),item.habitacion_id].filter(Boolean).map(String))
 const details=Array.isArray(item.habitaciones_detalle)?item.habitaciones_detalle:[]
 const previous=new Set(details.filter(d=>(d?.segment_role==="previous_room"||d?.segment_role==="scheduled_room")&&d.habitacion_id).map(d=>String(d.habitacion_id)))
 const split=Boolean(detail.planning_chain)||detail.segment_role==="previous_room"||detail.segment_role==="active_room"&&Boolean(detail.moved_from_room_id)
 const units=[...ids].filter(id=>!previous.has(id)).length
 return{split,units,hasNote:typeof item.notas==="string"&&item.notas.trim().length>0}
}
