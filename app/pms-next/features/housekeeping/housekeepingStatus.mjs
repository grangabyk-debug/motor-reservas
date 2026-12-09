const labels={sucia:"Sucia",limpieza:"En limpieza",limpia:"Limpia",inspeccionada:"Inspeccionada",libre:"Inspeccionada",mantenimiento:"Mantenimiento",fuera_servicio:"Fuera de servicio"}
const HK_STATUS={scheduled:"Programada",assigned:"Asignada",in_progress:"En curso",inspection:"A inspección",done:"Completada",blocked:"Bloqueada",open:"Nueva",resolved:"Resuelta",cancelled:"Cancelada"}
const HK_TYPE={clean:"Limpieza",stayover:"Repaso",checkout:"Salida",inspection:"Inspección",turndown:"Turn down",linen:"Ropa blanca",minibar:"Minibar",deep_clean:"Profunda",other:"Otra"}
const PRIORITY={low:"Baja",normal:"Media",high:"Alta",urgent:"Urgente"},score={urgent:4,high:3,normal:2,low:1}
const priorityTone=value=>value==="urgent"?"red":value==="high"?"orange":value==="normal"?"yellow":"green"
const stateTone=status=>["done","resolved"].includes(status)?"green":["in_progress","inspection"].includes(status)?"yellow":"red"
const EVENT_LABEL={created:"Creada",status_changed:"Cambio de estado",assigned:"Asignación",priority_changed:"Cambio de prioridad"}

function localDate(){return new Date().toLocaleDateString("en-CA")}
function daysBetween(a,b){return Math.floor((b-a)/86400000)}
function dateLabel(value){if(!value)return"Nunca";return new Intl.DateTimeFormat("es-AR",{day:"2-digit",month:"short",year:"numeric"}).format(new Date(value)).replace(".","")}
function dateTime(value){if(!value)return"Ahora";return new Intl.DateTimeFormat("es-AR",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"}).format(new Date(value)).replace(".","")}
function nextStatus(status){if(["scheduled","assigned","blocked"].includes(status))return"in_progress";if(status==="in_progress")return"inspection";if(status==="inspection")return"done";return null}
function nextLabel(status){const next=nextStatus(status);return next==="in_progress"?"▶ Iniciar":next==="inspection"?"◎ Enviar a inspección":next==="done"?"✓ Completar":""}
function roomSortValue(name){const num=Number(String(name||"").match(/\d+/)?.[0]);return Number.isFinite(num)?num:Number.MAX_SAFE_INTEGER}


export {labels,HK_STATUS,HK_TYPE,PRIORITY,score,priorityTone,stateTone,EVENT_LABEL,localDate,daysBetween,dateLabel,dateTime,nextStatus,nextLabel,roomSortValue};
