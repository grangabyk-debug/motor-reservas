"use client"
import {suggestedStay} from "../../../lib/directBookingLinks.mjs"
import {canAdd,people,sumMoney,bookingLines} from "./basket.mjs"
import {hours,hourLabel,guestIssues} from "./engineChoices.mjs"
import BookingFinder from "./BookingFinder"
import {validChildAges,bookingParty,publicSearchParams} from "../../../lib/publicBookingParty.mjs"
import { preferences,partyLabel } from "./bookingOptions.mjs"
import{useEffect,useMemo,useRef,useState}from"react"
import s from"./bookingEngine.module.css"
import BookingBrandHeader,{bookingColors}from"./BookingBrandHeader"
import PropertyOverview from "./PropertyOverview"
import BookingStaySummary from"./BookingStaySummary"
import{bedLabel,bookingBedPayload}from"../../../lib/bookingBeds.mjs"
import{bookingContactIssues,paymentAtPropertyAvailable,bookingQuotePayload}from"../../../lib/publicBookingValidation.mjs"

const flowSteps=[["search","Fechas"],["rooms","Habitación"],["guest","Tus datos"],["success","Confirmación"]]
const dateLabel=value=>value?new Intl.DateTimeFormat("es-AR",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(value+"T12:00:00Z")):"Elegí fecha"
const dateKey=date=>{const d=new Date(date);d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,10)}
const addDays=(value,n)=>{const d=new Date(`${value}T12:00:00`);d.setDate(d.getDate()+n);return dateKey(d)}
const nights=(a,b)=>a&&b?Math.max(0,Math.round((new Date(`${b}T12:00:00`)-new Date(`${a}T12:00:00`))/86400000)):0
const makeRequestId=()=>globalThis.crypto?.randomUUID?.()||`hl-${Date.now()}-${Math.random().toString(36).slice(2)}`
const isDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||""))
const labelFromRooming=rooming=>{const m=Math.max(0,Number(rooming?.matrimonial)||0),i=Math.max(0,Number(rooming?.individual)||0),parts=[];if(m)parts.push(`${m} matrimonial${m===1?"":"es"}`);if(i)parts.push(`${i} individual${i===1?"":"es"}`);return parts.join(" + ")||"Sin preferencia"}
function chargeLabel(rule,currency,money){const type=rule?.charge_type||"none",value=Math.max(0,Number(rule?.value)||0);if(type==="fixed")return money(value);if(type==="percent")return`${value}% del total`;if(type==="nights")return`${value} noche${value===1?"":"s"}`;return"Sin cargo"}

