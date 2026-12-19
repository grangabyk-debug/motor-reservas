"use client"
import {useEffect,useRef,useState} from "react"
import {preferences,partyLabel,category,folded,prioritizedRooms,unique} from "./bookingOptions.mjs"
import {bedLabel} from "../../../lib/bookingBeds.mjs"
import {byRate,displayRate} from "./engineChoices.mjs"
import {canAdd,people,sumMoney} from "./basket.mjs"
import {bookingParty,resizeAges,publicSearchParams} from "../../../lib/publicBookingParty.mjs"
import BookingRateCalendar from "./BookingRateCalendar"
import SearchIcon from "./SearchIcon"
import {rangeNights} from "../../../lib/publicBookingCalendar.mjs"
import c from "./bookingFinder.module.css"

const clean={ratePlan:"",types:[],features:[],order:"",kids:0,childAges:[]}
const plural=(n,a,b)=>n+" "+(n===1?a:b)
const toggle=(xs,x)=>xs.includes(x)?xs.filter(v=>v!==x):[...xs,x]
function Counter({name,value,min,max,change}){
 return <div className={c.line}><b>{name}</b><div className={c.counter}>
  <button type="button" aria-label={"Restar "+name} disabled={value<=min} onClick={()=>change(value-1)}>−</button>
  <output>{value}</output>
  <button type="button" aria-label={"Sumar "+name} disabled={value>=max} onClick={()=>change(value+1)}>+</button>
 </div></div>
}
function ChildAges({ages,change}){
 return ages.map((age,i)=><label key={i}>Edad del menor {i+1}<select required value={age==null?"":age/12} onChange={e=>change(ages.map((v,j)=>j===i?(e.target.value===""?null:Number(e.target.value)*12):v))}><option value="">Elegir edad</option>{Array.from({length:18},(_,year)=><option key={year} value={year}>{year===0?"Menos de 1 año":year+" año"+(year===1?"":"s")}</option>)}</select></label>)
}
function PartyHint({party}){
 return <small>{party?party.shared?plural(party.shared,"menor comparte","menores comparten")+" cama con un adulto.":plural(party.places,"plaza","plazas"):"Completá todas las edades. Cada menor que comparte cama requiere un adulto."}</small>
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
function UnitPicker({offer,cart,pick,engine,form,filter,slug,money,dates,nights,currency}){
 const dialog=useRef(null),request=useRef(0)
 const [peopleCount,setCount]=useState(form.guests),[kids,setKids]=useState(filter.kids),[ages,setAges]=useState(filter.childAges||[])
 const [rows,setRows]=useState(offer.units),[loading,setLoading]=useState(false),[error,setError]=useState("")
 const meta=category(engine,offer.type),split=preferences(engine).mode==="split"
 function open(){setRows(offer.units);setCount(form.guests);setKids(filter.kids);setAges(filter.childAges||[]);setError("");setLoading(false);dialog.current.showModal()}
 async function update(count,children,childAges=resizeAges(ages,children)){
  const id=++request.current
  setCount(count);setKids(children);setAges(childAges);setError("");setLoading(false)
  if(split&&!bookingParty(count,children,childAges,engine.child_free_through_months??36)){setRows([]);return}
  if(count===form.guests&&children===filter.kids&&JSON.stringify(childAges)===JSON.stringify(filter.childAges||[])){setRows(offer.units);return}
  setRows([]);setLoading(true)
  try{
   const params=publicSearchParams({...form,guests:count},{childAges},split)
   const response=await fetch("/api/public/booking/"+encodeURIComponent(slug)+"/availability?"+params,{cache:"no-store"})
   const data=await response.json()
   if(id!==request.current)return
   if(!response.ok||data.currency!==currency)throw Error(data.error||"Volvé a consultar la disponibilidad.")
   setRows((data.rooms||[]).filter(r=>r.unit_id&&r.type===offer.type&&r.rate_plan_id===offer.rate_plan_id&&bedLabel(r.rooming)===bedLabel(offer.rooming)))
  }catch(e){if(id===request.current)setError(e.message||"No se pudo actualizar el precio.")}
  finally{if(id===request.current)setLoading(false)}
 }
 const options=(first,last)=>Array.from({length:Math.max(0,last-first+1)},(_,i)=><option key={i} value={first+i}>{first+i}</option>)
 return <><button className={c.action} onClick={open}>Elegir unidad</button>
 <dialog className={c.dialog+" "+c.units} ref={dialog} onClose={()=>request.current++} aria-label="Elegir unidad">
  <div className={c.pad}>
   <div className={c.line}><h3>Elegí tu habitación</h3><button aria-label="Cerrar" onClick={()=>dialog.current.close()}>×</button></div>
   <p>{offer.type} · {offer.rate_plan_name||"Tarifa estándar"} · {bedLabel(offer.rooming)}</p>
   <p>{dates} · {plural(nights,"noche","noches")}</p>
   <div className={c.occupants}>
    <label>{split?"Adultos":"Huéspedes"}<select value={peopleCount-kids} onChange={e=>update(+e.target.value+kids,kids)}>{options(1,Math.min(20-kids,split?meta.adults??20:20))}</select></label>
    {split&&<label>Menores<select value={kids} onChange={e=>update(peopleCount-kids+Number(e.target.value),Number(e.target.value))}>{options(0,Math.min(20-peopleCount+kids,19))}</select></label>}
   </div>
   {split&&<><ChildAges ages={ages} change={next=>update(peopleCount,kids,next)}/><PartyHint party={bookingParty(peopleCount,kids,ages,engine.child_free_through_months??36)}/></>}
   <div aria-live="polite">{loading?"Actualizando tarifas…":error||(!rows.length?"No hay unidades para esa ocupación.":"")}</div>
   {rows.map(r=><div className={c.unit} key={r.key}>
    <b>{r.unit_name||"Unidad "+r.unit_id}</b><div><strong>{money(r.total)}</strong><small>Precio final</small></div>
    <button className={c.action} disabled={!canAdd(cart,r,engine)} onClick={()=>{pick(r,{guests:peopleCount,kids,childAges:ages});dialog.current.close()}}>{cart.some(o=>o.unit_id===r.unit_id)?"Agregada":canAdd(cart,r,engine)?"Agregar":"Límite alcanzado"}</button>
   </div>)}
   <footer><button onClick={()=>dialog.current.close()}>Cerrar</button></footer>
  </div>
 </dialog></>
}
function Room({group,engine,cart,pick,money,nights,form,filter,slug,dates,currency}){
 const [expanded,expand]=useState(false),[details,show]=useState(false)
 const {meta,name}=group,offers=byRate(group.offers),room=offers[0],description=meta.description||room.description
 return <article className={c.card}>
  <div className={c.intro}>
   <Photos name={name} photos={meta.photos}/>
   <div><h3>{name}</h3>
    <div className={c.chips}><span>Hasta {plural(room.capacity||1,"huésped","huéspedes")}</span>
    {meta.features.slice(0,details?undefined:4).map(f=><span key={f}>{f}</span>)}
    {!details&&meta.features.length>4&&<button title={meta.features.slice(4).join(", ")} onClick={()=>show(true)}>+{meta.features.length-4} más</button>}</div>
    <p>{room.rooming?bedLabel(room.rooming):"Camas a confirmar con el hotel"}</p>
    {description&&<p className={details?undefined:c.clamp}>{description}</p>}

    <button className={c.link} aria-expanded={details} onClick={()=>show(!details)}>{details?"Ocultar detalles":"Ver detalles"}</button>
   </div>
  </div>
  {offers.slice(0,expanded?undefined:1).map(o=>{
   const policy=o.cancellation_policy||engine.default_cancellation_policy
   const [price,label]=displayRate(o,nights,engine.room_type_rules?.__hl_search_v1?.priceMode)
   return <div key={o.key||o.type} className={c.rate}>
    <div><b>{o.rate_plan_name||"Tarifa estándar"}</b>
     {policy?.description?<details><summary>{policy.name||"Cancelación"}</summary><p>{policy.description}</p></details>:<small>{policy?.name||engine.cancellation_policy}</small>}
     {Number(o.extra_guest_net)>0&&<small>Incluye cargo por huéspedes adicionales</small>}
     {Number(o.available_count)>0&&<small>{plural(o.available_count,"unidad disponible","unidades disponibles")}</small>}
    </div>
    <div><small>{label}</small><strong>{o.units?.some(u=>Number(u.total)!==Number(o.total))?"Desde ":""}{money(price)}</strong><small>{plural(nights,"noche","noches")}{["lowest","average"].includes(engine.room_type_rules?.__hl_search_v1?.priceMode)&&" · "+money(o.total)+" en total"}</small>{o.tax_included&&<small>Impuestos incluidos</small>}</div>
    {o.units?<UnitPicker offer={o} {...{engine,cart,pick,money,nights,form,filter,slug,dates,currency}}/>:<button className={c.action} title={canAdd(cart,o,engine)?"Agregar a la reserva":"Se alcanzó el máximo de esta tarifa, categoría u operación"} disabled={!canAdd(cart,o,engine)} onClick={()=>{pick(o)}}>{canAdd(cart,o,engine)?"Agregar":"Límite alcanzado"}</button>}
   </div>
  })}
  {offers.length>1&&<button className={c.more} aria-expanded={expanded} onClick={()=>expand(!expanded)}>{expanded?"Ocultar ofertas −":"Ver más tarifas ("+(offers.length-1)+") +"}</button>}
 </article>
}
export default function BookingFinder({initialDates,linkType,siteLabel,siteMode,engine,form,setForm,rooms,results,busy,preview,search,minDate,maxDate,minStay,addDays,dateLabel,nights,slug,selected,cart,remove,pick,proceed,money,currency,paymentText,filter,setFilter,editDates}){
 const [panel,setPanel]=useState(""),[draft,setDraft]=useState(null),[query,setQuery]=useState(""),[full,setFull]=useState(false)
 const anchor=useRef(null),dialog=useRef(null),opts=preferences(engine)
 const types=unique([...(engine.website_room_types||[]).map(t=>t.name),...rooms.map(t=>t.type)]).filter(t=>engine.room_type_rules?.[t]?.enabled!==false)
 const features=unique(types.flatMap(t=>category(engine,t).features)).sort((a,b)=>a.localeCompare(b,"es"))
 const count=filter.types.length+filter.features.length+Number(!!filter.order)+Number(!!filter.ratePlan)
 const {matches,alternatives}=prioritizedRooms(engine,siteMode&&filter.types.length?rooms.filter(r=>filter.types.includes(r.type)):rooms,{...filter,linkType},form.guests)
 const fromLink=linkType&&filter.types.includes(linkType)
 const selectedRate=filter.ratePlan==="base"?"Tarifa base":filter.ratePlan?matches[0]?.offers[0]?.rate_plan_name||"Tarifa seleccionada":""
 const missingAges=opts.mode==="split"&&filter.childAges?.some(age=>age==null)
 const canCheckParty=panel==="guests"||panel==="filter"&&results
 const changedDates=initialDates?.checkIn&&(initialDates.checkIn<minDate||initialDates.checkIn>maxDate||initialDates.checkOut&&rangeNights(initialDates.checkIn,initialDates.checkOut)<minStay)
 const groups=[...matches,...alternatives]
 function renderRoom(group){
   return <Room key={group.key} {...{group,engine,cart,pick,money,nights,form,filter,slug,dates,currency}}/>
 }
 const dates=dateLabel(form.checkIn)+" → "+dateLabel(form.checkOut)
 const guests=partyLabel(form.guests,filter.kids,opts.mode==="split")
 const headings={dates:"Fechas de estadía",guests:"Huéspedes",code:"Código promocional",filter:"Filtros"}
 function open(kind,button){anchor.current=button;setQuery("");setDraft({...filter,guests:form.guests,code:form.promoCode,start:form.checkIn,end:form.checkOut});setPanel(kind)}
 function patch(v){setDraft(d=>({...d,...v}))}
 useEffect(()=>{
  const el=dialog.current
  if(!panel){el.close();return}
  el.showModal()
  el.scrollTop=0
  function position(){
   const b=anchor.current.getBoundingClientRect()
   if(innerWidth<=760||panel==="dates"){el.style.cssText="";return}
   const x=Math.max(12,Math.min(b.right-el.offsetWidth,innerWidth-el.offsetWidth-12))
   const y=Math.max(12,Math.min(b.bottom+8,innerHeight-el.offsetHeight-12))
   Object.assign(el.style,{margin:"0",inset:y+"px auto auto "+x+"px"})
  }
  position()
  const observer=new ResizeObserver(position)
  observer.observe(el)
  window.addEventListener("resize",position)
  return()=>{observer.disconnect();window.removeEventListener("resize",position)}
 },[panel])
 function apply(e){
  e.preventDefault()
  if(results&&cart.length&&(draft.code.trim()!==form.promoCode||draft.start!==form.checkIn||draft.end!==form.checkOut)&&!window.confirm("Cambiar fechas o código elimina las habitaciones elegidas. ¿Continuar?"))return
  if(results)setFull(false)
  const next={...form,guests:draft.guests,promoCode:draft.code.trim().toUpperCase(),checkIn:draft.start,checkOut:draft.end}
  const filters={ratePlan:next.promoCode===form.promoCode?draft.ratePlan:"",kids:draft.kids,childAges:draft.childAges||[],features:draft.features,types:draft.types,order:draft.order}
  if(draft.pending)return
  if(canCheckParty&&opts.mode==="split"&&!bookingParty(next.guests,filters.kids,filters.childAges,engine.child_free_through_months??36))return
  setPanel("")

  if(results&&(next.guests!==form.guests||filters.kids!==filter.kids||JSON.stringify(filters.childAges)!==JSON.stringify(filter.childAges||[])||next.promoCode!==form.promoCode||next.checkIn!==form.checkIn||next.checkOut!==form.checkOut)){
    search(next,filters)
  }else{
   setFilter(filters);setForm(next)
   
  }
 }
 const occupancy=draft&&<>{opts.mode==="split"?<>
  <Counter name="Adultos" value={draft.guests-draft.kids} min={1} max={20-draft.kids} change={n=>patch({guests:n+draft.kids})}/>
  <Counter name="Menores" value={draft.kids} min={0} max={20-draft.guests+draft.kids} change={n=>patch({kids:n,childAges:resizeAges(draft.childAges,n),guests:draft.guests-draft.kids+n})}/>
  <ChildAges ages={draft.childAges||[]} change={childAges=>patch({childAges})}/><PartyHint party={bookingParty(draft.guests,draft.kids,draft.childAges||[],engine.child_free_through_months??36)}/>
 </>:<Counter name="Huéspedes" value={draft.guests} min={1} max={20} change={guests=>patch({guests})}/>}</>
 function choices(key,label,values){
  if(!values.length)return null
  return <details><summary>{label} · {draft[key].length}</summary>
    {key==="features"&&<input type="search" placeholder="Buscar comodidad" aria-label="Buscar comodidad" value={query} onChange={e=>setQuery(e.target.value)}/>}
    <div className={c.list}>{values.filter(v=>key!=="features"||folded(v).includes(folded(query))).map(v=><label key={v}><input type="checkbox" checked={draft[key].includes(v)} onChange={()=>patch({[key]:toggle(draft[key],v)})}/>{v}</label>)}</div>
  </details>
 }
 const split=cart.every(o=>o.net_total!=null&&o.tax_amount!=null&&Math.abs(Number(o.total)-Number(o.net_total)-Number(o.tax_amount))<.005)
 return <div className={c.finder} data-results={results}>
  {(fromLink||selectedRate||changedDates||missingAges)&&<div className={c.preference}>
    {(fromLink||selectedRate)&&<span>Búsqueda sugerida · <b>{[fromLink?linkType:"",selectedRate].filter(Boolean).join(" · ")}</b></span>}
    {(fromLink||selectedRate)&&<button type="button" disabled={busy} className={c.link} onClick={()=>setFilter(f=>({...f,types:fromLink?[]:f.types,ratePlan:""}))}>Ver todas las tarifas</button>}
    {changedDates&&!results&&<span>Las fechas del enlace ya no son válidas. Revisá la estadía.</span>}
    {missingAges&&<span>Completá las edades para consultar.</span>}
   </div>}
   {siteMode&&filter.types.length>0&&<button type="button" className={c.link} onClick={()=>setFilter(f=>({...f,types:[]}))}>{filter.types.join(", ")} · Ver todas las categorías</button>}
  <fieldset className={c.bar} disabled={busy}>
   <button aria-haspopup="dialog" aria-expanded={panel==="dates"} onClick={e=>open("dates",e.currentTarget)}><SearchIcon name="dates"/>{dates}</button>
   {(opts.mode!=="hidden"||results)&&<button aria-haspopup="dialog" aria-expanded={panel==="guests"} onClick={e=>open("guests",e.currentTarget)}><SearchIcon name="guests"/>{guests}</button>}
   <button aria-haspopup="dialog" aria-expanded={panel==="code"} onClick={e=>open("code",e.currentTarget)}><SearchIcon name="code"/>{form.promoCode||"Código promocional"}</button>
   {(opts.types&&types.length>0||opts.features&&features.length>0||opts.sort)&&<button aria-haspopup="dialog" aria-expanded={panel==="filter"} onClick={e=>open("filter",e.currentTarget)}><SearchIcon name="filter"/>Filtros{count?" · "+count:""}</button>}
   {!results?<button className={c.action} disabled={preview||nights<minStay} onClick={e=>missingAges?open("guests",e.currentTarget):search()}>{busy?"Buscando…":missingAges?"Completar edades":siteLabel||"Buscar"}</button>:<button className={c.link} onClick={editDates}>Nueva búsqueda</button>}
  </fieldset>
  <dialog className={c.dialog} data-panel={panel} ref={dialog} onClick={e=>{if(e.target===dialog.current){const b=e.target.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)setPanel("")}}} onCancel={()=>setPanel("")} aria-label={headings[panel]}>
   {panel==="dates"&&draft&&<BookingRateCalendar engine={engine} slug={slug} preview={preview}
    form={{...form,checkIn:draft.start||form.checkIn,checkOut:draft.end}}
    bedGuests={opts.mode==="split"?bookingParty(form.guests,filter.kids,filter.childAges||[],engine.child_free_through_months??36)?.places:undefined}
    minDate={minDate} maxDate={maxDate} pending={!!draft.pending} disabled={busy}
    stayNights={rangeNights(draft.start,draft.end)}
    preferredType={draft.types.length===1?draft.types[0]:""}
    onCategoryChange={type=>patch({types:type?[type]:[]})}
    onSelect={({checkIn,checkOut,pending})=>patch({start:checkIn,end:checkOut,pending})}/>}
   {panel&&draft&&<form onSubmit={apply}>
    {panel!=="dates"&&<h3>{headings[panel]}</h3>}
    {results&&cart.length>0&&["guests","filter"].includes(panel)&&<small>La ocupación se aplicará a la próxima habitación. Las anteriores conservan sus huéspedes.</small>}
    {panel==="dates"&&<div className={c.dateFields}><label>Entrada<input required type="date" min={minDate} max={maxDate} value={draft.start} onChange={e=>{const start=e.target.value;patch({start,pending:false,...(start&&draft.end<addDays(start,minStay)?{end:addDays(start,minStay)}:{})})}}/></label>
    <label>Salida<input required type="date" value={draft.end} min={draft.start?addDays(draft.start,minStay):minDate} onChange={e=>patch({end:e.target.value,pending:false})}/></label></div>}
    {panel==="guests"&&occupancy}
    {panel==="code"&&<input aria-label="Código promocional" maxLength={40} value={draft.code} onChange={e=>patch({code:e.target.value.toUpperCase()})} placeholder="Ingresá el código"/>}
    {panel==="filter"&&<>
     {results&&opts.mode!=="hidden"&&occupancy}
     {opts.types&&choices("types","Tipos de alojamiento",types)}
     {opts.features&&choices("features","Comodidades",features)}
     {opts.sort&&<details><summary>Tarifas</summary>{[["","Orden predeterminado"],["low","Menor precio primero"],["high","Mayor precio primero"]].map(([value,label])=><label key={value}><input type="radio" name="order" checked={draft.order===value} onChange={()=>patch({order:value})}/>{label}</label>)}</details>}
    </>}
    <footer>{["code","filter"].includes(panel)&&<button type="button" onClick={()=>{setQuery("");patch(panel==="code"?{code:""}:{...clean,kids:draft.kids,childAges:draft.childAges})}}>Limpiar</button>}
    <button type="button" onClick={()=>setPanel("")}>Cancelar</button><button className={c.action} disabled={!!draft.pending||canCheckParty&&opts.mode==="split"&&!bookingParty(draft.guests,draft.kids,draft.childAges||[],engine.child_free_through_months??36)}>Aplicar</button></footer>
   </form>}
  </dialog>
  {results&&<><h2 aria-live="polite">{busy?"Actualizando disponibilidad…":groups.length?"Resultados para "+guests:"Sin resultados"}</h2>
   {form.promoCode&&<p>Código consultado: <b>{form.promoCode}</b>. Revisá la tarifa y el precio final antes de continuar.</p>}
   <fieldset disabled={busy} className={c.columns}>
    <div>{cart.length>0&&<p>Para agregar otra habitación, elegí la tarifa. Podés ajustar sus huéspedes arriba.</p>}{matches.map(renderRoom)}
     {alternatives.length>0&&<section className={c.alternatives}>
       <h3>Otras habitaciones disponibles</h3>
       {!matches.length&&<p>{fromLink||selectedRate?"La opción del enlace no está disponible para esta búsqueda. Revisá las alternativas y sus precios.":"Ninguna habitación reúne todos los filtros elegidos."}</p>}
       <button type="button" className={c.link} onClick={()=>setFilter({...clean,kids:filter.kids,childAges:filter.childAges})}>Quitar filtros</button>
       {alternatives.map(renderRoom)}
     </section>}
     {!groups.length&&<div className={c.card}><div className={c.pad}><p>{rooms.length?"No hay opciones para esta combinación de filtros y huéspedes.":"No hay disponibilidad para esas fechas."}</p>
      {count>0&&<button onClick={()=>setFilter({...clean,kids:filter.kids,childAges:filter.childAges})}>Quitar filtros</button>} <button onClick={editDates}>Cambiar búsqueda</button>
      {engine.contact_email&&<p><a href={"mailto:"+engine.contact_email}>Escribir al alojamiento</a></p>}</div></div>}
    </div>
    <aside className={c.summary} data-selected={!!selected} data-open={full} aria-label="Resumen de tu reserva">
     <div className={c.lines}><h3>Resumen de tu reserva</h3>{cart.length>1&&<small>{cart.length} habitaciones · una confirmación por habitación</small>}<p>{dates}</p><b>{plural(nights,"noche","noches")} · {selected?plural(people(cart),"huésped","huéspedes"):guests}</b>
     {selected?<>{cart.map((line,index)=><div key={index}><hr/>
      <div className={c.line}><b>{index+1}. {line.type} {line.unit_name}</b><button className={c.link} aria-label={"Quitar habitación "+(index+1)} onClick={()=>remove(index)}>Quitar</button></div>
      <small>{line.rate_plan_name||"Tarifa estándar"} · {bedLabel(line.rooming)}</small>
      <small>{line.cancellation_policy?.name||engine.default_cancellation_policy?.name}</small>
      <div className={c.line}><small>{plural(line.guests,"huésped","huéspedes")}</small><b>{money(line.total)}</b></div></div>)}
     <hr/>{split&&<><div className={c.line}>Alojamiento <b>{money(sumMoney(cart,"net_total"))}</b></div><div className={c.line}>Impuestos <b>{money(sumMoney(cart,"tax_amount"))}</b></div></>}
     <p>{paymentText}</p></>:<p>Elegí una tarifa para ver el total de tu estadía.</p>}</div>
     {selected&&<div className={c.bottom} aria-live="polite"><div><button className={c.mobile} aria-expanded={full} onClick={()=>setFull(!full)}>{full?"Ocultar detalle":"Ver detalle ("+cart.length+")"}</button><small>Total · {currency}</small><strong>{money(sumMoney(cart))}</strong></div>
      <button className={c.action} onClick={proceed}>Continuar →</button></div>}
    </aside>
   </fieldset></>}
 </div>
}
