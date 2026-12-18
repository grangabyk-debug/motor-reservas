import{setupStatus,preferenceIssues,taxIssues}from"../../core/setupRequirements.mjs"
import{rateSetupDays,rateSetupMinDays}from"../rates/commercialCalendar.mjs"
export function setupChecklist(data){const state=setupStatus(data),active=(data.rooms||[]).filter(r=>r.activa===true),types=Array.isArray(data.types)?data.types.filter(t=>t.active===true):[...new Set(active.map(r=>r.tipo).filter(Boolean))],members=data.members||[],settings=data.settings||{};return[
 {id:"identity",title:"Identidad del hotel",done:state.identity,detail:state.identity?"Nombre y ciudad guardados":"Nombre y ciudad",view:"settings",tab:"property",action:"Configurar"},
 {id:"hours",title:"Horarios y moneda",done:state.hours,suggested:!state.hours&&!preferenceIssues(settings.preferences).length,detail:state.hours?"Preferencias confirmadas":"Horarios, moneda y zona horaria",view:"settings",tab:"preferences",action:"Revisar y confirmar"},
 {id:"taxes",title:"Impuestos y precios finales",done:state.taxes,suggested:!state.taxes&&!taxIssues(settings.taxes).length,detail:state.taxes?"Impuestos confirmados":"Confirmá si corresponde IVA",view:"settings",tab:"taxes",action:"Revisar y confirmar"},
 {id:"types",title:"Categorías y tarifas base",done:state.types,detail:types.length===1?"1 categoría activa":types.length+" categorías activas",view:"settings",tab:"rooms",section:"floors",action:"Configurar categorías"},
 {id:"rooms",title:"Habitaciones",done:state.rooms,detail:active.length===1?"1 habitación activa":active.length+" habitaciones activas",view:"settings",tab:"rooms",section:"rooms",action:"Configurar habitaciones"},
 {id:"rates",title:"Calendario de tarifas",done:state.hours&&state.taxes&&state.types&&state.rooms&&Number(data.coverage?.consecutiveDays)>=rateSetupMinDays,detail:active.length?`${data.coverage?.consecutiveDays??0} días consecutivos preparados · mínimo ${rateSetupMinDays}, objetivo ${rateSetupDays}`:"Se genera con tus precios base",view:"rates",action:"Preparar calendario"},
 {id:"team",title:"Equipo y permisos",done:state.team,suggested:!state.team&&members.some(m=>m.role==="owner"),detail:members.length===1?"1 acceso · propietario":members.length+" accesos",view:"staff",action:"Revisar equipo"},
 ]}
export function setupProgress(checks){const required=checks.filter(c=>!c.optional),pending=required.filter(c=>!c.done),total=required.length,done=total-pending.length;return{pending,total,done,pct:total?Math.round(done/total*100):100}}
export function shouldShowSetupReminder({progress,seen,view}){return Boolean(progress&&progress.pending.length&&!seen&&view!=="onboarding")}
export const setupReminderKey=(userId,propertyId,sessionId)=>sessionId?"hl:pms:setup-reminder:v2:"+userId+":"+propertyId+":"+sessionId:""
