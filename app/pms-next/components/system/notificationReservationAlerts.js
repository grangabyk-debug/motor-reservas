// New reservations are read from actual PMS records, never from demo data.
// Rollout cutoff avoids relabeling the entire historical reservation archive as new.
export const RESERVATION_ALERT_START="2026-12-06T22:17:54Z"
export const isBookingNew=row=>String(row?.event_type||"").toLowerCase()==="booking_new"
export function buildReservationAlerts(reservations,ota,derivedReads,otaReadIds){
  const matching=new Map()
  for(const row of ota)if(isBookingNew(row)&&row.reservation_id!=null&&!matching.has(String(row.reservation_id)))matching.set(String(row.reservation_id),row)
  const covered=new Set(),items=[]
  for(const row of reservations){
    if(row.id==null||!(Date.parse(row.created_at)>=Date.parse(RESERVATION_ALERT_START)))continue
    const id=`reservation-new-${row.id}`,event=matching.get(String(row.id))
    if(event)covered.add(String(event.id))
    const channel=event?.provider_name||row.canal_reserva||"Directa",dates=[row.fecha_entrada,row.fecha_salida].filter(Boolean).join(" → "),status=["cancelada","cancelled","canceled"].includes(String(row.estado||"").toLowerCase())?" · Cancelada posteriormente":""
    items.push({id,kind:event?"ota":"reservations",reservationAlert:true,priority:"critical",icon:"ota",title:"Nueva reserva",detail:[row.nombre_huesped||row.numero_reserva||"Reserva",channel,dates].filter(Boolean).join(" · ")+status,reservationId:row.id,createdAt:row.created_at,read:derivedReads.has(id)||Boolean(event&&otaReadIds.has(String(event.id)))})
  }
  // All duplicate booking_new records linked to the same new reservation are covered.
  const ids=new Set(items.map(item=>String(item.reservationId)))
  for(const row of ota)if(isBookingNew(row)&&ids.has(String(row.reservation_id)))covered.add(String(row.id))
  return{items,covered}
}
