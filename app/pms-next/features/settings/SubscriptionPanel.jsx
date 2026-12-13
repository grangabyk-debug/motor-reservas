"use client"
import{useCallback,useEffect,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{LAUNCH_PLAN,resolveCommercial}from"../../core/releaseProfile.mjs"
import{normalizeQuote}from"../../../marketing/planQuote.mjs"
import usePmsAutoRefresh from"../../core/usePmsAutoRefresh"
import PmsIcon from"../../components/shell/PmsIcons"
import s from"./subscription.module.css"
import GuestEmailUsage from"./GuestEmailUsage"

const STATUS={active:["Activo","good"],trialing:["En prueba","trial"],trial:["En prueba","trial"],grace:["Período de gracia","warn"],past_due:["Pago pendiente","warn"],canceled:["Cancelado","muted"],inactive:["Sin activar","muted"]}
const date=value=>value&&Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat("es-AR",{dateStyle:"medium"}).format(new Date(value)):null
const money=(amount,currency="ARS")=>new Intl.NumberFormat("es-AR",{style:"currency",currency,maximumFractionDigits:2}).format(amount)
const features=[["core_pms","Operación hotelera","Planning, reservas y huéspedes","calendar"],["core_pms","Tarifas e informes","Disponibilidad y análisis de gestión","report"],["core_pms","Caja de recepción","Movimientos y arqueo diario","cash"],["finance","Finanzas","Cobros, gastos y gestión financiera","subscription"],["housekeeping","Housekeeping","Limpieza y estado de habitaciones","clean"],["core_pms","Equipo y soporte","Usuarios, permisos y ayuda","team"]]
const future=[["Channel Manager","Sincronización de canales de venta","link"],["Motor de reservas","Reservas directas desde tu web","calendar"],["Facturación electrónica","Integración fiscal","booking"],["Revenue Management","Optimización de tarifas","rates"],["Inteligencia hotelera","Análisis comercial avanzado","report"],["Mantenimiento e inventario","Tareas e insumos","wrench"]]
function Glyph({name}){return <span className={s.glyph}><PmsIcon name={name} size={19}/></span>}
function Status({text,tone="muted"}){return <span className={s.status} data-tone={tone}><i/>{text}</span>}
export default function SubscriptionPanel({propertyId,onSupport}){
 const[state,setState]=useState({loading:true,snapshot:null,rooms:0,error:""}),[expanded,setExpanded]=useState(false)
 const revision=useRef(0)
 const load=useCallback(async()=>{const id=++revision.current;setState(prev=>({...prev,loading:true,error:""}));if(!propertyId){setState({loading:false,snapshot:null,rooms:0,error:"No hay una propiedad seleccionada."});return}try{const[a,b]=await Promise.all([supabase.rpc("hl_property_subscription_snapshot",{p_property_id:propertyId}),supabase.from("habitaciones").select("id",{count:"exact",head:true}).eq("property_id",propertyId).eq("activa",true)]);if(a.error||a.data?.error||b.error||!a.data)throw Error("No se pudo consultar el plan de esta propiedad.");if(id===revision.current)setState({loading:false,snapshot:a.data,rooms:b.count??0,error:""})}catch(e){if(id===revision.current)setState({loading:false,snapshot:null,rooms:0,error:e.message||"No se pudo consultar la suscripción."})}},[propertyId])
 useEffect(()=>{load();return()=>{revision.current++}},[load])
 usePmsAutoRefresh(propertyId,load,["hotel_subscriptions","hotel_feature_entitlements","habitaciones"])
 if(state.error)return <div className={s.notice} role="alert"><b>{state.error}</b><button type="button" onClick={load}>Reintentar</button></div>
 if(!state.snapshot)return <div className={s.notice} role="status">Consultando tu suscripción…</div>
 const sub=state.snapshot.subscription||null,base=sub?.plan_code===LAUNCH_PLAN.code,commercial=resolveCommercial(state.snapshot),modules=commercial?.modules
 const [status,tone]=sub?(STATUS[sub.status]||["Estado por confirmar","muted"]):["Acceso existente","muted"]
 const trial=["trial","trialing"].includes(sub?.status),deadline=trial?date(sub.trial_ends_at):date(sub?.renews_at)
 const trialDays=trial&&deadline?Math.max(0,Math.ceil((Date.parse(sub.trial_ends_at)-Date.now())/86400000)):null
 const limit=Number(sub?.room_limit)||(base?LAUNCH_PLAN.roomLimit:0),price=sub?.price_amount!=null&&Number.isFinite(Number(sub.price_amount))?Number(sub.price_amount):null,currency=sub?.price_currency||LAUNCH_PLAN.currency,cycle=sub?.billing_cycle==="annual"?"por año":sub?.billing_cycle==="monthly"?"por mes":""
 const planName=sub?(base?LAUNCH_PLAN.label:({essential:"Essential",pro:"Pro",total:"Total",custom:"Personalizado"}[sub.plan_code]||sub.plan_code||"Plan asignado")):"Acceso actual"
 const modulesEnabled=features.filter(([code])=>modules?.[code]===true)
 return <div className={s.page} aria-busy={state.loading}>
  <section className={s.summary} aria-label="Resumen de suscripción">
   <article className={s.plan}><div className={s.planTop}><Glyph name="subscription"/><Status text={status} tone={tone}/></div><small>Plan de la propiedad</small><h2>{planName}</h2><div className={s.price}>{price!==null?<>{money(price,currency)} <span>{currency} {cycle}</span></>:<span className={s.noPrice}>Sin tarifa asignada</span>}</div><p>{sub?"Condiciones registradas para esta propiedad.":"Tu propiedad conserva el acceso existente, sin un plan comercial asignado."}</p></article>
   <article className={s.stat}><Glyph name="portfolio"/><small>Habitaciones activas</small><strong>{state.rooms}{limit?<span> / {limit}</span>:null}</strong>{limit?<><div className={s.usage} role="progressbar" aria-label="Capacidad del plan" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(state.rooms,limit)}><i style={{width:Math.min(100,state.rooms/limit*100)+"%"}} data-over={state.rooms>limit}/></div><p>{state.rooms>limit?state.rooms-limit+" por encima del límite registrado":limit-state.rooms+" disponibles dentro del plan"}</p></>:<p>Sin límite comercial asignado.</p>}</article>
   <article className={s.stat}><Glyph name="calendar"/><small>{trial?"Vencimiento de prueba":"Próxima renovación"}</small><strong className={s.dateValue}>{deadline||"No programada"}</strong><p>{trialDays!==null?trialDays+" días restantes":sub&&cycle?"Ciclo "+(cycle==="por año"?"anual":"mensual"):"Sin fecha registrada"}</p></article>
  </section>
  <div className={s.contentGrid}>
   <section className={s.card}><header><h2>Servicios de tu propiedad</h2><span>{modules?modulesEnabled.length+" habilitados":"Estado no disponible"}</span></header><div className={s.features}>{features.map(([code,title,desc,icon])=><div className={s.feature} key={title}><Glyph name={icon}/><div><b>{title}</b><small>{desc}</small></div><span className={s.featureState} data-enabled={modules?.[code]===true}>{modules?modules[code]===true?"Habilitado":"No habilitado":"Sin confirmar"}</span></div>)}</div></section>
   <div className={s.side}>
    <GuestEmailUsage propertyId={propertyId}/>
    <section className={s.card}><header><h2>Facturación del servicio</h2></header><dl className={s.billing}><div><dt>Importe registrado</dt><dd>{price!==null?money(price,currency)+" "+currency:"No asignado"}</dd></div><div><dt>Ciclo</dt><dd>{cycle==="por año"?"Anual":cycle==="por mes"?"Mensual":"Sin definir"}</dd></div><div><dt>Estado del plan</dt><dd>{status}</dd></div></dl><div className={s.billingNote}><PmsIcon name="booking" size={18}/><div><b>Comprobantes y pagos</b><p>La consulta de facturas y la contratación en línea todavía no están habilitadas. No se generan cargos desde esta pantalla.</p></div></div>{onSupport?<button className={s.support} type="button" onClick={onSupport}>Consultar facturación <span aria-hidden="true">›</span></button>:null}</section>
    {!sub?<section className={s.card}><header><h2>Plan comercial de referencia</h2></header><div className={s.offer}><b>{LAUNCH_PLAN.label}</b><strong>Desde {money(normalizeQuote(5).base,LAUNCH_PLAN.currency)} <span>{LAUNCH_PLAN.currency} / mes</span></strong><p>Hasta 5 habitaciones en el primer tramo · {LAUNCH_PLAN.trialDays} días de prueba. Cotización según la cantidad de habitaciones.</p><small>Precio de referencia, no es un cobro ni un límite aplicado a tu propiedad.</small></div>{onSupport?<button className={s.support} type="button" onClick={onSupport}>Consultar condiciones <span aria-hidden="true">›</span></button>:null}</section>:null}
   </div>
  </div>
  <section className={s.card}><header><div><h2>Próximas ampliaciones</h2><span>Módulos en preparación, sin contratación automática.</span></div><button type="button" className={s.toggle} aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?"Ocultar":"Ver módulos"} <span aria-hidden="true">{expanded?"⌃":"⌄"}</span></button></header>{expanded?<div className={s.future}>{future.map(([name,desc,icon])=><article key={name}><Glyph name={icon}/><div><b>{name}</b><small>{desc}</small></div><span>En preparación</span></article>)}</div>:null}</section>
 </div>
}
