"use client"
import{useCallback}from"react"
import{supabase}from"../../../../lib/supabase"
import{addDays,nights}from"./quoteUtils"
export default function useQuoteAvailability(propertyId){
 return useCallback(async(start,end,{excludeGroupId=null}={})=>{
  if(!propertyId||!start||!end||end<=start)return{types:[],rooms:[],occupiedCount:0}
  const days=nights(start,end);if(days>365)throw Error("El presupuesto admite hasta 365 noches.")
  const[roomRes,resRes,blockRes,groupBlockRes,rateRes]=await Promise.all([
   supabase.from("habitaciones").select("id,nombre,tipo,capacidad,precio,estado,activa,sort_order").eq("property_id",propertyId).eq("activa",true).order("sort_order").order("nombre"),
   supabase.from("reservas").select("id,habitacion_id,habitaciones_ids,habitaciones_detalle,room_checkout_dates,estado,no_show,fecha_entrada,fecha_salida").eq("property_id",propertyId).not("estado","in","(cancelada,fusionada,finalizada)").or("no_show.is.null,no_show.eq.false").lt("fecha_entrada",end).gt("fecha_salida",start),
   supabase.from("bloqueos").select("habitacion_id").eq("property_id",propertyId).lt("fecha_desde",end).gt("fecha_hasta",start),
   supabase.from("hotel_group_inventory_blocks").select("group_id,room_type,quantity,status").eq("property_id",propertyId).neq("status","released").lt("arrival_date",end).gt("departure_date",start),
   supabase.from("hotel_rate_calendar").select("habitacion_id,stay_date,price,stop_sell,min_stay,closed_to_arrival,closed_to_departure").eq("property_id",propertyId).gte("stay_date",start).lt("stay_date",end).limit(10000)
  ])
  for(const r of[roomRes,resRes,blockRes,groupBlockRes,rateRes])if(r.error)throw r.error
  const occupied=new Set();for(const r of resRes.data||[]){for(const id of new Set([r.habitacion_id,...(r.habitaciones_ids||[])].filter(Boolean))){const d=(r.habitaciones_detalle||[]).find(x=>Number(x.habitacion_id)===Number(id))||{},a=d.fecha_entrada||r.fecha_entrada,b=d.fecha_salida||r.fecha_salida,release=r.room_checkout_dates?.[String(id)],last=typeof release==="string"&&release<b?release:b;if(a<end&&last>start)occupied.add(Number(id))}}
  for(const b of blockRes.data||[])occupied.add(Number(b.habitacion_id))
  const calendar=new Map((rateRes.data||[]).map(r=>[r.habitacion_id+":"+r.stay_date,r])),dates=Array.from({length:days},(_,i)=>addDays(start,i))
  const reserved=new Map();for(const b of groupBlockRes.data||[]){if(excludeGroupId&&String(b.group_id)===String(excludeGroupId))continue;const k=String(b.room_type||"").toLowerCase();reserved.set(k,(reserved.get(k)||0)+Math.max(0,Number(b.quantity)||0))}
  const grouped=new Map()
  for(const room of roomRes.data||[]){if(occupied.has(Number(room.id))||room.estado==="mantenimiento")continue;const rows=dates.map(day=>calendar.get(room.id+":"+day));if(rows.some(row=>!row||row.price==null||!Number.isFinite(Number(row.price))||Number(row.price)<0||row.stop_sell||Number(row.min_stay||1)>days)||rows[0]?.closed_to_arrival||rows.at(-1)?.closed_to_departure)continue;const quoteRate=rows.reduce((sum,r)=>sum+Number(r.price),0)/days,name=room.tipo||"Sin tipo";if(!grouped.has(name))grouped.set(name,[]);grouped.get(name).push({...room,quoteRate})}
  const types=[...grouped].map(([name,list])=>{list.sort((a,b)=>a.quoteRate-b.quoteRate||Number(b.capacidad)-Number(a.capacidad));const reservedCount=reserved.get(name.toLowerCase())||0,free=list.slice(reservedCount);return{name,available:free.length,reserved:0,capacity:free.reduce((max,r)=>Math.max(max,Number(r.capacidad)||1),1),basePrice:free[0]?.quoteRate??0,freeRooms:free}}).filter(t=>t.available>0).sort((a,b)=>a.name.localeCompare(b.name,"es"))
  return{types,rooms:roomRes.data||[],occupiedCount:occupied.size}
 },[propertyId])
}