"use client"
import{useCallback,useEffect,useId,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{LAUNCH_PLAN,resolveCommercial}from"../../core/releaseProfile.mjs"
import{ADDONS,normalizeQuote}from"../../../marketing/planQuote.mjs"
import usePmsAutoRefresh from"../../core/usePmsAutoRefresh"
import PmsIcon from"../../components/shell/PmsIcons"
import s from"./subscription.module.css"
import GuestEmailUsage from"./GuestEmailUsage"
import CommercialBillingPanel from"./CommercialBillingPanel"

const STATUS={active:["Activo","good"],trialing:["En prueba","trial"],trial:["En prueba","trial"],grace:["Período de gracia","warn"],past_due:["Pago pendiente","warn"],canceled:["Cancelado","muted"],inactive:["Sin activar","muted"]}
const date=value=>value&&Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat("es-AR",{dateStyle:"medium"}).format(new Date(value)):null
const money=(amount,currency="ARS")=>new Intl.NumberFormat("es-AR",{style:"currency",currency,maximumFractionDigits:2}).format(amount)
const features=[["core_pms","Operación hotelera","Planning, reservas, motor directo y huéspedes","calendar"],["core_pms","Tarifas e informes","Disponibilidad y análisis de gestión","report"],["core_pms","Caja de recepción","Movimientos y arqueo diario","cash"],["finance","Finanzas","Cobros, gastos y gestión financiera","subscription"],["housekeeping","Housekeeping","Limpieza y estado de habitaciones","clean"],["core_pms","Equipo y soporte","Usuarios, permisos y ayuda","team"]]
const TABS=[["overview","Resumen","grid"],["email","Consumo de correos","message"],["billing","Pagos y facturación","subscription"],["addons","Módulos adicionales","services"]]
function Glyph({name}){return <span className={s.glyph}><PmsIcon name={name} size={19}/></span>}
function Status({text,tone="muted"}){return <span className={s.status} data-tone={tone}><i/>{text}</span>}
export default function SubscriptionPanel({propertyId,onSupport}){
 const[state,setState]=useState({propertyId:null,loading:true,snapshot:null,rooms:0,error:""}),[tab,setTab]=useState("overview")
 const tabId=useId()
 const revision=useRef(0)
 const selectTab=(next)=>setTab(next)
 function tabKeys(e,index){const n=TABS.length;const next=e.key==="ArrowRight"?(index+1)%n:e.key==="ArrowLeft"?(index+n-1)%n:e.key==="Home"?0:e.key==="End"?n-1:-1;if(next<0)return;e.preventDefault();selectTab(TABS[next][0]);e.currentTarget.parentElement?.children[next]?.focus()}
 const load=useCallback(async()=>{const id=++revision.current;setState(prev=>prev.propertyId===propertyId?{...prev,loading:true,error:""}:{propertyId,loading:true,snapshot:null,rooms:0,error:""});if(!propertyId){setState({propertyId,loading:false,snapshot:null,rooms:0,error:"No hay una propiedad seleccionada."});return}try{const[a,b]=await Promise.all([supabase.rpc("hl_property_subscription_snapshot",{p_property_id:propertyId}),supabase.from("habitaciones").select("id",{count:"exact",head:true}).eq("property_id",propertyId).eq("activa",true)]);if(a.error||a.data?.error||b.error||!a.data)throw Error("No se pudo consultar el plan de esta propiedad.");if(id===revision.current)setState({propertyId,loading:false,snapshot:a.data,rooms:b.count??0,error:""})}catch(e){if(id===revision.current)setState({propertyId,loading:false,snapshot:null,rooms:0,error:e.message||"No se pudo consultar la suscripción."})}},[propertyId])
 useEffect(()=>{setTab("overview");load();return()=>{revision.current++}},[load])
 usePmsAutoRefresh(propertyId,load,["hotel_subscriptions","hotel_feature_entitlements","habitaciones"])
 if(state.propertyId!==propertyId)return <div className={s.notice} role="status">Consultando tu suscripción…</div>
 if(state.error)return <div className={s.notice} role="alert"><b>{state.error}</b><button type="button" onClick={load}>Reintentar</button></div>
 if(!state.snapshot)return <div className={s.notice} role="status">Consultando tu suscripción…</div>
 const sub=state.snapshot.subscription||null,base=sub?.plan_code===LAUNCH_PLAN.code,commercial=resolveCommercial(state.snapshot),modules=commercial?.modules
 const [status,tone]=sub?(STATUS[sub.status]||["Estado por confirmar","muted"]):["Acceso existente","muted"]
 const trial=["trial","trialing"].includes(sub?.status),deadline=trial?date(sub.trial_ends_at):date(sub?.renews_at)
 const trialDays=trial&&deadline?Math.max(0,Math.ceil((Date.parse(sub.trial_ends_at)-Date.now())/86400000)):null
 const limit=Number(sub?.room_limit)||(base?LAUNCH_PLAN.roomLimit:0),price=sub?.price_amount!=null&&Number.isFinite(Number(sub.price_amount))?Number(sub.price_amount):null,currency=sub?.price_currency||LAUNCH_PLAN.currency,cycle=sub?.billing_cycle==="annual"?"por año":sub?.billing_cycle==="monthly"?"por mes":""
 const planName=sub?(base?LAUNCH_PLAN.label:({essential:"Essential",pro:"Pro",total:"Total",custom:"Personalizado"}[sub.plan_code]||sub.plan_code||"Plan asignado")):"Acceso actual"
 const modulesEnabled=features.filter(([code])=>modules?.[code]===true)
 const addonsEnabled=ADDONS.filter(a=>modules?.[a.id]===true)
 const tabsProps=id=>({role:"tabpanel",id:tabId+"-panel-"+id,"aria-labelledby":tabId+"-tab-"+id,hidden:tab!==id,className:s.tabPanel,tabIndex:0})
 return <div className={s.page} aria-busy={state.loading}>
  <div className={s.workspaceHead}><div><h2>Mi suscripción</h2><p>Tu plan, consumo y pagos en un solo lugar.</p></div><Status text={status} tone={tone}/></div>
  <div className={s.tabs} role="tablist" aria-label="Secciones de mi suscripción">{TABS.map(([id,label,icon],index)=><button key={id} id={tabId+"-tab-"+id} type="button" role="tab" aria-selected={tab===id} aria-controls={tabId+"-panel-"+id} tabIndex={tab===id?0:-1} onClick={()=>selectTab(id)} onKeyDown={e=>tabKeys(e,index)}><PmsIcon name={icon} size={17}/>{label}</button>)}</div>
  <div {...tabsProps("overview")}>
  <section className={s.summary} aria-label="Resumen de suscripción">
   <article className={s.plan}><div className={s.planTop}><Glyph name="subscription"/></div><small>Plan de la propiedad</small><h2>{planName}</h2><div className={s.price}>{price!==null?<>{money(price,currency)} <span>{currency} {cycle}</span></>:<span className={s.noPrice}>Sin tarifa asignada</span>}</div><p>{sub?"Condiciones registradas para esta propiedad.":"Tu propiedad conserva el acceso existente, sin un plan comercial asignado."}</p></article>
   <article className={s.stat}><Glyph name="portfolio"/><small>Habitaciones activas</small><strong>{state.rooms}{limit?<span> / {limit}</span>:null}</strong>{limit?<><div className={s.usage} role="progressbar" aria-label="Capacidad del plan" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(state.rooms,limit)}><i style={{width:Math.min(100,state.rooms/limit*100)+"%"}} data-over={state.rooms>limit}/></div><p>{state.rooms>limit?state.rooms-limit+" por encima del límite registrado":limit-state.rooms+" disponibles dentro del plan"}</p></>:<p>Sin límite comercial asignado.</p>}</article>
   <article className={s.stat}><Glyph name="calendar"/><small>{trial?"Vencimiento de prueba":"Próxima renovación"}</small><strong className={s.dateValue}>{deadline||"No programada"}</strong><p>{trialDays!==null?trialDays+" días restantes":sub&&cycle?"Ciclo "+(cycle==="por año"?"anual":"mensual"):"Sin fecha registrada"}</p></article>
  </section>
   <section className={s.card}><header><h2>Servicios de tu propiedad</h2><span>{modules?modulesEnabled.length+" áreas habilitadas":"Estado no disponible"}</span></header><div className={s.features}>{features.map(([code,title,desc,icon])=><div className={s.feature} key={title}><Glyph name={icon}/><div><b>{title}</b><small>{desc}</small></div><span className={s.featureState} data-enabled={modules?.[code]===true}>{modules?modules[code]===true?"Habilitado":"No habilitado":"Sin confirmar"}</span></div>)}</div></section>
   {!sub?<section className={s.reference}><div><b>¿Querés contratar un plan?</b><p>Referencia comercial desde <strong>{money(normalizeQuote(5).base,LAUNCH_PLAN.currency)} ARS/mes</strong> hasta 5 habitaciones · {LAUNCH_PLAN.trialDays} días de prueba. No es un cargo aplicado a tu propiedad.</p></div>{onSupport?<button type="button" className={s.action} onClick={onSupport}>Consultar condiciones</button>:null}</section>:null}
   <div className={s.quickLinks}><button type="button" className={s.action} onClick={()=>{selectTab("email");requestAnimationFrame(()=>document.getElementById(tabId+"-tab-email")?.focus())}}>Ver consumo de correos <span aria-hidden="true">›</span></button><button type="button" className={s.action} onClick={()=>{selectTab("billing");requestAnimationFrame(()=>document.getElementById(tabId+"-tab-billing")?.focus())}}>Ver pagos y facturación <span aria-hidden="true">›</span></button></div>
  </div>
  <div {...tabsProps("email")}><GuestEmailUsage key={propertyId} propertyId={propertyId} detailed/></div>
  <div {...tabsProps("billing")}>
   <section className={s.card}><header><div><h2>Abono de Habitación Llena</h2><span>Pagos de tu sistema, no cobros a huéspedes.</span></div></header><dl className={s.billing}><div><dt>Importe registrado</dt><dd>{price!==null?money(price,currency)+" "+currency:"No asignado"}</dd></div><div><dt>Ciclo de facturación</dt><dd>{cycle==="por año"?"Anual":cycle==="por mes"?"Mensual":"Sin definir"}</dd></div><div><dt>Estado del plan</dt><dd>{status}</dd></div><div><dt>{trial?"Vencimiento de prueba":"Próxima renovación"}</dt><dd>{deadline||"No programada"}</dd></div></dl><CommercialBillingPanel key={propertyId} propertyId={propertyId} onSupport={onSupport}/></section>
  </div>
  <div {...tabsProps("addons")}>
   <section className={s.card}><header><div><h2>Módulos adicionales</h2><span>{modules?addonsEnabled.length+" con acceso habilitado en tu propiedad":"Estado de acceso no disponible"}. Precios mensuales de referencia en ARS; condiciones e impuestos a confirmar.</span></div></header><div className={s.addonGrid}>{ADDONS.map(a=><article key={a.id} className={s.addonItem}><Glyph name="services"/><div className={s.addonDescription}><b>{a.name}</b><small>{a.description}</small></div><div className={s.addonMeta}><strong>{a.monthly===null?"A cotizar":money(a.monthly,LAUNCH_PLAN.currency)}{a.monthly!==null&&<small>ARS / mes</small>}</strong><Status text={!modules?"Sin confirmar":modules[a.id]===true?"Acceso habilitado":a.status} tone={modules?.[a.id]===true?"good":"muted"}/></div></article>)}</div></section>
   <section className={s.reference}><div><b>¿Necesitás ampliar tu plan?</b><p>Los valores de catálogo no modifican tu abono actual. Los módulos en desarrollo o validación todavía no pueden contratarse en línea. Consultá con nuestro equipo.</p></div>{onSupport?<button type="button" className={s.action} onClick={onSupport}>Consultar módulos</button>:null}</section>
  </div>
 </div>
}
