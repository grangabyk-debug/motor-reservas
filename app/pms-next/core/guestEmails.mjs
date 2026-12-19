import{normalizeGuestContact}from"../../../lib/transactionalEmail/guestContact.mjs"
import{normalizeHotelIdentity}from"../../../lib/transactionalEmail/hotelIdentity.mjs"
export const GUEST_EMAIL_TYPES=Object.freeze([
 {id:"pending",title:"Solicitud pendiente",timing:"Al recibir una solicitud sin confirmar",subject:"Recibimos tu solicitud en {{hotel}}",body:"Hola {{guest}},\n\nRecibimos tu solicitud {{reservation}} para el período {{arrival}} a {{departure}}. Todavía está pendiente de confirmación."},
 {id:"modified",title:"Modificación de reserva",timing:"Al cambiar la estadía",subject:"Cambios en la reserva {{reservation}}",body:"Hola {{guest}},\n\nEstos son los datos actualizados de tu estadía en {{hotel}}. Entrada {{arrival}}, salida {{departure}}. Total {{total}}.\n{{conditions}}"},
 {id:"cancelled",title:"Cancelación",timing:"Al cancelar la reserva",subject:"Cancelación de la reserva {{reservation}}",body:"Hola {{guest}},\n\nLa reserva {{reservation}} en {{hotel}} fue cancelada. Para cualquier consulta sobre las condiciones, respondé este correo."},
 {id:"payment",title:"Pago registrado",timing:"Al confirmar un pago",subject:"Registramos un pago en {{hotel}}",body:"Hola {{guest}},\n\nRegistramos un pago para la reserva {{reservation}}. Si necesitás el detalle de tu cuenta, podés solicitarlo a recepción."},
 {id:"confirmation",title:"Confirmación de reserva",timing:"Al confirmar una nueva reserva",subject:"Tu reserva en {{hotel}} está confirmada",body:"Hola {{guest}},\n\nConfirmamos tu reserva {{reservation}} en {{hotel}}.\nEntrada: {{arrival}}\nSalida: {{departure}}\nTotal: {{total}}\n{{conditions}}\n\n¡Te esperamos!"},
 {id:"arrival",title:"Recordatorio de llegada",timing:"El día anterior al check-in",subject:"Te esperamos el {{arrival}} en {{hotel}}",body:"Hola {{guest}},\n\nTe esperamos en {{hotel}}.\nReserva: {{reservation}}\nEntrada: {{arrival}}\nHorario de check-in: {{checkin}}\n{{address}}\n\n¡Buen viaje!"},
 {id:"thanks",title:"Agradecimiento después de la estadía",timing:"El día posterior al check-out",subject:"Gracias por visitarnos en {{hotel}}",body:"Hola {{guest}},\n\nGracias por elegir {{hotel}}. Esperamos que hayas disfrutado tu estadía.\n{{review}}\n\n¡Hasta pronto!"}
])
export const GUEST_EMAIL_FIELDS=Object.freeze(["hotel","guest","reservation","arrival","departure","total","conditions","checkin","address","review"])
const clip=(v,n)=>String(v??"").trim().slice(0,n)
export function normalizeSchedule(value={}){
 const days=n=>Number.isInteger(Number(n))&&Number(n)>=1&&Number(n)<=30?Number(n):1
 const clock=(time,fallback)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(String(time))?String(time):fallback
 return {enabled:value?.enabled===true,arrivalDays:days(value?.arrivalDays),thanksDays:days(value?.thanksDays),
  arrivalTime:clock(value?.arrivalTime,"10:00"),thanksTime:clock(value?.thanksTime,"11:00")}
}
export function normalizeGuestEmails(value={}){
 const templates={}
 for(const t of GUEST_EMAIL_TYPES){const input=value.templates?.[t.id]||{};templates[t.id]={enabled:input.enabled===true,subject:clip(input.subject,180)||t.subject,body:clip(input.body,2500)||t.body}}
 const review=clip(value.review_url,500);let review_url=""
 try{const u=new URL(review);if(u.protocol==="https:"&&!u.username&&!u.password)review_url=u.href}catch{}
 return {templates,schedule:normalizeSchedule(value.schedule),identity:normalizeHotelIdentity(value.identity),contact:normalizeGuestContact(value.contact),review_url,address:clip(value.address,300),checkin:clip(value.checkin,60),updated_at:value.updated_at||null}
}
export function renderGuestEmail(type,settings,context={}){
 const cfg=normalizeGuestEmails(settings),template=cfg.templates[type];if(!template)throw Error("Tipo de correo inválido")
 const values={hotel:context.hotel||"Hotel",guest:context.guest||"Huésped",reservation:context.reservation||"—",arrival:context.arrival||"—",departure:context.departure||"—",total:context.total||"—",conditions:context.conditions||"Consultá las condiciones con el hotel.",checkin:cfg.checkin||context.checkin||"Consultar con el hotel",address:cfg.address?("Dirección: "+cfg.address):"",review:cfg.review_url?("Si querés compartir tu experiencia, podés dejar una reseña: "+cfg.review_url):""}
 const replace=s=>s.replace(/\{\{([a-z_]+)\}\}/g,(m,k)=>Object.prototype.hasOwnProperty.call(values,k)?String(values[k]):m)
 return{subject:replace(template.subject).replace(/[\r\n]+/g," "),text:replace(template.body),enabled:template.enabled}
}
export function nextEmailKinds({reservation,settings,today,activationDate}){
 if(!reservation||!today||!activationDate||today<activationDate||reservation.merged_into_id||reservation.no_show||!/^\S+@\S+\.\S+$/.test(String(reservation.email_huesped||"")))return[]
 const cfg=normalizeGuestEmails(settings),result=[],days=(a,b)=>Math.round((Date.parse(a+"T00:00:00Z")-Date.parse(b+"T00:00:00Z"))/86400000),created=String(reservation.created_at||"").slice(0,10),checkout=String(reservation.checkout_real_at||"").slice(0,10)
 if(cfg.templates.confirmation.enabled&&reservation.estado==="confirmada"&&created>=activationDate&&created===today&&reservation.canal_reserva!=="Motor web")result.push("confirmation")
 if(cfg.templates.arrival.enabled&&reservation.estado==="confirmada"&&days(reservation.fecha_entrada,today)===cfg.schedule.arrivalDays)result.push("arrival")
 if(cfg.templates.thanks.enabled&&reservation.estado==="finalizada"&&checkout>=activationDate&&days(today,checkout)===cfg.schedule.thanksDays)result.push("thanks")
 return result
}
