"use client"
import{useCallback}from"react"
import{supabase}from"../../../../lib/supabase"
import{addDays,nights}from"./quoteUtils"
import{calendarIndex,stayRate,restrictionAllows}from"../rates/rateMatrixModel.mjs"
import{readCalendar}from"../rates/rateWorkspaceData"
import{quoteFx}from"./quotePricing.mjs"
import{attachBedConfigs}from"../../../../lib/bookingBeds.mjs"
export default function useQuoteAvailability(propertyId){
 return useCallback(async(start,end,{excludeGroupId=null}={})=>{
  if(!propertyId||!start||!end||end<=start)return{types:[],rooms:[],occupiedCount:0}
  const days=nights(start,end);if(days>365)throw Error("El presupuesto admite hasta 365 noches.")
  const[roomRes,resRes,blockRes,groupBlockRes,rateRes,settingsRes,typeRes]=await Promise.all([
   supabase.from("habitaciones").select("id,nombre,tipo,capacidad,precio,estado,activa,sort_order,room_type_id,bed_configuration").eq("property_id",propertyId).eq("activa",true).order("sort_order").order("nombre"),
   supabase.from("reservas").select("id,habitacion_id,habitaciones_ids,habitaciones_detalle,room_checkout_dates,estado,no_show,fecha_entrada,fecha_salida").eq("property_id",propertyId).not("estado","in","(cancelada,fusionada,finalizada)").or("no_show.is.null,no_show.eq.false").lt("fecha_entrada",end).gt("fecha_salida",start),
   supabase.from("bloqueos").select("habitacion_id").eq("property_id",propertyId).lt("fecha_desde",end).gt("fecha_hasta",start),
   supabase.from("hotel_group_inventory_blocks").select("group_id,room_type,quantity,status").eq("property_id",propertyId).neq("status","released").lt("arrival_date",end).gt("departure_date",start),
   readCalendar(propertyId,start,end).then(data=>({data,error:null})),
   supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle(),supabase.from("hotel_room_types").select("id,bed_configuration").eq("property_id",propertyId)
  ])
  for(const r of[roomRes,resRes,blockRes,groupBlockRes,rateRes,settingsRes,typeRes])if(r.error)throw r.error
  const occupied=new Set();for(const r of resRes.data||[]){for(const id of new Set([r.habitacion_id,...(r.habitaciones_ids||[])].filter(Boolean))){const d=(r.habitaciones_detalle||[]).find(x=>Number(x.habitacion_id)===Number(id))||{},a=d.fecha_entrada||r.fecha_entrada,b=d.fecha_salida||r.fecha_salida,release=r.room_checkout_dates?.[String(id)],last=typeof release==="string"&&release<b?release:b;if(a<end&&last>start)occupied.add(Number(id))}}
  for(const b of blockRes.data||[])occupied.add(Number(b.habitacion_id))
  const calendar=calendarIndex(roomRes.data||[],rateRes.data||[]),dates=Array.from({length:days},(_,i)=>addDays(start,i))
  const reserved=new Map();for(const b of groupBlockRes.data||[]){if(excludeGroupId&&String(b.group_id)===String(excludeGroupId))continue;const k=String(b.room_type||"").toLowerCase();reserved.set(k,(reserved.get(k)||0)+Math.max(0,Number(b.quantity)||0))}
  const grouped=new Map()
  for(const room of attachBedConfigs(roomRes.data,typeRes.data)){if(occupied.has(Number(room.id))||room.estado==="mantenimiento")continue;const quoteRate=stayRate(room,dates,calendar);if(quoteRate===null||!restrictionAllows(room,dates,calendar,end))continue;const name=room.tipo||"Sin tipo";if(!grouped.has(name))grouped.set(name,[]);grouped.get(name).push({...room,quoteRate})}
  const types=[...grouped].map(([name,list])=>{list.sort((a,b)=>a.quoteRate-b.quoteRate||Number(b.capacidad)-Number(a.capacidad));const reservedCount=reserved.get(name.toLowerCase())||0,free=list.slice(reservedCount);return{name,available:free.length,reserved:0,capacity:free.reduce((max,r)=>Math.max(max,Number(r.capacidad)||1),1),basePrice:free[0]?.quoteRate??0,freeRooms:free}}).filter(t=>t.available>0).sort((a,b)=>a.name.localeCompare(b.name,"es"))
  return{types,rooms:roomRes.data||[],occupiedCount:occupied.size,baseCurrency:quoteFx(settingsRes.data?.settings).base}
 },[propertyId])
}