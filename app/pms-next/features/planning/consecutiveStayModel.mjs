export function segmentDrafts(d){
 const segments=d.splitStay?.segments
 if(!Array.isArray(segments)||segments.length!==2||d.quoteId||d.directPlanCode?.trim()||d.extraLines?.length||d.discountType&&d.discountType!=="none"||Object.values(d.roomPlans||{}).some(Boolean))throw Error("Los tramos se crean con la tarifa base y sin adicionales iniciales.")
 const [a,b]=segments
 if(a.start!==d.start||b.end!==d.end||a.end!==b.start||String(a.roomId)===String(b.roomId))throw Error("Revisá las fechas y habitaciones de ambos tramos.")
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
 const {data,error}=await client.rpc("hl_create_consecutive_stays",{first_stay:first.payload,second_stay:second.payload})
 if(error||!data?.id||!data.second_id)throw error||Error("No se pudieron confirmar los dos tramos.")
 if(typeof window!=="undefined")for(const reservationId of [data.id,data.second_id])window.dispatchEvent(new CustomEvent("hl:pms-reservation-updated",{detail:{reservationId}}))
 return data
}
