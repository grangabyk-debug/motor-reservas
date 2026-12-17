// Mirrors the existing room check-in RPC's active/explicit check-in distinction.
const historical=d=>["previous_room","transient_room"].includes(String(d?.segment_role||"").toLowerCase())
export function roomArrivalState(item,day){
 if(!item)return {active:[],checked:[],pending:[],eligible:[],partial:false}
 const details=Array.isArray(item?.habitaciones_detalle)?item.habitaciones_detalle:[],ids=[...new Set((item?.habitaciones_ids?.length?item.habitaciones_ids:[item?.habitacion_id]).filter(Boolean).map(String))],active=ids.filter(id=>!Object.hasOwn(item?.room_checkout_dates||{},id)&&!details.some(d=>String(d.habitacion_id)===id&&(historical(d)||d.planning_chain&&d.segment_role==="scheduled_room"&&d.fecha_entrada>day)))
 const checked=active.filter(id=>details.some(d=>String(d.habitacion_id)===id&&!historical(d)&&Boolean(d.checked_in_at)))
 const legacy=item?.estado==="alojado"&&!checked.length
 const pending=legacy?[]:active.filter(id=>!checked.includes(id))
 const eligible=item.planning_pending_rooms?.length?[]:pending.filter(id=>{const d=details.find(d=>String(d.habitacion_id)===id&&!historical(d)),start=d?.fecha_entrada||item?.fecha_entrada,end=d?.fecha_salida||item?.fecha_salida;return start&&end&&start<=day&&(item?.tipo_estadia==="day_use"?day<=end:day<end)})
 return{active,checked:legacy?active:checked,pending,eligible,partial:item?.estado==="alojado"&&pending.length>0}
}
export function roomSelection(state,requested){const ids=[...new Set((requested||[]).map(String))];return ids.length&&ids.every(id=>state.eligible.includes(id))?ids.map(Number):[]}

export const needsArrivalConfirmation=item=>["pendiente","tentativa"].includes(item?.estado)&&!item?.no_show
export const arrivalStatusAllowsCheckin=item=>["confirmada","alojado"].includes(item?.estado)&&!item?.no_show

// UI readiness mirrors the existing arrival gates; the RPC remains authoritative.
export function checkinGate({item,operationalDay,chosen=[],assigned=[],blocked=[],dirty=[],policy,confirmedDirty,loadError,loading}){
 const state=arrivalStatusAllowsCheckin(item),future=String(item?.fecha_entrada||"")>operationalDay,past=String(item?.fecha_salida||"")<operationalDay
 const dirtyBlocked=dirty.length>0&&policy==="block"
 return {future,past,dirtyBlocked,canConfirm:!loading&&!loadError&&Boolean(operationalDay)&&state&&chosen.length>0&&assigned.length===chosen.length&&!blocked.length&&!future&&!past&&!dirtyBlocked&&(!dirty.length||confirmedDirty)}
}
