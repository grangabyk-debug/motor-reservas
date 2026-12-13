import{agendaBounds,AGENDA,validConsultation,agendaDateValid}from"./commercialAgenda.mjs";
export function requestIntent({mode,consultation,interest}={}){return consultation==="1"||mode==="reunion"?"meeting":mode==="contacto"||interest==="gestion"?"contact":"access"}
export function calendarMonth(day){return agendaDateValid(day)?day.slice(0,7):null}
export function shiftMonth(month,n){if(!/^\d{4}-\d{2}$/.test(month))return null;const d=new Date(month+"-01T12:00:00Z");d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,7)}
export function calendarDays(month,now=new Date()){if(!/^\d{4}-\d{2}$/.test(month)||!agendaDateValid(month+"-01"))return[];const first=new Date(month+"-01T12:00:00Z"),offset=(first.getUTCDay()+6)%7,last=new Date(first.getTime());last.setUTCMonth(last.getUTCMonth()+1);last.setUTCDate(0);return [...Array(offset).fill(null),...Array.from({length:last.getUTCDate()},(_,i)=>{const day=month+"-"+String(i+1).padStart(2,"0");return{day,label:i+1,enabled:AGENDA.starts.some(time=>validConsultation(day,time,now))}})]}
export const calendarLimits=now=>{const b=agendaBounds(now);return{first:b.min.slice(0,7),last:b.max.slice(0,7)}};
export const intentLabel=intent=>intent==="access"?"Solicitud de acceso al PMS":intent==="meeting"?"Solicitud de reunión":"Consulta comercial";
export function leadIntent(row){if(row?.consultation_at)return"meeting";const first=String(row?.notes||"").split("\n")[0];if(first==="Solicitud de acceso al PMS")return"access";if(first==="Consulta comercial")return"contact";return row?.interest==="gestion"?"contact":"legacy"}
