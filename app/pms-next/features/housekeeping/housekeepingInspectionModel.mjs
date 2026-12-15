import{nextStatus,nextLabel}from"./housekeepingStatus.mjs"
export const roomCanClean=r=>!["mantenimiento","fuera_servicio"].includes(r?.estado)
export function cleaningCondition(r){if(!roomCanClean(r))return r.estado;if(r?.task?.status==="in_progress")return"limpieza";if(r?.task?.status==="inspection")return"a_inspeccion";return r?.estado}
export function roomCleaningAction(r){if(!roomCanClean(r))return null;if(r.task)return nextStatus(r.task.status)?nextLabel(r.task.status):null;return({sucia:"Iniciar limpieza",limpieza:"Marcar limpia",limpia:"Marcar inspeccionada"})[r.estado]||null}