export default function BookingEngine({slug,embedded=false,initialSearch=null,previewConfig=null,siteRequest=null,onInventory=null,siteLabel=""}){
  const today=dateKey(new Date()),stay=suggestedStay(initialSearch,today)||initialSearch
  const requestedIn=isDate(stay?.checkIn)&&stay.checkIn>=today?stay.checkIn:today,requestedOut=isDate(stay?.checkOut)&&stay.checkOut>requestedIn?stay.checkOut:addDays(requestedIn,1),requestedGuests=Math.min(20,Math.max(1,Math.trunc(Number(initialSearch?.guests))||1))
  const[engine,setEngine]=useState(previewConfig),[rateCurrency,setRateCurrency]=useState(""),[step,setStep]=useState("search"),[rooms,setRooms]=useState([]),[cart,setCart]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(""),[result,setResult]=useState(null),[requestId,setRequestId]=useState(""),[accepted,setAccepted]=useState(false),[embedBlocked,setEmbedBlocked]=useState(false)
  const[regretOpen,setRegretOpen]=useState(false),[regretBusy,setRegretBusy]=useState(false),[regretError,setRegretError]=useState(""),[regretResult,setRegretResult]=useState(null),[regretForm,setRegretForm]=useState({name:"",email:"",reservation_code:"",detail:""})
  const[form,setForm]=useState({checkIn:requestedIn,checkOut:requestedOut,guests:requestedGuests,promoCode:initialSearch?.promoCode||"",name:"",email:"",phone:""})
  const[photoIndex,setPhotoIndex]=useState(0)
  const progressRef=useRef(null),previousStep=useRef("search")
  useEffect(()=>{if(previousStep.current===step)return;previousStep.current=step;if(!embedded&&!previewConfig){(progressRef.current||document.querySelector("[data-booking-modern]"))?.scrollIntoView({block:"start",behavior:"auto"});progressRef.current?.focus({preventScroll:true})}},[step,embedded,previewConfig])
  const gallery=[...new Set([engine?.hero_url,...(Array.isArray(engine?.gallery)?engine.gallery:[])].filter(x=>typeof x==="string"&&(/^(https?:\/\/)/i.test(x)||(/^\/(?!\/)/.test(x)))))].slice(0,20)
  const minDate=addDays(today,Math.max(0,Number(engine?.min_advance_days)||0)),maxDate=addDays(today,Number(engine?.max_advance_days??365)),minStay=Math.max(1,Number(engine?.min_nights)||1)
  useEffect(()=>{if(!engine)return;setForm(v=>{const checkIn=v.checkIn<minDate||v.checkIn>maxDate?minDate:v.checkIn,checkOut=!v.checkOut||v.checkOut<addDays(checkIn,minStay)?addDays(checkIn,minStay):v.checkOut;return checkIn===v.checkIn&&checkOut===v.checkOut?v:{...v,checkIn,checkOut}})},[engine,minDate,maxDate,minStay])
  const stayNights=useMemo(()=>nights(form.checkIn,form.checkOut),[form.checkIn,form.checkOut]),currency=(step==="success"?result?.currency:null)||rateCurrency||engine?.currency||"ARS",money=value=>new Intl.NumberFormat("es-AR",{style:"currency",currency,maximumFractionDigits:2}).format(Number(value)||0)
  const [filter,setFilter]=useState(()=>{
    const ages=initialSearch?.ages,kids=initialSearch?.kids||0
    const childAges=Array.isArray(ages)&&ages.length<requestedGuests&&validChildAges(ages,ages.length)?ages:Array(kids).fill(null)
    return {types:initialSearch?.roomType?[initialSearch.roomType]:[],ratePlan:initialSearch?.ratePlan||"",features:[],order:"",kids:childAges.length,childAges}
  })
  const submitLock=useRef(false)
  useEffect(()=>{
    if(!engine||!initialSearch?.kids||preferences(engine).mode==="split")return
    setFilter(f=>f.kids?{...f,kids:0,childAges:[]}:f)
  },[engine,initialSearch?.kids])
  const selected=cart[0],settings=engine?.room_type_rules?.__hl_search_v1||{}
  const[touched,setTouched]=useState({});const contactIssues=guestIssues(form,settings,bookingContactIssues),paymentAvailable=cart.every(o=>paymentAtPropertyAvailable(o.cancellation_policy?{...engine,default_cancellation_policy:o.cancellation_policy}:engine)),canConfirm=!Object.keys(contactIssues).length&&(settings.termsRequired===false||accepted)&&paymentAvailable;const markTouched=key=>setTouched(v=>({...v,[key]:true}));
  const cancellationPolicy=selected?.cancellation_policy||engine?.default_cancellation_policy||null
  useEffect(()=>{if(previewConfig){setEngine(previewConfig);return}let active=true;fetch(`/api/public/booking/${encodeURIComponent(slug)}/config`,{cache:"no-store"}).then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.error);if(active)setEngine(j.engine)}).catch(e=>active&&setError(e.message||"Motor no disponible."));return()=>{active=false}},[slug,previewConfig])
  useEffect(()=>{if(!embedded||!engine||typeof window==="undefined"||window.parent===window)return;const allowed=Array.isArray(engine.allowed_origins)?engine.allowed_origins.filter(Boolean):[];let parentOrigin="";try{parentOrigin=document.referrer?new URL(document.referrer).origin:""}catch{}if(allowed.length&&parentOrigin&&!allowed.includes(parentOrigin)){setEmbedBlocked(true);return}const send=()=>window.parent.postMessage({type:"hl-booking-resize",slug,height:Math.ceil(document.documentElement.scrollHeight)},"*");send();const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(send):null;observer?.observe(document.documentElement);window.addEventListener("load",send);return()=>{observer?.disconnect();window.removeEventListener("load",send)}},[embedded,engine,slug,step,regretOpen])
  useEffect(()=>{
    if(!siteRequest || !engine || busy || !["search","rooms"].includes(step))return
    setFilter(current=>({...current,types:siteRequest.type?[siteRequest.type]:[]}))
  },[siteRequest,engine])
  useEffect(()=>{
    if(!onInventory)return
    if(step!=="rooms"||busy||error){onInventory(null);return}
    onInventory({rooms,checkIn:form.checkIn,checkOut:form.checkOut,guests:form.guests,currency})
  },[onInventory,step,busy,error,rooms,form.checkIn,form.checkOut,form.guests,currency])
  async function search(next=form,filters=filter){if(previewConfig||busy)return;setError("");if(!isDate(next.checkIn)||!isDate(next.checkOut)||next.checkIn<minDate||next.checkIn>maxDate||nights(next.checkIn,next.checkOut)<minStay)return setError("Revisá las fechas y la estadía mínima de "+minStay+(minStay===1?" noche.":" noches."));const split=preferences(engine).mode==="split";if(split&&!bookingParty(next.guests,filters.kids,filters.childAges,engine.child_free_through_months??36))return setError("Completá las edades y revisá que cada menor sin plaza tenga un adulto.");setBusy(true);try{const qs=publicSearchParams(next,filters,split),r=await fetch(`/api/public/booking/${encodeURIComponent(slug)}/availability?${qs}`,{cache:"no-store"}),j=await r.json();if(!r.ok)throw new Error(j.error);if(cart.length&&step==="rooms"&&next.promoCode===form.promoCode&&next.checkIn===form.checkIn&&next.checkOut===form.checkOut&&j.currency&&j.currency!==currency)throw Error("Cambió la moneda. Reiniciá la búsqueda.");setRequestId("");setForm(next);setFilter(filters);setRooms(j.rooms||[]);setRateCurrency(j.currency||engine?.currency||"ARS");if(next.checkIn!==form.checkIn||next.checkOut!==form.checkOut||next.promoCode!==form.promoCode||step==="search")setCart([]);setAccepted(false);setStep("rooms")}catch(e){setError(e.message||"No se pudo consultar disponibilidad.")}finally{setBusy(false)}}
  async function confirm(event){event.preventDefault();if(previewConfig||!selected||busy||submitLock.current)return;const quote=bookingQuotePayload(selected,currency);if(!quote||cart.some(o=>!bookingQuotePayload(o,currency)))return setError("No hay un precio final válido. Volvé a buscar disponibilidad.");if(!canConfirm){setTouched({firstName:true,lastName:true,email:true,phone:true});return setError(paymentAvailable?"Completá los datos obligatorios y aceptá las condiciones.":"El pago anticipado aún no está disponible. Contactá al hotel.");}submitLock.current=true;setError("");setBusy(true);let key=requestId;if(!key){key=makeRequestId();setRequestId(key)}try{const r=await fetch(`/api/public/booking/${encodeURIComponent(slug)}/book`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({check_in:form.checkIn,check_out:form.checkOut,guests:selected.guests,items:bookingLines(cart,currency),firstName:form.firstName,lastName:form.lastName,nationality:form.nationality,gender:form.gender,taxId:form.taxId,companyTax:form.companyTax,arrival:form.arrival,company:form.company,requests:form.requests,name:form.name.trim(),email:form.email.trim(),phone:form.phone.trim(),accepted_terms:accepted,...quote,...bookingBedPayload(selected),room_type:selected.type,rate_plan_id:selected.rate_plan_id||"",promo_code:form.promoCode||"",expected_plan_policy:selected.cancellation_policy||null,request_id:key})}),j=await r.json();if(!r.ok){if(j.code==="PRICE_CHANGED"||j.code==="UNIT_CHANGED"){setCart([]);setAccepted(false);setRooms([]);setRequestId("");setStep("search")}throw new Error(j.error)}setResult(j);setStep("success")}catch(e){setError(e.message||"No se pudo confirmar la reserva.")}finally{submitLock.current=false;setBusy(false)}}
  async function sendRegret(event){event.preventDefault();if(previewConfig)return;setRegretError("");setRegretBusy(true);try{const r=await fetch(`/api/public/booking/${encodeURIComponent(slug)}/regret`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(regretForm)}),j=await r.json();if(!r.ok)throw new Error(j.error);setRegretResult(j)}catch(e){setRegretError(e.message||"No se pudo registrar la solicitud.")}finally{setRegretBusy(false)}}
  function openRegret(){setRegretError("");setRegretResult(null);setRegretForm(current=>({...current,name:current.name||form.name,email:current.email||form.email,reservation_code:current.reservation_code||result?.numero_reserva||""}));setRegretOpen(true)}
  const colors=bookingColors(engine),selectedTotal=sumMoney(cart)
  const paymentText=paymentAvailable?"Pagás en el alojamiento":"Esta tarifa requiere pago anticipado"
  const policyRules=Array.isArray(cancellationPolicy?.cancellation_rules)?[...cancellationPolicy.cancellation_rules].sort((a,b)=>Number(b.min_days_before||0)-Number(a.min_days_before||0)):[]
  if(embedBlocked)return <main className={`${s.shell} ${s.embedded}`}><div className={s.errorCard}>Este dominio no está autorizado para mostrar el motor de reservas. Revisá “Sitios autorizados” en Habitación Llena.</div></main>
  if(!engine&&!error)return <main className={`${s.shell} ${embedded?s.embedded:""}`}><div className={s.loading}>Cargando disponibilidad…</div></main>
  if(!engine)return <main className={`${s.shell} ${embedded?s.embedded:""}`}><div className={s.errorCard}>{error}</div></main>
  const currentStep=flowSteps.findIndex(([key])=>key===step)
  function remove(index){setCart(v=>v.filter((_,i)=>i!==index));setRequestId("");setAccepted(false);setError("")}
  function pick(room,occupancy){setCart(v=>!room?[]:canAdd(v,room,engine)?[...v,{...room,guests:occupancy?.guests??form.guests,children:occupancy?.kids??filter.kids,childAges:preferences(engine).mode==="split"?(occupancy?.childAges??filter.childAges):undefined}]:v);setRequestId("");setAccepted(false);setTouched({});setError("")}
  const finder=<BookingFinder linkType={initialSearch?.roomType} initialDates={initialSearch} siteLabel={siteLabel} siteMode={!!onInventory} {...{engine,form,setForm,rooms,busy,search,minDate,maxDate,minStay,addDays,dateLabel,slug,selected,cart,remove,pick,money,currency,paymentText,filter,setFilter}}
    nights={stayNights} preview={!!previewConfig} results={step==="rooms"}
    proceed={()=>{if(selected&&!busy)setStep("guest")}} editDates={()=>{if(cart.length&&!window.confirm("¿Quitar las habitaciones y reiniciar la búsqueda?"))return;pick(null);setStep("search")}}/>
  return <main className={`${s.shell} ${embedded?s.embedded:""}`} data-booking-modern="" data-hl-embedded={embedded?"yes":"no"} style={colors}>
    <style>{modernStyles}</style>
    <section className={s.card}>
      <BookingBrandHeader compact={!!onInventory} label={engine.city||""} name={engine.name} logo={engine.logo_url}>{previewConfig?<span className={s.secure}>Vista previa privada</span>:<span className={s.secure}>{engine.currency||"ARS"}</span>}{!previewConfig&&engine.withdrawal_button_enabled!==false?<button type="button" onClick={openRegret} style={{minHeight:36,padding:"0 12px",border:"1px solid #c3cfdb",borderRadius:9,background:"#fff",color:"#173754",font:"inherit",fontSize:10.5,fontWeight:900,letterSpacing:".02em",cursor:"pointer"}}>BOTÓN DE ARREPENTIMIENTO</button>:null}</BookingBrandHeader>
      {step==="search"&&onInventory&&<div className={s.body}>{finder}</div>}
      {step==="search"&&!onInventory&&<div className="hl-book-hero" data-photo={Boolean(gallery.length)}>{gallery.length>0&&<img src={gallery[photoIndex%gallery.length]} alt="" fetchPriority="high"/>}{finder}{gallery.length>1&&<div className="hl-book-gallery" aria-label="Galería del alojamiento"><button type="button" aria-label="Foto anterior" onClick={()=>setPhotoIndex(i=>(i+gallery.length-1)%gallery.length)}>‹</button><span aria-live="polite">{photoIndex%gallery.length+1} / {gallery.length}</span><button type="button" aria-label="Foto siguiente" onClick={()=>setPhotoIndex(i=>(i+1)%gallery.length)}>›</button></div>}</div>}
      {step!=="search"&&<nav ref={progressRef} tabIndex={-1} className="hl-book-steps" data-stage={step} aria-label="Progreso de la reserva"><ol>{flowSteps.map(([key,label],index)=><li key={key} data-current={index===currentStep} data-complete={index<currentStep} aria-current={index===currentStep?"step":undefined}><span aria-hidden="true">{index<currentStep?"✓":index+1}</span><b>{label}</b></li>)}</ol></nav>}
      {step==="search"&&!onInventory&&<PropertyOverview engine={engine} gallery={gallery}/>}
      {step==="rooms"&&<div className={s.body}>{finder}</div>}
      {step==="guest"&&selected?<form className={s.body} onSubmit={confirm}>
       <div style={{display:"grid",gap:14}}>
        {cart.map((line,i)=>{
         const policy=line.cancellation_policy||engine.default_cancellation_policy
         return <section key={i}>
          <b>Habitación {line.unit_name||i+1} · {line.rate_plan_name||"Tarifa estándar"}</b>
          {preferences(engine).mode==="split"&&<p>{partyLabel(line.guests,line.children,true)}</p>}
          <BookingStaySummary selected={line} checkIn={dateLabel(form.checkIn)} checkOut={dateLabel(form.checkOut)} nights={stayNights} guests={line.guests} currency={currency} money={money} onChange={()=>setStep("rooms")} busy={busy}/>
          {cart.length>1&&policy&&<details style={{padding:"12px 0"}}><summary>{policy.name||"Política de cancelación"}</summary>
           <p>{policy.description}</p>{(policy.cancellation_rules||[]).map((r,j)=><p key={j}>{r.min_days_before||0} días antes · {chargeLabel(r,currency,money)}</p>)}
           <p>No presentación: {chargeLabel(policy.no_show_rule,currency,money)} · Salida anticipada: {chargeLabel(policy.early_checkout_rule,currency,money)}</p></details>}
         </section>
        })}
        {cart.length>1&&<p>Vas a confirmar las {cart.length} habitaciones juntas. Cada una tendrá su propio número y enlace de gestión.</p>}
       </div>
       <div className={s.contactHead}><h2>Datos del titular</h2><small>Los campos marcados con * son obligatorios.</small></div><div className={s.guestGrid}>{[["firstName","Nombre","text","given-name","Nombre",80],["lastName","Apellido","text","family-name","Apellido",80],["email","Correo electrónico","email","email","tu@email.com",180],["phone","Teléfono","tel","tel","+54 9…",80]].map(([key,label,type,autoComplete,placeholder,maxLength])=><label key={key}>{label} {key==="phone"&&settings.phoneRequired===false?"(opcional)":<span className={s.required}>*</span>}<input required={key!=="phone"||settings.phoneRequired!==false} type={type} autoComplete={autoComplete} maxLength={maxLength} value={form[key]||""} aria-invalid={Boolean(touched[key]&&contactIssues[key])} aria-describedby={touched[key]&&contactIssues[key]?"booking-error-"+key:undefined} onBlur={()=>markTouched(key)} onChange={e=>{setError("");const value=e.target.value;setForm(v=>{const next={...v,[key]:value};return {...next,name:[next.firstName,next.lastName].map(x=>String(x||"").trim()).join(" ")}})}} placeholder={placeholder}/>{touched[key]&&contactIssues[key]&&<small className={s.fieldError} id={"booking-error-"+key}>{contactIssues[key]}</small>}</label>)}<label>Huéspedes<input readOnly aria-readonly="true" value={people(cart)}/><small className={s.fieldHint}>Total de todas las habitaciones.</small></label>
       {[["nationality","Nacionalidad",70],["gender","Género",50],["taxId","Identificación fiscal del titular",40],["companyTax","Identificación fiscal de la empresa",40]].map(([k,title,max])=>settings[k]&&<label key={k}>{title} (opcional)<input autoComplete="off" maxLength={max} value={form[k]||""} onChange={e=>setForm({...form,[k]:e.target.value})}/></label>)}
       {settings.arrival&&<label>Hora estimada de llegada<select style={{padding:12,borderRadius:10,border:"1px solid #cbd5e1",background:"white",font:"inherit"}} value={form.arrival||""} onChange={e=>setForm({...form,arrival:e.target.value})}><option value="">A confirmar</option>{hours.filter(h=>!settings.blockedHours?.includes(h)).flatMap(h=>[h+":00",h+":30"]).map(t=><option key={t} value={t}>{hourLabel(t,settings.clock)}</option>)}</select></label>}
       {settings.company&&<label>Empresa (opcional)<input autoComplete="organization" maxLength={100} value={form.company||""} onChange={e=>setForm({...form,company:e.target.value})}/></label>}
       {settings.requests&&<label style={{gridColumn:"1/-1"}}>Pedidos especiales (sujetos a disponibilidad)<textarea style={{padding:12,borderRadius:10,border:"1px solid #cbd5e1",font:"inherit",width:"100%"}} rows={3} maxLength={400} value={form.requests||""} onChange={e=>setForm({...form,requests:e.target.value})}/></label>}</div><div style={{marginTop:16,padding:14,border:"1px solid #e4e7ec",borderRadius:12,fontSize:12,lineHeight:1.55}}><div className={s.paymentMode}><b>{paymentText}</b><strong>{money(selectedTotal)}</strong><small>{paymentAvailable?"Sin cobro online al confirmar. Abonás según las condiciones del hotel.":"El checkout online todavía no está disponible. Consultá al alojamiento para reservar."}</small>{paymentAvailable&&engine.checkout_payment_message?<p className={s.checkoutPaymentNote}>{engine.checkout_payment_message}</p>:null}</div>{cart.length>1?null:cancellationPolicy?<div style={{marginTop:10,paddingTop:10,borderTop:"1px solid #eceef2"}}><strong style={{display:"block"}}>Política de cancelación · {cancellationPolicy.name}</strong>{cancellationPolicy.description?<p style={{margin:"5px 0"}}>{cancellationPolicy.description}</p>:null}{policyRules.map((rule,index)=><small key={index} style={{display:"block",marginTop:3}}>{Number(rule.min_days_before||0)>0?`Con ${rule.min_days_before} días o más antes del check-in`:`Cancelación tardía`}: {chargeLabel(rule,currency,money)}</small>)}<small style={{display:"block",marginTop:4}}>No Show: {chargeLabel(cancellationPolicy.no_show_rule,currency,money)} · Checkout anticipado: {chargeLabel(cancellationPolicy.early_checkout_rule,currency,money)}</small></div>:engine.cancellation_policy?<p style={{margin:"6px 0 0"}}>{engine.cancellation_policy}</p>:null}<label style={{display:"flex",gap:8,alignItems:"flex-start",marginTop:10}}><input required={settings.termsRequired!==false} type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)} style={{marginTop:2}}/><span>Acepto las condiciones de la reserva {settings.termsRequired===false?"(opcional)":<span className={s.required}>*</span>}{engine.terms_url?<a href={engine.terms_url} target="_blank" rel="noreferrer"> · Términos</a>:null}{engine.privacy_url?<a href={engine.privacy_url} target="_blank" rel="noreferrer"> · Privacidad</a>:null}</span></label></div><p className={s.confirmHint} role="status">{!paymentAvailable?"Contactá al hotel para coordinar el pago.":canConfirm?"Todo listo para confirmar.":Object.keys(contactIssues).length?"Completá los datos obligatorios para continuar.":"Aceptá las condiciones para confirmar."}</p><div className={s.actions}><button type="button" disabled={busy} className={s.back} onClick={()=>setStep("rooms")}>Volver</button><button type="submit" className={s.primary} disabled={busy||!canConfirm||!bookingQuotePayload(selected,currency)}>{busy?"Confirmando…":cart.length>1?"Confirmar "+cart.length+" habitaciones":"Confirmar reserva"}</button></div></form>:null}
      {step==="success"&&result?<div className={`${s.body} ${s.success}`}><span className={s.check}>✓</span><small>RESERVA CONFIRMADA</small><h2>¡Listo, {form.name.split(" ")[0]||""}!</h2><p>{engine.confirmation_message||"Tu reserva quedó registrada directamente en el hotel."}</p>{result.bookings?.length>1?<div style={{display:"grid",gap:12}}>
        <b>Referencia {result.reference} · {result.bookings.length} habitaciones</b>
        {result.bookings.map(o=><div className={s.confirmBox} key={o.id}><b>{o.room_type} {o.unit_name} · Nº {o.numero_reserva||o.id}</b>
         <small>{o.check_in} → {o.check_out} · {o.guests} {Number(o.guests)===1?"huésped":"huéspedes"}</small><strong>{money(o.total)}</strong><small>{o.cancellation_policy?.name}</small>
         {o.manage_token&&<a href={`/book/${slug}/manage/${o.manage_token}`}>Gestionar esta habitación →</a>}</div>)}
        <strong>Total de la estadía · {money(result.total)}</strong>
       </div>:<><div className={s.confirmBox}><span>Número de reserva</span><b>{result.numero_reserva||result.id}</b><small>{result.room_type} {result.unit_name} · {labelFromRooming(result.rooming||selected?.rooming)} · {result.check_in} → {result.check_out}</small><strong>{money(result.total)}</strong></div>{result.cancellation_policy?<div style={{margin:"12px auto 0",maxWidth:520,padding:12,border:"1px solid #e5e7eb",borderRadius:10,textAlign:"left",fontSize:11,lineHeight:1.5}}><b>{result.cancellation_policy.name||"Política de cancelación"}</b><p style={{margin:"4px 0 0"}}>{result.cancellation_policy.description||"Las condiciones quedaron guardadas junto con tu reserva."}</p></div>:null}{result.manage_token?<a href={`/book/${slug}/manage/${result.manage_token}`} style={{display:"inline-flex",alignItems:"center",justifyContent:"center",minHeight:42,padding:"0 16px",marginTop:14,borderRadius:11,background:"#182033",color:"#fff",fontSize:12,fontWeight:850,textDecoration:"none"}}>Ver y gestionar mi reserva</a>:null}</>}<p>{result.email_sent?"Te enviamos la confirmación por correo.":"Guardá los datos de tu reserva. No pudimos verificar el envío del correo."}</p><p className={s.confirmHint}>No se realizó ningún cobro online. El pago queda pendiente en el alojamiento.</p></div>:null}
      {error?<div role="alert" className={s.error}>{error}</div>:null}
      <footer className={s.footer}><span>{previewConfig?"Vista previa sin reservas":"Precios en "+(engine.currency||"ARS")}</span><span>Operado con Habitación Llena</span></footer>
    </section>
    {regretOpen?<div style={{position:"fixed",inset:0,zIndex:400,display:"grid",placeItems:"center",padding:16,background:"rgba(10,18,32,.42)",backdropFilter:"blur(10px)"}} onMouseDown={event=>event.target===event.currentTarget&&setRegretOpen(false)}><section style={{width:"min(560px,calc(100vw - 28px))",maxHeight:"88vh",overflow:"auto",padding:18,borderRadius:18,background:"#fff",color:"#172033",boxShadow:"0 28px 80px rgba(10,20,40,.28)"}}><div style={{display:"flex",justifyContent:"space-between",gap:14,alignItems:"flex-start"}}><div><small style={{fontSize:10,fontWeight:900,letterSpacing:".1em",color:"#a51f30"}}>BOTÓN DE ARREPENTIMIENTO</small><h2 style={{margin:"4px 0 0",fontSize:20}}>Solicitar revocación de compra</h2><p style={{margin:"6px 0 0",fontSize:11,lineHeight:1.5,color:"#667085"}}>Podés enviar la solicitud sin registrarte. Si tenés el número de reserva, agregalo para que el hotel pueda identificarla más rápido.</p></div><button type="button" onClick={()=>setRegretOpen(false)} style={{width:36,height:36,border:"1px solid #e4e7ec",borderRadius:9,background:"#fff",fontSize:18}}>×</button></div>{regretResult?<div style={{marginTop:16,padding:14,border:"1px solid #b7e4c7",borderRadius:12,background:"#f2fbf5"}}><b style={{display:"block",color:"#18794e"}}>Solicitud recibida</b><span style={{display:"block",marginTop:5,fontSize:12}}>Código: <strong>{regretResult.request_code}</strong></span><small style={{display:"block",marginTop:4,color:"#667085"}}>Guardá este código como constancia de tu solicitud.</small><button type="button" onClick={()=>setRegretOpen(false)} style={{marginTop:12,minHeight:38,padding:"0 14px",border:0,borderRadius:9,background:"#182033",color:"#fff",fontWeight:800}}>Cerrar</button></div>:<form onSubmit={sendRegret} style={{display:"grid",gap:10,marginTop:16}}><label style={{display:"grid",gap:5,fontSize:11,fontWeight:700}}>Nombre y apellido<input required value={regretForm.name} onChange={e=>setRegretForm(v=>({...v,name:e.target.value}))} style={{height:40,border:"1px solid #d0d5dd",borderRadius:9,padding:"0 10px"}}/></label><label style={{display:"grid",gap:5,fontSize:11,fontWeight:700}}>Email<input required type="email" value={regretForm.email} onChange={e=>setRegretForm(v=>({...v,email:e.target.value}))} style={{height:40,border:"1px solid #d0d5dd",borderRadius:9,padding:"0 10px"}}/></label><label style={{display:"grid",gap:5,fontSize:11,fontWeight:700}}>Número de reserva <span style={{fontWeight:500,color:"#667085"}}>(opcional)</span><input value={regretForm.reservation_code} onChange={e=>setRegretForm(v=>({...v,reservation_code:e.target.value}))} style={{height:40,border:"1px solid #d0d5dd",borderRadius:9,padding:"0 10px"}}/></label><label style={{display:"grid",gap:5,fontSize:11,fontWeight:700}}>Detalle <span style={{fontWeight:500,color:"#667085"}}>(opcional)</span><textarea rows="3" value={regretForm.detail} onChange={e=>setRegretForm(v=>({...v,detail:e.target.value}))} style={{border:"1px solid #d0d5dd",borderRadius:9,padding:10,resize:"vertical"}}/></label>{regretError?<div style={{padding:9,borderRadius:9,background:"#fff1f2",color:"#b42318",fontSize:11}}>{regretError}</div>:null}<div style={{display:"flex",justifyContent:"flex-end",gap:8,marginTop:4}}><button type="button" onClick={()=>setRegretOpen(false)} style={{height:40,padding:"0 14px",border:"1px solid #d0d5dd",borderRadius:9,background:"#fff"}}>Cancelar</button><button type="submit" disabled={regretBusy} style={{height:40,padding:"0 14px",border:"1px solid #a51f30",borderRadius:9,background:"#a51f30",color:"#fff",fontWeight:850}}>{regretBusy?"Enviando…":"Enviar solicitud"}</button></div></form>}</section></div>:null}
  </main>
}

