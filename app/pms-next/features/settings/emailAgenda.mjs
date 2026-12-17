import {normalizeGuestEmails,renderGuestEmail} from "../../core/guestEmails.mjs"
export function dayOf(instant,zone){
 if(!instant)return ""
 try{return new Intl.DateTimeFormat("sv-SE",{timeZone:zone||"America/Argentina/Buenos_Aires"}).format(new Date(instant))}
 catch{return new Date(instant).toISOString().slice(0,10)}
}
export function shift(day,n){
 return new Date(Date.parse(day+"T12:00:00Z")+n*86400000).toISOString().slice(0,10)
}
export function forecast(rows,day,zone,settings,hotel){
 const cfg=normalizeGuestEmails(settings),items=[]
 for(const r of rows){
  if(r.merged_into_id||r.no_show||!/^\S+@\S+\.\S+$/.test(r.email_huesped||""))continue
  const add=kind=>{
    if(!cfg.templates[kind]?.enabled)return
    const preview=renderGuestEmail(kind,cfg,{hotel,guest:r.nombre_huesped,reservation:r.numero_reserva||r.id,arrival:r.fecha_entrada,departure:r.fecha_salida,total:[r.moneda,r.precio_total].filter(v=>v!=null).join(" ")})
    items.push({...preview,kind,id:r.id,number:r.numero_reserva||r.id})
  }
  if(r.estado==="confirmada"&&r.fecha_entrada===shift(day,1))add("arrival")
  if(r.estado==="finalizada"&&dayOf(r.checkout_real_at,zone)===shift(day,-1))add("thanks")
 }
 return items
}
