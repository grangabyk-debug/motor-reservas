"use client"
import {useEffect,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import {createBookingLink,linkPlans,stayLimits,calendarDate} from "../../../../lib/directBookingLinks.mjs"
import {datePlus,rangeNights} from "../../../../lib/publicBookingCalendar.mjs"
import s from "./directBookingLinks.module.css"

const empty={room:"",rate:"",checkIn:"",checkOut:"",adults:2,kids:0,code:""}
const format=d=>calendarDate(d)?new Intl.DateTimeFormat("es-AR",{day:"numeric",month:"short",timeZone:"UTC"}).format(new Date(d+"T12:00:00Z")):"—"
const optionList=(min,max)=>Array.from({length:max-min+1},(_,i)=><option key={i} value={min+i}>{min+i}</option>)
function SymbolIcon({name}){
 const paths={
  link:"M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7 M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  copy:"M9 9h12v12H9z M15 5V3H3v12h2",
  eye:"M2 12Q12 -3 22 12Q12 27 2 12 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  code:"M7 7l-5 5 5 5 M17 7l5 5-5 5 M14 4l-4 16",
  reset:"M3 11a9 9 0 1 1 2 7 M3 5v6h6",
 }
 return <svg width="17" height="17" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>
}

export default function DirectBookingLinks({propertyId,engine,inventory,url,preview,setup}){
 const [form,setForm]=useState(()=>{
  const query=new URLSearchParams(typeof window!=="undefined"?window.location.search:"")
  const selected=query.get("direct_tab")==="links"?query.get("plan"):""
  return selected?{...empty,rate:selected}:empty
 }),[plans,setPlans]=useState([]),[loading,setLoading]=useState(true)
 const [retry,setRetry]=useState(0),[failed,setFailed]=useState(false),[feedback,report]=useState(null)
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())
 useEffect(()=>{
  if(!url)return
  let active=true
  setLoading(true);setFailed(false);setPlans([])
  supabase.from("hotel_direct_rate_plans")
   .select("id,public_name,active,room_type,valid_from,valid_to,min_nights,max_nights,min_advance,max_advance,closed_dates,promo_code")
   .eq("property_id",propertyId).eq("active",true).gte("valid_to",today).order("public_name").limit(501)
   .then(({data,error})=>{
    if(!active)return
    if(error||!data||data.length>500)throw Error()
    setPlans(data)
   }).catch(()=>{if(active)setFailed(true)}).finally(()=>{if(active)setLoading(false)})
  return ()=>{active=false}
 },[propertyId,today,url,retry])
 if(!url)return <div className={s.panel}><h3>Enlaces personalizados</h3><p>Guardá la identidad del hotel para obtener su dirección de reservas. Podés dejar el motor pausado.</p><button type="button" onClick={setup}>Configurar identidad</button></div>
 const mode=engine.room_type_rules?.__hl_search_v1?.mode,split=mode==="split"
 const types=inventory.groups.filter(g=>g.sellable>0&&g.units.some(u=>u.online_bookable!==false&&u.estado!=null&&!["mantenimiento","fuera_servicio"].includes(u.estado))).map(g=>g.type)
 const options=linkPlans(plans,types,today,form.room),plan=options.find(p=>p.id===form.rate)
 const limits=stayLimits(engine,plan,today)
 const promos=!form.rate&&form.code?options.filter(p=>p.promo_code===form.code.trim().toUpperCase()):[]
 const result=createBookingLink({url,form:promos.length===1?{...form,rate:promos[0].id}:form,engine,types,plans,today})
 const code=plan?.promo_code||form.code
 const count=form.adults+form.kids
 const nights=rangeNights(form.checkIn,form.checkOut)
 function update(fields){setForm(prev=>({...prev,...fields}));report(null)}
 async function copy(html){
  if(!result.href)return
  const text=html?result.html:result.href
  try{await navigator.clipboard.writeText(text);report({href:result.href,message:html?"Botón HTML copiado.":"Enlace copiado."})}
  catch{report({href:result.href,message:"Seleccioná el texto para copiarlo manualmente.",text})}
 }
 return <div className={s.layout}>
  <div className={s.panel}>
   <header><div><h3>Enlaces personalizados</h3><p>Prepará la búsqueda que recibirá el huésped.</p></div>
    <button type="button" className={s.subtle} onClick={()=>update(empty)}><SymbolIcon name="reset"/>Restablecer</button>
   </header>
   <section>
    <div className={s.heading}><h4>Estadía</h4><button type="button" className={s.subtle} disabled={!form.checkIn&&!form.checkOut} onClick={()=>update({checkIn:"",checkOut:""})}>Quitar fechas</button></div>
    <div className={s.grid}>
     <label>Entrada<input type="date" min={limits.first} max={limits.last} value={form.checkIn} onChange={e=>{
      const checkIn=e.target.value
      update({checkIn,checkOut:calendarDate(checkIn)&&(!form.checkOut||form.checkOut<=checkIn)?datePlus(checkIn,limits.min):form.checkOut})
     }}/></label>
     <label>Salida<input type="date" min={datePlus(calendarDate(form.checkIn)||limits.first,limits.min)} value={form.checkOut} onChange={e=>update({checkOut:e.target.value})}/></label>
     {mode!=="hidden"&&<label>{split?"Adultos":"Huéspedes"}<select value={form.adults} onChange={e=>update({adults:+e.target.value})}>{optionList(1,20-form.kids)}</select></label>}
     {split&&<label>Menores<select value={form.kids} onChange={e=>update({kids:+e.target.value})}>{optionList(0,20-form.adults)}</select></label>}
    </div>
    <p>{form.kids>0?"El huésped completa las edades al consultar.":!form.checkIn?"Si dejás las fechas libres, las elige el huésped.":"Las fechas se pueden cambiar al abrir el enlace."}</p>
   </section>
   <section>
    <h4>Alojamiento y tarifa</h4>
    <div className={s.grid}>
     <label>Categoría<select value={form.room} onChange={e=>{
      const room=e.target.value
      update({room,...(plan&&!linkPlans([plan],types,today,room).length?{rate:"",code:""}:{})})
     }}><option value="">Todas las categorías</option>{types.map(type=><option key={type}>{type}</option>)}</select></label>
     <label>Plan tarifario<select value={form.rate} onChange={e=>update({rate:e.target.value,code:""})}>
      {form.rate&&form.rate!=="base"&&!plan&&<option value={form.rate} disabled>{loading?"Cargando plan…":"Plan no disponible"}</option>}<option value="">Todos los planes</option><option value="base">Tarifa base</option>
      {options.map(p=><option key={p.id} value={p.id}>{p.public_name}{p.room_type?" · "+p.room_type:""}{p.promo_code?" · con código":""}</option>)}
     </select></label>
     <label className={s.full}>Código promocional<input autoComplete="off" disabled={!!form.rate} value={code} maxLength={40} placeholder={form.rate?"Sin código":"Opcional"} onChange={e=>update({code:e.target.value.toUpperCase()})}/></label>
    </div>
    {loading&&<p role="status">Consultando planes…</p>}
    {failed&&<p role="alert">No pudimos listar los planes. <button type="button" onClick={()=>setRetry(n=>n+1)}>Reintentar</button></p>}
    {result.search?.flex&&<p>El motor sugiere la estadía mínima del plan. El huésped puede cambiar las fechas.</p>}
    {plan&&<p>Vigencia del plan del {format(plan.valid_from)} de {plan.valid_from.slice(0,4)} al {format(plan.valid_to)} de {plan.valid_to.slice(0,4)}.</p>}
    {promos.length>1&&<p>Varios planes usan este código. Elegí uno si querés destacarlo.</p>}
    {form.code&&!loading&&!promos.length&&!failed&&<p>No encontramos un plan vigente con ese código para esta categoría.</p>}
    {code&&<p>Quien reciba el enlace podrá ver el código. El motor verifica si corresponde aplicarlo.</p>}
   </section>
  </div>
  <aside className={s.panel} aria-label="Resumen del enlace">
   <div className={s.ticket}>
    <div className={s.kicker}><SymbolIcon name="link"/> Reserva directa</div>
    <h3>{engine.display_name}</h3>
    <dl>
     <div><dt>Fechas</dt><dd>{form.checkIn||form.checkOut?format(form.checkIn)+" → "+format(form.checkOut)+(nights>0?" · "+nights+(nights===1?" noche":" noches"):""):result.search?.flex?"Flexibles · "+result.search.flex.nights+(result.search.flex.nights===1?" noche":" noches"):"A elección del huésped"}</dd></div>
     {mode!=="hidden"&&<div><dt>Huéspedes</dt><dd>{split?form.adults+(form.adults===1?" adulto":" adultos")+" · "+form.kids+(form.kids===1?" menor":" menores"):count}</dd></div>}
     <div><dt>Categoría</dt><dd>{form.room||plan?.room_type||(promos.length===1&&promos[0].room_type)||"Todas"}</dd></div>
     <div><dt>Tarifa</dt><dd>{plan?.public_name||(promos.length===1&&promos[0].public_name)||(form.rate==="base"?"Tarifa base":form.rate?"—":"Todos los planes")}</dd></div>
     {code&&<div><dt>Promoción</dt><dd>{code}</dd></div>}
    </dl>
   </div>
   <div className={s.share}>
    <h4>Tu enlace</h4>
    {loading&&form.rate?<p>Preparando el plan…</p>:result.error?<p role="alert" className={s.warning}>{result.error}</p>:
     <textarea aria-label="Enlace personalizado" readOnly rows="3" value={result.href} onFocus={e=>e.target.select()}/>}
    {!engine.enabled&&<p className={s.warning}>Motor pausado. El enlace funcionará cuando lo publiques.</p>}
    <button type="button" className={s.primary} disabled={!result.href} onClick={()=>copy(false)}><SymbolIcon name="copy"/>Copiar enlace</button>
    <div className={s.actions}>
     <button type="button" disabled={!result.href} onClick={()=>preview(result.search)}><SymbolIcon name="eye"/>Vista previa</button>
     <button type="button" disabled={!result.href} onClick={()=>copy(true)}><SymbolIcon name="code"/>Copiar botón HTML</button>
    </div>
    <div role="status">{feedback?.href===result.href&&feedback&&<><p>{feedback.message}</p>{feedback.text&&<textarea readOnly aria-label="Copiar manualmente" value={feedback.text} onFocus={e=>e.target.select()}/>}</>}</div>
    <p>El motor destaca la opción elegida si hay cupo. El precio y la disponibilidad se consultan al buscar.</p>
   </div>
  </aside>
 </div>
}
