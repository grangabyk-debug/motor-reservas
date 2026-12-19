export const tones={friendly:"Amigable",professional:"Profesional",empathetic:"Empático",concise:"Conciso",cheerful:"Alegre"}
export const channels={chat:"Chat en vivo",portal:"Portal del huésped",sms:"SMS",whatsapp:"WhatsApp",email:"Correo",telegram:"Telegram",airbnb:"Airbnb",booking:"Booking.com",expedia:"Expedia"}
export const modes={off:"Apagado",suggest:"Sugerir",auto:"Automático"}
export const sections=["Hotel","Llegada y salida","Servicios","Habitaciones","Reservas","Ubicación","Otros"]
export const priorities={normal:"Normal",high:"Alta",urgent:"Urgente"}
export const ruleGroups=["Mantenimiento","Servicios","Reclamos","Información","Otros"]
export function initial(state,hotel){
  return state.draft||{name:"OlivIA",tone:"friendly",welcome:"¡Hola! Soy {{agente}} de "+hotel+". ¿En qué te puedo ayudar?",instructions:"",
    channels:{...Object.fromEntries(Object.keys(channels).map(c=>[c,"off"])),portal:state.mode},
    rules:state.rules||[],sources:[],faqs:[]}
}
export const clean=v=>String(v||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim()
const norm=v=>clean(v).replace(/\bcheck ?in\b/g,"ingreso").replace(/\bcheck ?out\b/g,"salida")
const words=v=>[...new Set(norm(v).split(" ").filter(w=>w.length>=3&&!"que como los las por del hay tienen tiene hora horario donde cuando puedo para hotel acepta esta estan son cual hacen".split(" ").includes(w)))]
export function answerFor(list,text,tone){
  if(!clean(text))return null
  const exact=list.filter(f=>norm(f.question)===norm(text))
  const tokens=words(text)
  const matches=exact.length?exact:list.filter(f=>{
    const w=words(f.question)
    return w.length>0&&w.every(term=>tokens.includes(term))&&tokens.length<=w.length+2
  })
  if(matches.length!==1)return null
  const f=matches[0],lead={friendly:"¡Hola! ",professional:"Buen día. ",empathetic:"Gracias por consultarnos. ",concise:"",cheerful:"¡Qué bueno que nos escribas! "}
  return {name:f.question,suggestion:(lead[tone]||"")+f.answer}
}
export const approved=d=>d.faqs.filter(f=>f.active&&f.answer.trim()&&(!f.source||f.source==="pms"||d.sources.some(s=>s.id===f.source&&!s.private)))
export function simulate(d,text){
  const r=d.rules.find(r=>r.enabled&&r.terms.some(t=>t.trim().length>=3&&text.toLowerCase().includes(t.trim().toLowerCase())))
  if(r)return {name:r.name,reply:r.reply,kind:"Flujo",ticket:r.ticket?priorities[r.priority]:""}
  const hit=answerFor(approved(d),text,d.tone)
  if(hit)return {name:hit.name,reply:hit.suggestion,kind:"Pregunta frecuente"}
  return {kind:"Revisión humana",reply:"Sin respuesta aprobada. La consulta quedaría para recepción."}
}
export function candidates(d,facts={}){
  const rows=[],seen=new Set(d.faqs.filter(f=>f.answer.trim()).map(f=>norm(f.question)))
  function add(group,question,answer,source="pms"){
    if(!answer||answer.length>1500||question.length>200||question.length<3||seen.has(norm(question)))return
    seen.add(norm(question));rows.push({group,question,answer,source,active:true})
  }
  const time=t=>/^([01]\d|2[0-3]):[0-5]\d(:\d\d)?$/.test(t||"")?t.slice(0,5):""
  if(time(facts.checkin))add("Llegada y salida","¿A qué hora es el check-in?","El horario de ingreso es a las "+time(facts.checkin)+".")
  if(time(facts.checkout))add("Llegada y salida","¿A qué hora es el check-out?","El horario de salida es a las "+time(facts.checkout)+".")
  if(facts.city?.trim())add("Ubicación","¿En qué ciudad están?","Estamos en "+facts.city.trim()+".")
  for(const s of d.sources){
    if(s.private)continue
    for(const line of s.body.split(/\r?\n/)){
      const m=line.trim().match(/^(.{2,199}\?)\s+(.+)$/)
      if(m)add("Hotel",m[1].trim(),m[2].trim(),s.id)
    }
  }
  return rows
}
export function accept(list,rows,id){
  const out=[...list]
  for(const f of rows){
    const at=out.findIndex(q=>norm(q.question)===norm(f.question))
    if(at<0&&out.length<100)out.push({...f,id:id()})
    else if(at>=0&&!out[at].answer.trim())out[at]={...f,id:out[at].id,group:out[at].group}
  }
  return out
}
export function replaceSource(d,id,value){
  const sources=d.sources.filter(s=>s.id!==id)
  if(value)sources.unshift(value)
  return {sources,faqs:d.faqs.filter(f=>f.source!==id)}
}
export function validUrl(s){
  try{const u=new URL(s);return s.startsWith("https://")&&!u.username&&!u.password&&!u.search&&!u.hash&&!/\s/.test(s)}catch{return false}
}
export function move(list,i,step){
  const j=i+step
  if(i<0||i>=list.length||j<0||j>=list.length)return list
  const next=[...list];next.splice(j,0,...next.splice(i,1));return next
}
export function ruleIssue(r){
  if(!r.name.trim()||!r.reply.trim())return "Completá el nombre y la respuesta del flujo."
  if(r.terms.length<1||r.terms.length>12||r.terms.some(t=>t.trim().length<3||t.trim().length>90))return "Ingresá de 1 a 12 frases de 3 a 90 caracteres cada una."
  return ""
}
export function issue(d){
  if(!d.name.trim())return "Ingresá el nombre del agente."
  if(new TextEncoder().encode(JSON.stringify(d)).length>150000)return "El borrador supera 150 KB. Acortá el contenido de las fuentes."
  return d.rules.map(ruleIssue).find(Boolean)||""
}
