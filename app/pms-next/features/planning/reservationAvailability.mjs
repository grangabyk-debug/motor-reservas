// Exact stay availability, independent of the Planning's visible date window.
export function validStayDate(value){return typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+"T12:00:00Z"))&&new Date(value+"T12:00:00Z").toISOString().slice(0,10)===value}
export const validStayRange=(start,end)=>validStayDate(start)&&validStayDate(end)&&end>start
const overlap=(a,b,start,end)=>a&&b&&a<b&&a<end&&b>start
export const roomCapacity=room=>Math.max(1,Number(room?.capacidad)||1)
export function unavailableRoomIds(reservations,blocks,start,end){
 const occupied=new Set()
 for(const r of reservations||[]){
  if(["cancelada","fusionada","finalizada"].includes(r.estado)||r.no_show===true)continue
  const ids=new Set([r.habitacion_id,...(r.habitaciones_ids||[]),...(r.habitaciones_detalle||[]).map(x=>x?.habitacion_id)].filter(x=>x!=null&&x!=="").map(String))
  for(const id of ids){
   const detail=(r.habitaciones_detalle||[]).find(x=>String(x?.habitacion_id)===id)
   const entry=validStayDate(detail?.fecha_entrada)?detail.fecha_entrada:r.fecha_entrada,planned=validStayDate(detail?.fecha_salida)?detail.fecha_salida:r.fecha_salida,release=r.room_checkout_dates?.[id],departure=validStayDate(release)&&release<planned?release:planned
   if(overlap(entry,departure,start,end))occupied.add(id)
  }
 }
 for(const b of blocks||[])if(overlap(b.fecha_desde,b.fecha_hasta,start,end)&&b.habitacion_id!=null)occupied.add(String(b.habitacion_id))
 return occupied
}
export function reservationAvailabilityState({status,rooms=[],selectedIds=[],guests=1}){
 if(status!=="ready")return {kind:status,canContinue:false,showPrice:false,count:0,capacity:0}
 const free=rooms.filter(r=>r.activa!==false&&r.available&&!["mantenimiento","fuera_servicio"].includes(r.estado)),capacity=free.reduce((sum,r)=>sum+roomCapacity(r),0),requested=Math.max(1,Number(guests)||1),selection=new Set(selectedIds.map(String)),chosen=free.filter(r=>selection.has(String(r.id))),chosenCapacity=chosen.reduce((sum,r)=>sum+roomCapacity(r),0)
 const kind=!free.length?"unavailable":capacity<requested?"capacity":"available"
 return {kind,canContinue:kind==="available",showPrice:kind==="available"&&chosen.length>0&&chosenCapacity>=requested,count:free.length,capacity}
}

// Confirmation readiness is independent of display filters; all selected units must remain valid.
export function reservationSelectionReady({rooms=[],selectedIds=[],guests=1}){const ids=[...new Set(selectedIds.map(String).filter(Boolean))];if(!ids.length||ids.length>5)return false;const picked=rooms.filter(r=>ids.includes(String(r.id))&&r.activa!==false&&r.available&&!["mantenimiento","fuera_servicio"].includes(r.estado));return new Set(picked.map(r=>String(r.id))).size===ids.length&&picked.reduce((sum,r)=>sum+roomCapacity(r),0)>=Math.max(1,Number(guests)||1)}
