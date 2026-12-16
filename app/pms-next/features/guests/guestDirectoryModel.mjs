const day=v=>String(v||"").slice(0,10)
const excluded=r=>r.no_show===true||["cancelada","fusionada","no_show","borrador","presupuesto","tentativa_vencida"].includes(r.estado)
export const normalizeGuest=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim()
const digits=v=>String(v||"").replace(/\D/g,"")
export const guestCountry=g=>String(g.country||g.nationality||"").trim().replace(/\s+/g," ").replace(/^\p{Ll}/u,c=>c.toUpperCase())
export const guestStatusLabel=value=>({active:"Activo",watch:"Atención",restricted:"Restringido"})[value]||"Sin estado"
export function guestStayKind(r,today){
 if(r.no_show||r.estado==="no_show")return"no_show"
 if(excluded(r))return r.estado||"cancelada"
 if(r.estado==="alojado")return"inhouse"
 if(r.estado==="finalizada")return"completed"
 if(day(r.fecha_entrada)>=today)return"upcoming"
 return"pending"
}
export function guestHistory(reservations,id,today,participants=[]){
 const linked=new Set(participants.filter(p=>String(p.guest_profile_id)===String(id)).map(p=>String(p.reservation_id)))
 return reservations.filter(r=>String(r.guest_profile_id)===String(id)||linked.has(String(r.id))).map(r=>({...r,guestRole:String(r.guest_profile_id)===String(id)?"Titular":"Acompañante",stayKind:guestStayKind(r,today)})).sort((a,b)=>day(b.fecha_entrada).localeCompare(day(a.fecha_entrada))||String(b.id).localeCompare(String(a.id),undefined,{numeric:true}))
}
export function guestDirectoryRows(guests,query="",segment=null,order="name",filters={}){
 const q=normalizeGuest(query),phoneDigits=digits(q)
 const {country="",status="",level="",tag="",customStatus="",from="",to=""}=filters
 if(from&&to&&from>to)return []
 return guests.filter(g=>
  !g.merged_into_id&&(!segment||segment.match(g))&&
  (!country||normalizeGuest(guestCountry(g))===normalizeGuest(country))&&(!status||g.status===status)&&(!customStatus||String(g.custom_status_id||"")===customStatus)&&(!level||g.vip_level===level)&&(!tag||(g.tags||[]).includes(tag))&&
  ((!from&&!to)||(g.history||[]).some(r=>["completed","inhouse","upcoming","pending"].includes(r.stayKind)&&(!from||day(r.fecha_salida)>from)&&(!to||day(r.fecha_entrada)<=to)))&&
  (!q||normalizeGuest([g.full_name,g.email,g.phone,g.document_number,g.country,g.nationality,g.dominantChannel,...(g.aliases||[]).flatMap(a=>[a.full_name,a.email,a.phone,a.document_number]),...(g.tags||[]),...(g.history||[]).map(r=>r.numero_reserva||r.id)].join(" ")).includes(q)||(phoneDigits.length>=5&&/^\+?[\d\s()-]+$/.test(q)&&[g.phone,g.document_number,...(g.aliases||[]).flatMap(a=>[a.phone,a.document_number])].some(v=>digits(v).includes(phoneDigits))))
 ).sort((a,b)=>{
 const byName=()=>normalizeGuest(a.full_name).localeCompare(normalizeGuest(b.full_name),"es")||String(a.id).localeCompare(String(b.id))
 return order==="stays"?(Number(b.stays)||0)-(Number(a.stays)||0)||byName():order==="nights"?(Number(b.nights)||0)-(Number(a.nights)||0)||byName():order==="last"?day(b.lastStay).localeCompare(day(a.lastStay))||byName():order==="next"?(day(a.nextStay)||"9999").localeCompare(day(b.nextStay)||"9999")||byName():byName()
 })
}
export const guestNights=(from,to)=>{const a=Date.parse(day(from)),b=Date.parse(day(to));return Number.isFinite(a)&&Number.isFinite(b)?Math.max(0,Math.round((b-a)/86400000)):0}
export function guestProfileStats(profile,history){
 const stats={stays:0,nights:0,completed:0,cancellations:0,noShows:0,spentByCurrency:{},lastStay:null,nextStay:null,currentStay:null,firstStay:null,channelCounts:{},dominantChannel:"",lastChannel:"",otaStays:0,bookingStays:0,directStays:0}
 for(const r of history){
  const kind=r.stayKind,start=day(r.fecha_entrada),end=day(r.checkout_real_at)||day(r.fecha_salida)
  if(kind==="cancelada"){stats.cancellations++;continue}
  if(kind==="no_show"){stats.noShows++;continue}
  if(kind==="upcoming"){if(start&&(!stats.nextStay||start<stats.nextStay))stats.nextStay=start;continue}
  if(kind!=="inhouse"&&kind!=="completed")continue
  stats.stays++
  if(start&&(!stats.firstStay||start<stats.firstStay))stats.firstStay=start
  const channel=String(r.canal_reserva||"").trim()||"Sin canal"
  stats.channelCounts[channel]=(stats.channelCounts[channel]||0)+1
  const isOta=/(booking(?:\.com)?|airbnb|expedia|despegar|agoda|hotels\.com|hostelworld|vrbo|trivago|almundo)/i.test(channel)
  if(isOta)stats.otaStays++;else stats.directStays++
  if(/booking(?:\.com)?/i.test(channel))stats.bookingStays++
  if(kind==="inhouse"){if(!stats.currentStay||start>stats.currentStay.checkIn)stats.currentStay={reservationId:r.id,checkIn:start,checkOut:end,channel};continue}
  stats.completed++
  stats.nights+=guestNights(start,end)
  // Reservation value, not actual money received; do not attribute a booking's value to accompanying guests.
  const currency=String(r.moneda||"").toUpperCase(),amount=Number(r.precio_total)
  if(r.guestRole==="Titular"&&/^[A-Z]{3}$/.test(currency)&&Number.isFinite(amount))stats.spentByCurrency[currency]=(stats.spentByCurrency[currency]||0)+amount
  if(end&&(!stats.lastStay||end>stats.lastStay)){stats.lastStay=end;stats.lastChannel=channel}
 }
 stats.dominantChannel=Object.entries(stats.channelCounts).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0]?.[0]||""
 return stats
}
export function projectGuestProfiles(profiles,reservations,participants,today){
 const byId=new Map(profiles.map(p=>[String(p.id),p]))
 const root=id=>{let key=String(id||""),seen=new Set();while(key&&byId.has(key)){if(seen.has(key))return null;seen.add(key);const p=byId.get(key);if(!p.merged_into_id)return key;key=String(p.merged_into_id)}return null}
 const aliases=new Map()
 for(const p of profiles){if(!p.merged_into_id)continue;const key=root(p.id);if(!key)continue;if(!aliases.has(key))aliases.set(key,[]);aliases.get(key).push({id:p.id,full_name:p.full_name,email:p.email,phone:p.phone,document_number:p.document_number})}
 const linkedReservations=reservations.map(r=>({...r,guest_profile_id:root(r.guest_profile_id)||null}))
 const linkedParticipants=participants.map(p=>({...p,guest_profile_id:root(p.guest_profile_id)||null}))
 const byReservation=new Map(linkedReservations.map(r=>[String(r.id),r])),byGuest=new Map(),participantMap=new Map()
 const add=(id,r)=>{if(!id||!r)return;const key=String(id);if(!byGuest.has(key))byGuest.set(key,new Map());byGuest.get(key).set(String(r.id),r)}
 for(const r of linkedReservations)add(r.guest_profile_id,r)
 for(const p of linkedParticipants){if(!p.guest_profile_id)continue;add(p.guest_profile_id,byReservation.get(String(p.reservation_id)));const k=String(p.guest_profile_id);if(!participantMap.has(k))participantMap.set(k,[]);participantMap.get(k).push(p)}
 return profiles.filter(p=>!p.merged_into_id).map(p=>{
  const history=guestHistory([...(byGuest.get(String(p.id))?.values()||[])],p.id,today,participantMap.get(String(p.id))||[])
  return {...p,...guestProfileStats(p,history),history,aliases:aliases.get(String(p.id))||[]}
 })
}
export function reviewedIdentity(a,b){
 const clean=v=>String(v||"").trim().toLowerCase(),eq=(x,y)=>!!x&&x===y
 const docA=clean(a?.document_number),docB=clean(b?.document_number)
 const doc=docA.length>=5&&eq(docA,docB)&&clean(a?.document_type)===clean(b?.document_type)
 const birth=eq(day(a?.birth_date),day(b?.birth_date))
 const email=eq(clean(a?.email),clean(b?.email))
 const phone=digits(a?.phone).length>=7&&eq(digits(a?.phone),digits(b?.phone))
 const name=eq(clean(a?.full_name),clean(b?.full_name))
 const conflict=!!(docA&&docB&&!doc||a?.birth_date&&b?.birth_date&&!birth)
 return {eligible:!conflict&&(doc||name&&(birth||email||phone)),conflict}
}
// Exact signals only. Shared email/telephone and similar names are never proof of identity.
export function duplicateSignals(a,b){
 if(!a||!b||a.id===b.id||a.merged_into_id||b.merged_into_id)return []
 const eq=(x,y)=>Boolean(x&&y&&x===y)
 const result=[]
 if(eq(digits(a.document_number),digits(b.document_number))&&digits(a.document_number).length>=5)result.push("Documento")
 if(eq(normalizeGuest(a.email),normalizeGuest(b.email)))result.push("Correo")
 if(eq(digits(a.phone),digits(b.phone))&&digits(a.phone).length>=7)result.push("Teléfono")
 if(eq(normalizeGuest(a.full_name),normalizeGuest(b.full_name))&&eq(day(a.birth_date),day(b.birth_date)))result.push("Nombre y nacimiento")
 return result
}
export function guestDuplicateCandidates(profile,profiles){
 return profiles.map(other=>({profile:other,signals:duplicateSignals(profile,other)})).filter(x=>x.signals.length).sort((a,b)=>b.signals.length-a.signals.length)
}
