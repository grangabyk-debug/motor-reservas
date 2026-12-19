export const steps=["Configuración","Diseño","Segmentos","Programación","Confirmación"]
export const events={before:"Antes del check-in",checkin:"En el check-in",beforeOut:"Antes del check-out",checkout:"En el check-out",after:"Después del check-out",birthday:"Cumpleaños",anniversary:"Aniversario de estadía",enter:"Ingreso al segmento",signup:"Solicitud de suscripción"}
export const offsets=["before","beforeOut","after","birthday","anniversary"]
export const segments={
  all:["Todos los huéspedes","Perfiles del alojamiento"],
  repeat:["Recurrentes","Dos o más estadías"],
  loyal:["Muy frecuentes","Tres o más estadías"],
  vip:["VIP y Signature","Nivel de fidelidad prioritario"],
  birthday:["Cumpleaños","Desde hoy hasta los próximos 30 días"],
  upcoming:["Próxima estadía","Con una reserva futura"],
  inhouse:["Alojados","Con check-in registrado"],
  dormant:["Para reactivar","Sin volver hace 180 días y sin nueva reserva"],
  ota_repeat:["Recurrentes por OTA","Dos o más estadías por agencias en línea"],
  checkout_yesterday:["Salida reciente","Hicieron check-out ayer y ya no están alojados"]
}
export const kinds={
  offer:["Ofertas de habitaciones","Presentá una tarifa especial o un paquete.","tag","all"],
  event:["Eventos y anuncios","Compartí las próximas actividades del hotel.","speaker","all"],
  news:["Boletín","Reuní novedades y recomendaciones del destino.","mail","all"],
  miss:["Te extrañamos","Invitá a volver a quienes no te visitan hace tiempo.","heart","dormant"],
  other:["Otra campaña","Empezá con un correo personalizado.","file","all"],
  arrival:["Antes de la llegada","Ofrecé servicios para la próxima estadía.","case","upcoming","before","3"],
  welcome:["Bienvenida","Recibí al huésped al hacer el check-in.","bell","inhouse","checkin"],
  qualified:["Ingreso al segmento","Reconocé a quienes cumplen una condición.","award","loyal","enter"],
  return:["Te extrañamos","Invitá a volver después de la salida.","heart","all","after","90"],
  ota:["Recuperación de OTA","Promové la próxima reserva directa.","mail","ota_repeat","after","7"],
  birthday:["Cumpleaños","Prepará un saludo o beneficio personal.","cake","birthday","birthday","0"],
  optin:["Doble confirmación","Diseñá el pedido de confirmación de suscripción.","eye","all","signup"]
}
export const automated=k=>Boolean(kinds[k]?.[4])
export const createCampaign=(type,hotel,sender="")=>({
  type,name:"",subject:"",preview:"",sender,from:hotel||"",theme:"navy",method:"",blocks:[],
  segment:kinds[type][3],refine:"all",exclude:false,timing:automated(type)?"event":"now",
  date:"",time:"09:00",event:kinds[type][4]||"before",offset:kinds[type][5]||"0",link:""
})
export const rules=d=>({segment:d.segment,refine:d.refine,exclude:d.exclude})
export const design=d=>({method:d.method,theme:d.theme,blocks:d.blocks})
export const audienceTitle=d=>[segments[d.segment]?.[0],d.refine!=="all"&&segments[d.refine]?.[0],d.exclude&&"Sin próximas estadías"].filter(Boolean).join(" · ")
export function audience(stats,d){
  const item=stats?.[d.segment+"|"+d.refine]||{}
  const {total=0,invalid=0,blocked=0,missing=0,duplicates=0,future=0,eligible=0}=item
  return {total,invalid,blocked,missing,duplicates,future:d.exclude?future:0,eligible:Math.max(0,eligible-(d.exclude?future:0))}
}
export function schedule(d){
  if(d.timing==="now")return "Inmediata · simulación"
  if(d.timing==="date")return d.date?d.date.split("-").reverse().join("/")+" · "+d.time:"Fecha pendiente"
  const n=Number(d.offset),unit=n===1?"día":"días",evt=events[d.event]
  if(!offsets.includes(d.event)||!n)return evt+" · "+d.time
  return (["birthday","anniversary"].includes(d.event)?n+" "+unit+" antes del "+evt.toLowerCase():n+" "+unit+" "+evt.toLowerCase())+" · "+d.time
}
export function safeLink(raw){
  try{const u=new URL(raw);return u.protocol==="https:"&&!u.username&&!u.password}catch{return false}
}
export function personalize(value,hotel,guest="Alex"){
  return String(value||"").replace(/\{\{(nombre|hotel)\}\}/g,(_,id)=>id==="nombre"?guest:hotel)
}
export function issues(d,today){
  const errors=Array(5).fill("")
  if(!d.name.trim()||!d.subject.trim()||!d.from.trim())errors[0]="Completá nombre, asunto y remitente."
  else if(!/^[^@\s,;<>]+@[^@\s,;<>]+\.[a-z]{2,}$/i.test(d.sender.trim()))errors[0]="Indicá un correo de remitente válido."
  else if(d.type==="optin"&&!safeLink(d.link))errors[0]="Ingresá un enlace HTTPS de confirmación."
  if(!d.method||!d.blocks.some(b=>["title","text","html"].includes(b.kind)&&b.text.replace(/<[^>]*>/g,"").trim()))errors[1]="Agregá contenido al correo."
  if(d.blocks.some(b=>["image","button"].includes(b.kind)&&(!safeLink(b.url)||!b.text.trim())))errors[1]="Completá cada botón e imagen con su texto y un enlace HTTPS."
  if(!segments[d.segment]||!segments[d.refine])errors[2]="Elegí un segmento."
  if(d.timing==="date"&&(!d.date||d.date<today))errors[3]="Elegí una fecha actual o futura."
  if(d.timing==="event"&&offsets.includes(d.event)&&(!/^\d{1,3}$/.test(d.offset)||+d.offset>365))errors[3]="Indicá entre 0 y 365 días."
  if(d.type==="ota"&&(d.event!=="after"||Number(d.offset)>30))errors[3]="Elegí hasta 30 días después del check-out."
  if(d.timing!=="now"&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(d.time))errors[3]="Completá la hora local."
  return errors
}
export function reorder(items,from,to){
  if(from<0||to<0||from>=items.length||to>=items.length||from===to)return items
  const next=[...items];next.splice(to,0,...next.splice(from,1));return next
}
export const gallery=[
 ["Escapada","navy","Un descanso a tu medida","Tomate unos días para vos. Consultanos por las opciones de alojamiento para tu próxima escapada."],
 ["Naturaleza","forest","Una pausa al aire libre","Descubrí los senderos de la zona y disfrutá de la tranquilidad de una mañana sin apuro."],
 ["Fin de semana","clay","Tu próximo fin de semana","Tenemos ideas para que aproveches cada día. Contanos cuándo te gustaría venir."],
 ["Bienvenida","blue","Te esperamos en {{hotel}}","Falta poco para tu llegada. Si necesitás ayuda para organizar el viaje, escribinos."],
 ["Novedades","wine","Todo lo que pasa en {{hotel}}","Te compartimos las próximas actividades y nuestros rincones favoritos del destino."],
 ["Cumpleaños","amber","¡Feliz cumpleaños, {{nombre}}!","Todo el equipo de {{hotel}} te desea un gran día. Nos encantaría que lo celebres con nosotros."],
 ["Volvé a visitarnos","aqua","Hace tiempo que no nos vemos","Nos gustaría volver a recibirte. Escribinos para conocer las fechas disponibles."],
 ["Gracias","night","Gracias por elegirnos","Esperamos que hayas disfrutado de tu estadía. Nos encantaría conocer tu opinión."]
].map(([name,theme,title,text])=>({name,theme,method:"blocks",blocks:[{kind:"title",text:title},{kind:"text",text},{kind:"line",text:""},{kind:"text",text:"El equipo de {{hotel}}"}]}))
export const tones={navy:"#173557",forest:"#1f5a49",clay:"#9d4e39",blue:"#305f9b",wine:"#873954",amber:"#875717",aqua:"#056f73",night:"#363356"}
export const cleanSearch=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim()
