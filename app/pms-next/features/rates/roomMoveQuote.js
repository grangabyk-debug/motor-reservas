import{supabase}from"../../../../lib/supabase"
import{calendarIndex,dateWindow,stayRate}from"./rateMatrixModel.mjs"
import{readRateSnapshot}from"./rateWorkspaceData"
import{pricingFromSettings}from"../../core/currency"
import{roomMoveDecision}from"../../core/operationalPrices.mjs"
export async function roomRatesForStay(propertyId,start,end,currency,rooms){
 try{
   const count=Math.round((Date.parse(end+"T12:00:00Z")-Date.parse(start+"T12:00:00Z"))/86400000),dates=dateWindow(start,count)
   if(!dates.length)return{rates:new Map(),rateIssue:"El período no tiene una tarifa de calendario válida."}
   const snap=await readRateSnapshot(propertyId,start,end)
   if(pricingFromSettings(snap.settings).rateCurrency!==(currency||"ARS"))return{rates:new Map(),rateIssue:"La moneda del calendario difiere de la reserva. No se puede anticipar un nuevo precio."}
   const index=calendarIndex(snap.rooms,snap.rates),rates=new Map()
   for(const room of rooms||[])rates.set(String(room.id),stayRate(room,dates,index))
   return{rates,rateIssue:"Falta una tarifa válida de calendario para el destino."}
 }catch{return{rates:new Map(),rateIssue:"No se pudo consultar la tarifa de calendario."}}
}
export async function readRoomMoveDecision({reservation,sourceRoom,targetRoom,start,end,propertyId=reservation.property_id}){
 const {data,error}=await supabase.rpc("hl_preview_rate_move",{res_id:reservation.id,rid:targetRoom.id,a:start,b:end})
 if(error)throw Error(error.message)
 return roomMoveDecision({reservation,sourceRoom,targetRoom,start,end,targetRate:data?.average})
}
