import{setupStatus}from"../../core/setupRequirements.mjs"
import{rateSetupDays}from"../rates/commercialCalendar.mjs"
export function setupChecklist(data){const state=setupStatus(data),active=data.rooms.filter(r=>r.activa),types=new Set(active.map(r=>r.tipo).filter(Boolean));return[
    {id:"identity",title:"Identidad del hotel",done:state.identity,detail:"Nombre y ciudad de la propiedad.",view:"settings",tab:"property",action:"Configurar datos"},
    {id:"hours",title:"Horarios y moneda",done:state.hours,detail:"Check-in, check-out, moneda y zona horaria.",view:"settings",tab:"preferences",action:"Configurar preferencias"},
    {id:"taxes",title:"Impuestos y precios finales",done:state.taxes,detail:"Confirmá si corresponde aplicar IVA.",view:"settings",tab:"taxes",action:"Revisar impuestos"},
    {id:"types",title:"Tipos, capacidad y referencias base",done:state.types,detail:`${types.size} categorías detectadas. Primero pisos (si corresponden), luego tipos y unidades.`,view:"settings",tab:"rooms",action:"Revisar categorías y referencias"},
    {id:"rooms",title:"Habitaciones cargadas",done:state.rooms,detail:`${active.length} habitaciones activas.`,view:"settings",tab:"rooms",action:"Configurar habitaciones"},
    {id:"rates",title:"Calendario comercial inicial",done:!!data.coverage?.complete,detail:data.coverage?`${data.coverage.covered} celdas con tarifa · ${data.coverage.closed} cerradas · ${data.coverage.missing} sin resolver en los próximos ${rateSetupDays} días.`:"Sin verificar",view:"rates",action:"Generar o completar tarifas"},
    {id:"team",title:"Equipo y permisos",done:state.team,detail:`${data.members.length} acceso${data.members.length===1?"":"s"} configurado${data.members.length===1?"":"s"}.`,view:"staff",action:"Configurar equipo"},
  ]}
export function setupProgress(checks){const required=checks.filter(c=>!c.optional),pending=required.filter(c=>!c.done),total=required.length,done=total-pending.length;return{pending,total,done,pct:total?Math.round(done/total*100):100}}
export function shouldShowSetupReminder({progress,seen,view}){return Boolean(progress&&progress.pending.length&&!seen&&view!=="onboarding")}
export const setupReminderKey=(userId,propertyId)=>"hl:pms:setup-reminder:"+userId+":"+propertyId
