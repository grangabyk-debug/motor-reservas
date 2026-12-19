import {normalizeGuestEmails,renderGuestEmail} from "../../core/guestEmails.mjs"
export function dayOf(instant,zone){
 if(!instant||!Number.isFinite(+new Date(instant)))return ""
 try{return new Intl.DateTimeFormat("sv-SE",{timeZone:zone||"America/Argentina/Buenos_Aires"}).format(new Date(instant))}
 catch{return new Date(instant).toISOString().slice(0,10)}
}
function timeOf(instant,zone){
 try{return new Intl.DateTimeFormat("es-AR",{timeZone:zone||"America/Argentina/Buenos_Aires",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(instant))}
 catch{return "—"}
}
export function shift(day,n){
 return new Date(Date.parse(day+"T12:00:00Z")+n*86400000).toISOString().slice(0,10)
}
export function timing(t,schedule){
 const n=schedule[t.id+"Days"]
 return n?n+(n===1?" día ":" días ")+(t.id==="arrival"?"antes del ingreso":"después de la salida")+" · "+schedule[t.id+"Time"]:t.timing
}
const localDate=s=>s?.split("-").reverse().join("/")
export function forecast(rows,day,zone,settings,hotel,events=[]){
 const cfg=normalizeGuestEmails(settings),items=[],seen=new Set()
 const {arrivalDays,thanksDays,arrivalTime,thanksTime,enabled}=cfg.schedule
 const refs=new Map()
 if(enabled)for(const e of events){
  if(dayOf(e.at,zone)!==day)continue
  const id=String(e.id)
  if(!refs.has(id))refs.set(id,[])
  refs.get(id).push(e)
 }
 for(const r of rows){
  if(r.merged_into_id||r.no_show||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email_huesped||""))continue
  const add=(kind,time,key)=>{
    const uid=[r.id,kind,key].join("/")
    if(!cfg.templates[kind]?.enabled||seen.has(uid))return
    seen.add(uid)
    const preview=renderGuestEmail(kind,cfg,{hotel,guest:r.nombre_huesped,reservation:r.numero_reserva||r.id,arrival:localDate(r.fecha_entrada),departure:localDate(r.fecha_salida),total:[r.moneda,r.precio_total].filter(v=>v!=null).join(" ")})
    items.push({...preview,kind,time,uid,id:r.id,number:r.numero_reserva||r.id})
  }
  if(r.estado==="confirmada"&&r.fecha_entrada===shift(day,arrivalDays))add("arrival",arrivalTime,day)
  if(r.estado==="finalizada"&&dayOf(r.checkout_real_at,zone)===shift(day,-thanksDays))add("thanks",thanksTime,day)
  for(const e of refs.get(String(r.id))||[]){
    if((r.estado==="cancelada")!==(e.kind==="cancelled"))continue
    if(e.kind==="pending"&&r.estado!=="pendiente")continue
    if(e.kind==="confirmation"&&!["confirmada","alojado"].includes(r.estado))continue
    add(e.kind,timeOf(e.at,zone),e.key)
  }
 }
 return items.sort((a,b)=>a.time.localeCompare(b.time))
}
