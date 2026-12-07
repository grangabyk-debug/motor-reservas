// Occupancy uses effective checkout dates and room-specific segments.
const norm=value=>String(value||"").trim().toLowerCase()
const validDate=value=>typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)
const positiveId=value=>Number.isSafeInteger(Number(value))&&Number(value)>0?Number(value):null
const inNight=(date,start,end)=>Boolean(validDate(start)&&validDate(end)&&start<=date&&date<end)
function segments(reservation,date){
  const details=Array.isArray(reservation?.habitaciones_detalle)?reservation.habitaciones_detalle:[],known=new Set(),active=new Map(),released=reservation?.room_checkout_dates||{}
  for(const detail of details){
    const id=positiveId(detail?.habitacion_id);if(!id)continue
    known.add(id)
    if(norm(detail?.segment_role)==="transient_room")continue
    const start=detail.fecha_entrada||reservation.fecha_entrada
    let end=detail.planned_fecha_salida||detail.fecha_salida||reservation.fecha_salida
    const release=released[String(id)]
    if(validDate(release)&&release<end)end=release
    if(!inNight(date,start,end))continue
    const count=Number(detail.huespedes??detail.cantidad_huespedes??detail.guests)
    active.set(id,Math.max(active.get(id)||0,Number.isFinite(count)?Math.max(0,count):0))
  }
  for(const raw of [reservation?.habitacion_id,...(Array.isArray(reservation?.habitaciones_ids)?reservation.habitaciones_ids:[])]){
    const id=positiveId(raw);if(!id||known.has(id))continue
    const release=released[String(id)],end=validDate(release)&&release<reservation.fecha_salida?release:reservation.fecha_salida
    if(inNight(date,reservation.fecha_entrada,end))active.set(id,0)
  }
  return active
}
export function roomIdsForNight(reservation,date){return [...segments(reservation,date).keys()]}
export function guestsForNight(reservation,date){
  const active=segments(reservation,date);if(!active.size)return 0
  const detailed=[...active.values()].reduce((sum,count)=>sum+count,0)
  return detailed||Math.max(0,Number(reservation?.cantidad_huespedes)||0)
}
