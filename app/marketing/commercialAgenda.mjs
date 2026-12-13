export const AGENDA_ZONE="America/Argentina/Buenos_Aires"
export const AGENDA=Object.freeze({minimumHours:48,maximumDays:30,bufferMinutes:60,maximumDaily:5,starts:Object.freeze(["09:00","11:00","13:00","15:00","17:00"])})
export const MEETING_TYPES=Object.freeze({
 pms:Object.freeze({label:"Demostración del PMS",minutes:30}),
 diagnostico:Object.freeze({label:"Diagnóstico inicial · Impulso Hotelero",minutes:60}),
 asesoria:Object.freeze({label:"Asesoramiento hotelero",minutes:45}),
 gerenciamiento:Object.freeze({label:"Gerenciamiento remoto",minutes:60}),
 ambos:Object.freeze({label:"Solución integral · PMS + Impulso Hotelero",minutes:60})
})
export function meetingType(interest,service){if(interest==="pms"||interest==="ambos")return interest;if(interest==="gestion")return ["diagnostico","asesoria","gerenciamiento"].includes(service)?service:"diagnostico";return null}
export const argentinaDay=(date=new Date())=>new Intl.DateTimeFormat("en-CA",{timeZone:AGENDA_ZONE,year:"numeric",month:"2-digit",day:"2-digit"}).format(date)
export function shiftAgendaDay(day,n){const d=new Date(day+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
export function agendaDateValid(day){if(typeof day!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;const d=new Date(day+"T12:00:00Z");return Number.isFinite(+d)&&d.toISOString().slice(0,10)===day}
export function agendaBounds(now=new Date()){return {min:argentinaDay(new Date(+now+AGENDA.minimumHours*3600000)),max:shiftAgendaDay(argentinaDay(now),AGENDA.maximumDays)}}
export function validConsultation(day,time,now=new Date()){if(!agendaDateValid(day)||!AGENDA.starts.includes(time))return false;const t=new Date(day+"T"+time+":00-03:00"),{max}=agendaBounds(now);return +t>=+now+AGENDA.minimumHours*3600000&&day<=max&&![0,6].includes(new Date(day+"T12:00:00Z").getUTCDay())}
export function meetingWindow(day,time,type){if(!agendaDateValid(day)||!AGENDA.starts.includes(time)||!Object.hasOwn(MEETING_TYPES,type))return null;const start=new Date(day+"T"+time+":00-03:00"),end=new Date(+start+MEETING_TYPES[type].minutes*60000);return {start:start.toISOString(),end:end.toISOString()}}
export function availableStarts(day,type,{now=new Date(),busy=[],blocked=[],bookedCount=0}={}){if(!Object.hasOwn(MEETING_TYPES,type)||blocked.includes(day)||bookedCount>=AGENDA.maximumDaily)return[];return AGENDA.starts.filter(time=>{if(!validConsultation(day,time,now))return false;const w=meetingWindow(day,time,type),start=Date.parse(w.start)-AGENDA.bufferMinutes*60000,end=Date.parse(w.end)+AGENDA.bufferMinutes*60000;return !busy.some(b=>{const a=Date.parse(b?.start),z=Date.parse(b?.end);return !Number.isFinite(a)||!Number.isFinite(z)||z<=a||a<end&&z>start})})}
export function meetingNote(type){return "Reunión solicitada · "+MEETING_TYPES[type].label+" · "+MEETING_TYPES[type].minutes+" min · pendiente de confirmación"}
