"use client"
import {useEffect,useRef,useState} from "react"
import {preferences,category,folded,groupsFor,unique} from "./bookingOptions.mjs"
import {bedLabel} from "../../../lib/bookingBeds.mjs"
import c from "./bookingFinder.module.css"

const clean={types:[],features:[],order:"",kids:0}
const plural=(n,a,b)=>n+" "+(n===1?a:b)
const toggle=(xs,x)=>xs.includes(x)?xs.filter(v=>v!==x):[...xs,x]
function Counter({name,value,min,max,change}){
 return <div className={c.line}><b>{name}</b><div className={c.counter}>
  <button type="button" aria-label={"Restar "+name} disabled={value<=min} onClick={()=>change(value-1)}>−</button>
  <output>{value}</output>
  <button type="button" aria-label={"Sumar "+name} disabled={value>=max} onClick={()=>change(value+1)}>+</button>
 </div></div>
}
function Photos({name,photos}){
 const [index,move]=useState(0),[bad,skip]=useState([])
 const images=photos.filter(x=>!bad.includes(x)),pos=index%images.length
 if(!images.length)return null
 return <div className={c.photo}>
  <img loading="lazy" referrerPolicy="no-referrer" alt={name+" · foto "+(pos+1)} src={images[pos]} onError={()=>skip(v=>[...v,images[pos]])}/>
  {images.length>1&&<><button aria-label="Foto anterior" onClick={()=>move((pos+images.length-1)%images.length)}>‹</button><span>{pos+1} / {images.length}</span><button aria-label="Foto siguiente" onClick={()=>move(pos+1)}>›</button></>}
 </div>
}
function Room({group,engine,selected,pick,money,nights}){
 const [expanded,expand]=useState(false),[details,show]=useState(false)
 const {meta,offers,name}=group,room=offers[0],description=meta.description||room.description
 return <article className={c.card}>
  <div className={c.intro}>
   <Photos name={name} photos={meta.photos}/>
   <div><h3>{name}</h3>
    <div className={c.chips}><span>Hasta {plural(room.capacity||1,"huésped","huéspedes")}</span>
    {meta.features.slice(0,details?undefined:4).map(f=><span key={f}>{f}</span>)}
    {!details&&meta.features.length>4&&<button title={meta.features.slice(4).join(", ")} onClick={()=>show(true)}>+{meta.features.length-4} más</button>}</div>
    <p>{room.rooming?bedLabel(room.rooming):"Camas a confirmar con el hotel"}</p>
    {description&&<p className={details?undefined:c.clamp}>{description}</p>}
    {details&&<p>Las alternativas de camas de una misma categoría pueden compartir disponibilidad.</p>}
    <button className={c.link} aria-expanded={details} onClick={()=>show(!details)}>{details?"Ocultar detalles":"Ver detalles"}</button>
   </div>
  </div>
  {offers.slice(0,expanded?undefined:1).map(o=>{
   const policy=o.cancellation_policy||engine.default_cancellation_policy
   return <div key={o.key||o.type} className={c.rate}>
    <div><b>{o.rate_plan_name||"Tarifa estándar"}</b>
     {policy?.description?<details><summary>{policy.name||"Cancelación"}</summary><p>{policy.description}</p></details>:<small>{policy?.name||engine.cancellation_policy}</small>}
     {Number(o.extra_guest_net)>0&&<small>Incluye cargo por huéspedes adicionales</small>}
     {Number(o.available_count)>0&&<small>{plural(o.available_count,"unidad disponible","unidades disponibles")}</small>}
    </div>
    <div><small>{plural(nights,"noche","noches")} · precio final</small><strong>{money(o.total)}</strong>{nights>1&&<small>{money(o.price)} por noche en promedio</small>}</div>
    <button className={c.action} aria-pressed={selected===o} onClick={()=>pick(selected===o?null:o)}>{selected===o?"Quitar":selected?"Cambiar":"Agregar"}</button>
   </div>
  })}
  {offers.length>1&&<button className={c.more} aria-expanded={expanded} onClick={()=>expand(!expanded)}>{expanded?"Ocultar ofertas −":"Ver más tarifas ("+(offers.length-1)+") +"}</button>}
 </article>
}
export default function BookingFinder({engine,form,setForm,rooms,results,busy,preview,search,minDate,maxDate,minStay,addDays,dateLabel,nights,rangePending,clearRange,selected,pick,proceed,money,currency,paymentText,filter,setFilter,editDates}){
 const [panel,setPanel]=useState(""),[draft,setDraft]=useState(null),[query,setQuery]=useState(""),[full,setFull]=useState(false)
 const dialog=useRef(null),opts=preferences(engine)
 const types=unique([...(engine.website_room_types||[]).map(t=>t.name),...rooms.map(t=>t.type)]).filter(t=>engine.room_type_rules?.[t]?.enabled!==false)
 const features=unique(types.flatMap(t=>category(engine,t).features)).sort((a,b)=>a.localeCompare(b,"es"))
 const count=filter.types.length+filter.features.length+Number(!!filter.order)
 const groups=groupsFor(engine,rooms,filter,form.guests)
 const dates=dateLabel(form.checkIn)+" → "+(rangePending?"Salida":dateLabel(form.checkOut))
 const guests=opts.mode==="split"?plural(form.guests-filter.kids,"adulto","adultos")+" · "+plural(filter.kids,"menor","menores"):plural(form.guests,"huésped","huéspedes")
 const headings={dates:"Fechas de estadía",guests:"Huéspedes",code:"Código promocional",filter:"Filtros"}
 function open(kind){setQuery("");setDraft({...filter,guests:form.guests,code:form.promoCode,start:form.checkIn,end:form.checkOut});setPanel(kind)}
 function patch(v){setDraft(d=>({...d,...v}))}
 useEffect(()=>{if(panel)dialog.current?.showModal();else dialog.current?.close()},[panel])
 function apply(e){
  e.preventDefault()
  if(results)setFull(false)
  const next={...form,guests:draft.guests,promoCode:draft.code.trim().toUpperCase(),checkIn:draft.start,checkOut:draft.end}
  const filters={kids:draft.kids,features:draft.features,types:draft.types,order:draft.order}
  setPanel("")
  if(panel==="dates")clearRange()
  if(results&&(next.guests!==form.guests||next.promoCode!==form.promoCode||next.checkIn!==form.checkIn||next.checkOut!==form.checkOut)){
    search(next,filters)
  }else{
   setFilter(filters);setForm(next)
   if(selected&&!groupsFor(engine,rooms,filters,next.guests).some(g=>g.offers.includes(selected)))pick(null)
  }
 }
 const occupancy=draft&&<>{opts.mode==="split"?<>
  <Counter name="Adultos" value={draft.guests-draft.kids} min={1} max={20-draft.kids} change={n=>patch({guests:n+draft.kids})}/>
  <Counter name="Menores" value={draft.kids} min={0} max={20-draft.guests+draft.kids} change={n=>patch({kids:n,guests:draft.guests-draft.kids+n})}/>
  <small>La tarifa y la reserva se calculan por el total de huéspedes.</small>
 </>:<Counter name="Huéspedes" value={draft.guests} min={1} max={20} change={guests=>patch({guests})}/>}</>
 function choices(key,label,values){
  if(!values.length)return null
  return <details><summary>{label} · {draft[key].length}</summary>
    {key==="features"&&<input type="search" placeholder="Buscar comodidad" aria-label="Buscar comodidad" value={query} onChange={e=>setQuery(e.target.value)}/>}
    <div className={c.list}>{values.filter(v=>key!=="features"||folded(v).includes(folded(query))).map(v=><label key={v}><input type="checkbox" checked={draft[key].includes(v)} onChange={()=>patch({[key]:toggle(draft[key],v)})}/>{v}</label>)}</div>
  </details>
 }
 const split=selected&&selected.net_total!=null&&selected.tax_amount!=null&&Math.abs(Number(selected.total)-Number(selected.net_total)-Number(selected.tax_amount))<.005
 return <div className={c.finder} data-results={results}>
  <fieldset className={c.bar} disabled={busy}>
   <button onClick={()=>open("dates")}>{dates}</button>
   {(opts.mode!=="hidden"||results)&&<button onClick={()=>open("guests")}>{guests}</button>}
   <button onClick={()=>open("code")}>{form.promoCode||"Agregar código"}</button>
   {(opts.types&&types.length>0||opts.features&&features.length>0||opts.sort)&&<button onClick={()=>open("filter")}>Filtros{count?" · "+count:""}</button>}
   {!results?<button className={c.action} disabled={preview||rangePending||nights<minStay} onClick={()=>search()}>{busy?"Buscando…":"Buscar"}</button>:<button className={c.link} onClick={editDates}>Ver calendario</button>}
  </fieldset>
  <dialog className={c.dialog} ref={dialog} onCancel={()=>setPanel("")} aria-label={headings[panel]}>
   {panel&&draft&&<form onSubmit={apply}>
    <h3>{headings[panel]}</h3>
    {panel==="dates"&&<><label>Entrada<input required type="date" min={minDate} max={maxDate} value={draft.start} onChange={e=>{const start=e.target.value;patch({start,...(start&&draft.end<addDays(start,minStay)?{end:addDays(start,minStay)}:{})})}}/></label>
    <label>Salida<input required type="date" value={draft.end} min={draft.start?addDays(draft.start,minStay):minDate} onChange={e=>patch({end:e.target.value})}/></label></>}
    {panel==="guests"&&occupancy}
    {panel==="code"&&<input aria-label="Código promocional" maxLength={40} value={draft.code} onChange={e=>patch({code:e.target.value.toUpperCase()})} placeholder="Ingresá el código"/>}
    {panel==="filter"&&<>
     {results&&opts.mode!=="hidden"&&occupancy}
     {opts.types&&choices("types","Tipos de alojamiento",types)}
     {opts.features&&choices("features","Comodidades",features)}
     {opts.sort&&<details><summary>Tarifas</summary>{[["","Orden predeterminado"],["low","Menor precio primero"],["high","Mayor precio primero"]].map(([value,label])=><label key={value}><input type="radio" name="order" checked={draft.order===value} onChange={()=>patch({order:value})}/>{label}</label>)}</details>}
    </>}
    <footer>{["code","filter"].includes(panel)&&<button type="button" onClick={()=>{setQuery("");patch(panel==="code"?{code:""}:{...clean,kids:draft.kids})}}>Limpiar</button>}
    <button type="button" onClick={()=>setPanel("")}>Cancelar</button><button className={c.action}>Aplicar</button></footer>
   </form>}
  </dialog>
  {results&&<><h2 aria-live="polite">{busy?"Actualizando disponibilidad…":groups.length?"Opciones para "+guests:"Sin resultados"}</h2>
   {form.promoCode&&<p>Código consultado: <b>{form.promoCode}</b>. Revisá la tarifa y el precio final antes de continuar.</p>}
   <fieldset disabled={busy} className={c.columns}>
    <div>{groups.map(group=><Room key={group.key} {...{group,engine,selected,pick,money,nights}}/>)}
     {!groups.length&&<div className={c.card}><div className={c.pad}><p>{rooms.length?"No hay opciones para esta combinación de filtros y huéspedes.":"No hay disponibilidad para esas fechas."}</p>
      {count>0&&<button onClick={()=>setFilter({...clean,kids:filter.kids})}>Quitar filtros</button>} <button onClick={editDates}>Cambiar búsqueda</button>
      {engine.contact_email&&<p><a href={"mailto:"+engine.contact_email}>Escribir al alojamiento</a></p>}</div></div>}
    </div>
    <aside className={c.summary} data-selected={!!selected} data-open={full} aria-label="Resumen de reserva">
     <div className={c.lines}><h3>Resumen de reserva</h3><p>{dates}</p><b>{plural(nights,"noche","noches")} · {guests}</b>
     {selected?<><hr/><div className={c.line}><b>{selected.type}</b><button className={c.link} onClick={()=>pick(null)}>Quitar</button></div>
     <p>{selected.rate_plan_name||"Tarifa estándar"} · {bedLabel(selected.rooming)}</p>
     <small>{selected.cancellation_policy?.name||engine.default_cancellation_policy?.name}</small>
     <hr/>{split&&<><div className={c.line}>Alojamiento <b>{money(selected.net_total)}</b></div><div className={c.line}>Impuestos <b>{money(selected.tax_amount)}</b></div></>}
     <p>{paymentText}</p></>:<p>Elegí una tarifa para ver el total de tu estadía.</p>}</div>
     {selected&&<div className={c.bottom}><div><button className={c.mobile} aria-expanded={full} onClick={()=>setFull(!full)}>{full?"Ocultar detalle":"Ver detalle"}</button><small>Total · {currency}</small><strong>{money(selected.total)}</strong></div>
      <button className={c.action} onClick={proceed}>Continuar →</button></div>}
    </aside>
   </fieldset></>}
 </div>
}