const modernStyles = `
[data-booking-modern]{padding:24px;background:#f5f4f1;color:#17283c}
[data-booking-modern].${s.embedded}{padding:0;background:transparent}
[data-booking-modern] .${s.card}{width:min(1200px,100%);border-radius:18px;box-shadow:0 12px 50px #19283e0b;border-color:#e1e4e7}
[data-booking-modern] .${s.header}{padding:17px clamp(16px,3vw,34px);min-height:76px}
[data-booking-modern] .${s.brand}{min-width:0}
[data-booking-modern] .${s.brand} img,[data-booking-modern] .${s.brand}>span{width:54px;height:54px;flex:none}
[data-booking-modern] .${s.brand} h1{font-size:clamp(17px,2vw,22px);overflow-wrap:anywhere}
[data-booking-modern] .hl-book-hero{min-height:220px;position:relative;isolation:isolate;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:22px;text-align:center;background:linear-gradient(120deg,#15263a,#34485c);overflow:hidden;padding:clamp(22px,4vw,48px)}
[data-booking-modern] .hl-book-hero[data-photo=true]{min-height:clamp(390px,37vw,510px)}
[data-booking-modern] .hl-book-hero img{position:absolute;inset:0;z-index:-2;width:100%;height:100%;object-fit:cover}
[data-booking-modern] .hl-book-hero:after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(0deg,#081422e8 0%,#08142255 55%,transparent)}
[data-booking-modern] .hl-book-gallery{position:absolute;right:18px;top:18px;display:flex;align-items:center;gap:8px;color:#fff;background:#142338c9;padding:5px;border-radius:22px;font-size:12px;font-weight:650}
[data-booking-modern] .hl-book-gallery button{width:36px;height:36px;display:grid;place-items:center;border:1px solid #ffffff80;border-radius:50%;background:#ffffff20;color:#fff;font:inherit;font-size:24px;cursor:pointer}
[data-booking-modern] .hl-book-gallery button:focus-visible{outline:2px solid #fff;outline-offset:2px}
[data-booking-modern] .hl-book-steps:focus{outline:none}
[data-booking-modern] .hl-book-steps{padding:16px clamp(16px,3vw,34px);border-bottom:1px solid #e8ebef;background:#fff}
[data-booking-modern] .hl-book-steps[data-stage=rooms]{position:absolute;overflow:hidden;width:1px;height:1px;padding:0;border:0}
[data-booking-modern] .hl-book-steps ol{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
[data-booking-modern] .hl-book-steps li{display:flex;align-items:center;gap:8px;min-width:0;color:#697586;font-size:12px}
[data-booking-modern] .hl-book-steps li:not(:last-child):after{content:"";flex:1;height:1px;background:#dfe4e8}
[data-booking-modern] .hl-book-steps li>span{width:30px;height:30px;flex:none;display:grid;place-items:center;border:1px solid #dce2e8;border-radius:50%;font-weight:800}
[data-booking-modern] .hl-book-steps li[data-current=true]{color:#17283c}
[data-booking-modern] .hl-book-steps li[data-current=true]>span{background:#19283e;color:#fff;border-color:#19283e}
[data-booking-modern] .hl-book-steps li[data-complete=true]>span{background:#eaf4ef;color:#176b45;border-color:#c5e3d1}
[data-booking-modern] .${s.body}{padding:clamp(18px,3vw,34px)}
[data-booking-modern] .${s.lead} h2,[data-booking-modern] .${s.subhead} h2{font-size:clamp(23px,2.8vw,31px)}
[data-booking-modern] .${s.lead} p{font-size:14px;line-height:1.5;color:#58687a}
[data-booking-modern] .${s.searchGrid}{padding:16px;background:#faf9f7;border:1px solid #e2e6eb;border-radius:14px;grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,.75fr) minmax(145px,auto)}
[data-booking-modern] .${s.searchGrid} input{height:48px;font-weight:650}
[data-booking-modern] .${s.searchGrid}>button{min-height:48px;grid-column:auto}
[data-booking-modern] .${s.rateCalendar}{background:#f8fafb;border-radius:16px;box-shadow:none;padding:clamp(12px,2vw,22px)}
[data-booking-modern] .${s.calMain},[data-booking-modern] .${s.calAside}{background:#fff;border:1px solid #e1e6eb;border-radius:12px;box-shadow:none;backdrop-filter:none}
[data-booking-modern] .${s.rooms}{gap:14px}
[data-booking-modern] .${s.room}{padding:22px;gap:24px;border-radius:14px}
[data-booking-modern] .hl-book-room-info{flex:1;min-width:0}
[data-booking-modern] .hl-book-room-info h3{font-size:23px;line-height:1.2;margin:6px 0}
[data-booking-modern] .hl-book-room-info p{font-size:14px;line-height:1.55;color:#58687a}
[data-booking-modern] .hl-book-room-info span{font-size:13px}
[data-booking-modern] .hl-book-room-price{min-width:190px;font-size:24px;display:grid;gap:4px}
[data-booking-modern] .hl-book-room-price small{font-size:12px}
[data-booking-modern] .hl-book-select{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:11px 15px;margin-top:7px;background:#19283e;color:white;border-radius:9px;font-size:13px;font-weight:750}
[data-booking-modern] .hl-book-select span{color:inherit;font-size:17px}
[data-booking-modern] .${s.summary}{padding:20px;border:1px solid #e0e6eb;background:#f8fafb}
[data-booking-modern] .${s.summary} strong{font-size:24px}
[data-booking-modern] .${s.contactHead} h2{font-size:23px}
[data-booking-modern] .${s.guestGrid} input{min-height:48px}
[data-booking-modern] .${s.footer}{font-size:11px;padding:16px 24px}
@media(max-width:850px){[data-booking-modern] .${s.searchGrid}{grid-template-columns:1fr 1fr}[data-booking-modern] .${s.searchGrid}>button{grid-column:auto}}
@media(max-width:600px){[data-booking-modern]{padding:0}[data-booking-modern] .${s.card}{border-radius:0;border:0}[data-booking-modern] .${s.header}{gap:8px;padding:12px}[data-booking-modern] .${s.brand} img,[data-booking-modern] .${s.brand}>span{width:40px;height:40px}[data-booking-modern] .hl-book-hero{padding:68px 17px 30px}[data-booking-modern] .hl-book-steps{padding:12px 8px}[data-booking-modern] .hl-book-steps li{flex-direction:column;text-align:center;gap:4px;font-size:10px}[data-booking-modern] .hl-book-steps li:after{display:none}[data-booking-modern] .${s.searchGrid}{padding:12px;gap:10px}[data-booking-modern] .${s.searchGrid}>button{width:100%;padding:0 9px}[data-booking-modern] .${s.room}{flex-direction:column;align-items:stretch;padding:16px;gap:14px}[data-booking-modern] .hl-book-room-price{text-align:left;width:100%;min-width:0;border-top:1px solid #e1e6ee;padding-top:12px}[data-booking-modern] .hl-book-room-info h3{font-size:20px}}
@media(max-width:360px){[data-booking-modern] .${s.searchGrid}{grid-template-columns:1fr}[data-booking-modern] .hl-book-steps li{font-size:9px}}

[data-booking-modern]{padding:0;background:#f7f8fa}
[data-booking-modern] .${s.card}{width:100%;border:0;box-shadow:none;border-radius:0}
[data-booking-modern] .${s.body},[data-booking-modern] .hl-book-steps{width:min(1180px,100%);margin:auto}
[data-booking-modern] .${s.header}{min-height:68px;padding:10px clamp(14px,3vw,46px)}
[data-booking-modern] .${s.brand} img,[data-booking-modern] .${s.brand}>span{width:44px;height:44px}
[data-booking-modern] .${s.brand} h1{font-size:18px;letter-spacing:0}
[data-booking-modern] .hl-book-hero[data-photo=true]{min-height:clamp(330px,34vw,490px)}
[data-booking-modern] .hl-book-hero:after{background:rgba(12,25,45,.12)}
[data-booking-modern] .hl-book-gallery{right:16px;top:auto;bottom:14px;padding:2px;font-size:12px}
[data-booking-modern] .hl-book-gallery button{width:32px;height:32px}
@media(max-width:700px){
 [data-booking-modern] .hl-book-hero{padding:42px 14px 64px}
 [data-booking-modern] .${s.headerActions}{gap:6px}
 [data-booking-modern] .${s.headerActions} button{font-size:10px!important;padding:4px 8px!important}
}
`
