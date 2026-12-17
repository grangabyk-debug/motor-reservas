import {resolveNight,dateWindow,restrictionAllows} from "./rateMatrixModel.mjs"
import {unavailableRoomIds} from "../planning/reservationAvailability.mjs"
export function availabilitySummary(day,rooms,data,physical,index,today){
 const checkout=dateWindow(day,2)[1]
 const reserved=unavailableRoomIds(data?.reservations||[],[],day,checkout)
 const occupied=physical.get(day)||new Set()
 const available=new Map()
 let free=0,closed=0,missing=0,held=0,bookable=0,restricted=0,used=0
 for(const r of rooms){
  if(reserved.has(String(r.id)))used++
  if(occupied.has(String(r.id))||["mantenimiento","fuera_servicio"].includes(r.estado))continue
  free++
  const {row,price}=resolveNight(r,day,index)
  if(row?.stop_sell){closed++;continue}
  if(price===null){missing++;continue}
  if(!restrictionAllows(r,[day],index,checkout)){restricted++;continue}
  const key=String(r.tipo||"").trim().toLowerCase()
  available.set(key,(available.get(key)||0)+1)
  bookable++
 }
 for(const b of data?.groupBlocks||[]){
  if(b.status==="released"||b.arrival_date>day||b.departure_date<=day)continue
  const key=String(b.room_type||"").trim().toLowerCase()
  const quantity=Number(b.quantity)||0,stock=available.get(key)||0
  held+=quantity
  bookable-=Math.min(quantity,stock)
  available.set(key,Math.max(0,stock-quantity))
 }
 return {free,closed,missing,held,bookable,restricted,occupancy:day<today||!rooms.length?null:Math.round(used*100/rooms.length)}
}
