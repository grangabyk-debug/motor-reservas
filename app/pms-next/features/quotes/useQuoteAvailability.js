"use client"
import{useCallback}from"react"
import{supabase}from"../../../../lib/supabase"
import{addDays,nights}from"./quoteUtils"
import{calendarIndex,stayRate,restrictionAllows}from"../rates/rateMatrixModel.mjs"
import{readCalendar,allRateRows}from"../rates/rateWorkspaceData"
import{unavailableRoomIds,validStayRange}from"../planning/reservationAvailability.mjs"
import{quoteFx}from"./quotePricing.mjs"
import{attachBedConfigs}from"../../../../lib/bookingBeds.mjs"
export default function useQuoteAvailability(propertyId){
 return useCallback(async(start,end,{excludeGroupId=null}={})=>{
  if(!propertyId||!validStayRange(start,end))return{types:[],rooms:[],occupiedCount:0}
  const days=nights(start,end);if(days>365)throw Error("El presupuesto admite hasta 365 noches.")
  const[roomRes,resRes,blockRes,groupBlockRes,rateRes,settingsRes,typeRes]=await Promise.all([
   supabase.from("habitaciones").select("id,nombre,tipo,capacidad,precio,estado,activa,sort_order,room_type_id,bed_configuration").eq("property_id",propertyId).eq("activa",true).order("sort_order").order("nombre"),
   allRateRows(()=>supabase.from("reservas").select("id,habitacion_id,habitaciones_ids,habitaciones_detalle,room_checkout_dates,estado,no_show,fecha_entrada,fecha_salida").eq("property_id",propertyId).not("estado","in","(cancelada,fusionada,finalizada)").or("no_show.is.null,no_show.eq.false").lt("fecha_entrada",end).gt("fecha_salida",start)).then(data=>({data,error:null})),
   allRateRows(()=>supabase.from("bloqueos").select("id,habitacion_id,fecha_desde,fecha_hasta").eq("property_id",propertyId).lt("fecha_desde",end).gt("fecha_hasta",start)).then(data=>({data,error:null})),
   supabase.from("hotel_group_inventory_blocks").select("group_id,room_type,quantity,status").eq("property_id",propertyId).neq("status","released").lt("arrival_date",end).gt("departure_date",start),
   readCalendar(propertyId,start,end).then(data=>({data,error:null})),
   supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle(),supabase.from("hotel_room_types").select("id,bed_configuration").eq("property_id",propertyId)
  ])
  for(const r of[roomRes,resRes,blockRes,groupBlockRes,rateRes,settingsRes,typeRes])if(r.error)throw r.error
  const occupied=unavailableRoomIds(resRes.data,blockRes.data,start,end)
  const calendar=calendarIndex(roomRes.data||[],rateRes.data||[]),dates=Array.from({length:days},(_,i)=>addDays(start,i))
  const reserved=new Map();for(const b of groupBlockRes.data||[]){if(excludeGroupId&&String(b.group_id)===String(excludeGroupId))continue;const k=String(b.room_type||"").toLowerCase();reserved.set(k,(reserved.get(k)||0)+Math.max(0,Number(b.quantity)||0))}
  const grouped=new Map()
  for(const room of attachBedConfigs(roomRes.data,typeRes.data)){if(occupied.has(String(room.id))||room.estado==="mantenimiento")continue;const quoteRate=stayRate(room,dates,calendar);if(quoteRate===null||!restrictionAllows(room,dates,calendar,end))continue;const name=room.tipo||"Sin tipo";if(!grouped.has(name))grouped.set(name,[]);grouped.get(name).push({...room,quoteRate})}
  const types=[...grouped].map(([name,list])=>{list.sort((a,b)=>a.quoteRate-b.quoteRate||Number(b.capacidad)-Number(a.capacidad));const reservedCount=reserved.get(name.toLowerCase())||0,free=list.slice(reservedCount);return{name,available:free.length,reserved:0,capacity:free.reduce((max,r)=>Math.max(max,Number(r.capacidad)||1),1),basePrice:free[0]?.quoteRate??0,freeRooms:free}}).filter(t=>t.available>0).sort((a,b)=>a.name.localeCompare(b.name,"es"))
  return{types,rooms:roomRes.data||[],occupiedCount:occupied.size,baseCurrency:quoteFx(settingsRes.data?.settings).base}
 },[propertyId])
}