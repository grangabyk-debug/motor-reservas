"use client"
import{useEffect,useState,useRef}from"react"
import{supabase}from"../../../../lib/supabase"
import PmsIcon from"../../components/shell/PmsIcons"
import s from"./subscription.module.css"
const money=n=>new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS"}).format(n/100)
const date=v=>v&&Number.isFinite(Date.parse(v))?new Intl.DateTimeFormat("es-AR",{dateStyle:"medium",timeZone:"America/Argentina/Buenos_Aires"}).format(new Date(v)):null
const paymentStatuses={approved:"Aprobado",pending:"Pendiente",rejected:"Rechazado",refunded:"Reembolsado",charged_back:"Contracargo",in_process:"En proceso",in_mediation:"En revisión",cancelled:"Cancelado",authorized:"Autorizado"}
const statuses={claimed:"Adhesión en revisión",uncertain:"Adhesión en revisión",pending:"Pendiente de autorización",authorized:"Medio de pago autorizado",paused:"Renovación pausada",cancelled:"Renovación cancelada",linked:"Adhesión registrada"}
async function call(propertyId,body,signal){
 const {data}=await supabase.auth.getSession()
 const token=data.session?.access_token
 if(!token)throw Error("Iniciá sesión nuevamente.")
 const r=await fetch("/api/platform/billing/checkout"+(body?"":"?property_id="+encodeURIComponent(propertyId)),{method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:"no-store",signal})
 if(r.status===403&&!body)return {enabled:false}
 const j=await r.json()
 if(!r.ok)throw Error(j.error||"No se confirmó la operación. Consultá soporte antes de repetir.")
 return j
}
function validCheckout(value){try{const u=new URL(value);return u.origin==="https://www.mercadopago.com.ar"&&!u.username&&!u.password&&u.pathname==="/subscriptions/checkout"&&/^[A-Za-z0-9_-]{1,128}$/.test(u.searchParams.get("preapproval_id")||"")}catch{return false}}
export default function CommercialBillingPanel({propertyId,onSupport}){
 const[state,setState]=useState({loading:true}),[accepted,setAccepted]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[cancelConfirm,setCancelConfirm]=useState(false),[notice,setNotice]=useState("")
 const revision=useRef(0)
 useEffect(()=>{const id=++revision.current,controller=new AbortController();setState({loading:true});setAccepted(false);setError("");call(propertyId,null,controller.signal).then(v=>{if(revision.current===id)setState(v)}).catch(()=>{if(revision.current===id&&!controller.signal.aborted)setState({failed:true})});return()=>{revision.current++;controller.abort()}},[propertyId])
 async function start(){
  if(busy||!accepted||!state.offer||state.offer.existing)return
  const id=revision.current,o=state.offer;setBusy(true);setError("")
  try{const j=await call(propertyId,{propertyId,confirmed:true,amountCents:o.amountCents,trialEndsAt:o.trialEndsAt,consentVersion:o.consentVersion});if(revision.current!==id)return;if(j.status!=="pending"||!validCheckout(j.checkout))throw Error("No se confirmó la adhesión.");window.location.assign(j.checkout)}
  catch(e){if(revision.current===id){setError(e.message);setAccepted(false);setState(v=>({...v,offer:v.offer?{...v.offer,existing:"uncertain"}:null}))}}
  finally{if(revision.current===id)setBusy(false)}
 }
 async function manage(action){
  if(busy||(action==="cancel"&&!cancelConfirm))return;
  const id=revision.current;setBusy(true);setError("");setNotice("");
  try{
   const j=await call(propertyId,{propertyId,action,confirmed:true});
   if(revision.current!==id)return;
   setNotice(j.status==="cancelled"?"Renovación cancelada. Se conserva el período abonado.":"Adhesión recuperada. Revisá su estado.");
   setCancelConfirm(false);
   setState(await call(propertyId));
  }catch(e){if(revision.current===id)setError(e.message)}
  finally{if(revision.current===id)setBusy(false)}
 }
 const o=state.offer,trial=o?.trialEndsAt&&Date.parse(o.trialEndsAt)>Date.now()
 return <div className={s.billingLayout}>
  <section className={s.billingSurface}><div className={s.billingNote}><span className={s.glyph}><PmsIcon name="subscription" size={20}/></span><div><h3>Medio de pago y comprobantes</h3>
  {state.loading?<p role="status">Consultando disponibilidad de contratación…</p>:state.failed?<p role="alert">No pudimos consultar el servicio de pagos. Consultá soporte.</p>:!state.enabled?<p>La contratación en línea todavía no está habilitada. No se generan cargos desde esta pantalla.</p>:!o?<p>No hay un contrato mensual disponible para adherir. Consultá las condiciones con soporte.</p>:o.existing?<p>{statuses[o.existing]||"Adhesión por confirmar"}. Autorizar un medio de pago no acredita una cuota. Consultá soporte si necesitás regularizar o cancelar.</p>:<p>Autorizá el abono mensual mediante el sitio oficial de Mercado Pago. No guardamos datos de tu tarjeta.</p>}</div></div>
  {state.enabled&&o&&!o.existing&&<div className={s.offer}><strong>{money(o.amountCents)} <span>ARS / mes</span></strong><p>{trial?"Tu prueba mantiene su vencimiento el "+date(o.trialEndsAt)+".":"El primer cobro se programará según las condiciones informadas por Mercado Pago."} La renovación es mensual hasta que solicites la cancelación.</p><label className={s.billingConsent}><input type="checkbox" checked={accepted} disabled={busy} onChange={e=>setAccepted(e.target.checked)}/> Acepto el importe mensual, la renovación automática y las condiciones indicadas.</label><button className={s.billingPrimary} type="button" disabled={!accepted||busy} onClick={start}>{busy?"Preparando adhesión…":"Adherir con Mercado Pago"}</button></div>}
  {state.enabled&&o?.canCancel&&<details className={s.offer}><summary>Administrar renovación</summary><p>Cancelar evita futuras renovaciones. No elimina datos ni devuelve pagos automáticamente.</p><label className={s.billingConsent}><input type="checkbox" checked={cancelConfirm} disabled={busy} onChange={e=>setCancelConfirm(e.target.checked)}/> Confirmo cancelar la renovación.</label><button type="button" disabled={busy||!cancelConfirm} onClick={()=>manage("cancel")}>{busy?"Consultando Mercado Pago…":o.cancellationRequested?"Comprobar cancelación":"Cancelar renovación"}</button></details>}
  {state.enabled&&o?.canRecover&&<div className={s.offer}><p>Hay una adhesión pendiente de verificación. No hace falta generar otra.</p><button type="button" disabled={busy} onClick={()=>manage("recover")}>Recuperar adhesión</button></div>}
  {notice&&<p role="status">{notice}</p>}
  {error&&<p role="alert">{error} No vuelvas a iniciar la adhesión hasta confirmar el estado.</p>}
  {onSupport&&<button className={s.support} type="button" onClick={onSupport}>Consultar facturación <span aria-hidden="true">›</span></button>}
  </section>
  <section className={s.billingSurface}><div className={s.billingNote}><span className={s.glyph}><PmsIcon name="booking" size={20}/></span><div><h3>Historial de pagos</h3><p>Registro de los abonos de tu propiedad.</p></div></div>
  {state.enabled&&Array.isArray(state.payments)?<div className={s.offer}>{state.payments.length===0?<div className={s.paymentEmpty}><PmsIcon name="booking" size={28}/><b>No hay pagos registrados</b><p>Los pagos registrados de esta propiedad aparecerán acá.</p></div>:<dl className={s.billingHistory}>{state.payments.map(p=><div key={p.reference}><dt>{date(p.updatedAt)} · {paymentStatuses[p.status]||"En revisión"}{p.refundedCents>0?<small>Devuelto: {money(p.refundedCents)}</small>:null}</dt><dd>{money(p.amountCents)}</dd></div>)}</dl>}</div>:<div className={s.paymentEmpty}><PmsIcon name="booking" size={28}/><b>{state.loading?"Consultando historial…":"Historial no disponible"}</b><p>{state.loading?"":"Consultá con soporte si necesitás información de tus pagos."}</p></div>}
  </section>
 </div>
}
