import{nextStatus,nextLabel}from"./housekeepingStatus.mjs"
export const roomCanClean=r=>!["mantenimiento","fuera_servicio"].includes(r?.estado)
export function cleaningCondition(r){if(!roomCanClean(r))return r.estado;if(r?.task?.status==="in_progress")return"limpieza";if(r?.task?.status==="inspection")return"a_inspeccion";return r?.estado}
export function roomCleaningAction(r){if(!roomCanClean(r))return null;if(r.task)return nextStatus(r.task.status)?nextLabel(r.task.status):null;return({sucia:"Iniciar limpieza",limpieza:"Marcar limpia",limpia:"Marcar inspeccionada"})[r.estado]||null}

const normalize=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase()
export function inspectionReception(room,today){
 const r=room.reservation
 if(!r||r.no_show||["cancelada","fusionada","finalizada"].includes(r.estado))return "free"
 if(r.fecha_salida===today)return "departure"
 if(r.fecha_entrada===today)return "arrival"
 if(r.fecha_entrada<today&&r.fecha_salida>today)return ["checkin","check_in","alojado","alojada","en_casa","checkin_parcial","check_in_parcial","checkout_parcial"].includes(normalize(r.estado))?"staying":"expected"
 return "free"
}
export function filterInspectionRooms(rooms,{category="all",reception="all",assignee="all",query=""}={},today){
 const q=normalize(query)
 return rooms.filter(r=>(category==="all"||String(r.tipo||"Sin categoría")===category)&&(reception==="all"||inspectionReception(r,today)===reception)&&(assignee==="all"||(assignee==="unassigned"?!r.task?.assigned_to:String(r.task?.assigned_to||"")===assignee))&&(!q||normalize([r.nombre,r.tipo,r.housekeeping_zone,r.occupancy,r.task?.notes].join(" ")).includes(q)))
}
export function selectedCleaningRooms(rooms,ids){return rooms.filter(r=>ids.has(String(r.id))&&roomCanClean(r))}
