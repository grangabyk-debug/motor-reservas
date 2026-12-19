import {roomRequest,offerQuery} from "./roomPlanModel.mjs"

export async function checkSegmentPrice(supabase,propertyId,draft,roomIds){
  const request=roomRequest(draft,roomIds)
  if(!request.ready)throw Error("Revisá los huéspedes de ambos tramos.")
  const {data:offers,error}=await supabase.rpc("hl_reception_stay_offers",offerQuery(propertyId,draft,request.rooms))
  const options=offers?.[roomIds[0]]
  if(error||!Array.isArray(options))throw Error("No pudimos comprobar la tarifa por ocupación. Volvé a consultar.")
  if(options.some(o=>o.application==="base"&&Number(o.occupancy_fee)>0))throw Error("Esta estadía tiene un adicional por ocupación. Elegí otra alternativa o creá una reserva por tramo.")
}
// The booking RPC rounds the VAT amount before adding it to the net.
export function splitPrice(net,tax={}){
 const round=x=>Math.round((Number(x)+Number.EPSILON)*100)/100
 const rate=tax.enabled===false?0:Math.max(0,Number(tax.vat_rate??21))
 return round(net+round(net*rate/100))
}
export function segmentDrafts(d){
 const segments=d.splitStay?.segments
 if(!Array.isArray(segments)||segments.length!==2||d.quoteId||d.deferRoom||d.groupHold?.start===d.start&&d.groupHold?.end===d.end||d.directPlanCode?.trim()||d.extraLines?.length||d.discountType&&d.discountType!=="none"||Object.values(d.roomPlans||{}).some(Boolean))throw Error("Los tramos se crean con la tarifa base y sin adicionales iniciales.")
 const [a,b]=segments
 if(!a?.roomId||!b?.roomId||a.start!==d.start||b.end!==d.end||a.end!==b.start||String(a.roomId)===String(b.roomId))throw Error("Revisá las fechas y habitaciones de ambos tramos.")
 return segments.map((s,i)=>{
  const id=String(s.roomId),nights=(Date.parse(s.end)-Date.parse(s.start))/86400000
  if(!(nights>0&&nights===s.nights&&Number.isFinite(s.net)&&s.net>=0))throw Error("Volvé a seleccionar la alternativa.")
  const rate=s.net/nights
  return {...d,splitStay:null,start:s.start,end:s.end,arrivalTime:i?"":d.arrivalTime,rate,roomIds:[id],roomId:id,roomAssignments:{[id]:{...s.beds,guests:d.guests,soldAs:s.category,manualRate:false,rate}},roomMinors:{[id]:d.minorCount??""}}
 })
}
export async function saveConsecutive(d,prepare,client){
 const [a,b]=segmentDrafts(d)
 const first=await prepare(a),second=await prepare(b)
 const expected=Number(d.splitStay?.expected)
 if(d.splitStay?.expected==null||!Number.isFinite(expected)||expected<0)throw Error("Volvé a cotizar los dos tramos.")
 const {data,error}=await client.rpc("hl_starter_split",{first_stay:first.payload,second_stay:second.payload,expected})
 if(error||!data?.id||!data.chain)throw error||Error("No se pudieron confirmar los dos tramos.")
 if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent("hl:pms-reservation-updated",{detail:{reservationId:data.id,propertyId:first.payload.property_id}}))
 return data
}
