"use client"
import{useCallback,useEffect,useId,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{LAUNCH_PLAN,resolveCommercial}from"../../core/releaseProfile.mjs"
import{normalizeQuote}from"../../../marketing/planQuote.mjs"
import usePmsAutoRefresh from"../../core/usePmsAutoRefresh"
import PmsIcon from"../../components/shell/PmsIcons"
import s from"./subscription.module.css"
import GuestEmailUsage from"./GuestEmailUsage"
import CommercialBillingPanel from"./CommercialBillingPanel"
import AddonExplorer from"./AddonExplorer"
import{PlanSectionHero,PlanMetric}from"./SubscriptionDesign"

const STATUS={active:["Activo","good"],trialing:["En prueba","trial"],trial:["En prueba","trial"],grace:["Período de gracia","warn"],past_due:["Pago pendiente","warn"],canceled:["Cancelado","muted"],inactive:["Sin activar","muted"]}
const date=value=>value&&Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat("es-AR",{dateStyle:"medium"}).format(new Date(value)):null
const money=(amount,currency="ARS")=>new Intl.NumberFormat("es-AR",{style:"currency",currency,maximumFractionDigits:2}).format(amount)
const features=[["core_pms","Operación hotelera","Planning, reservas, grupos, huéspedes y conversaciones","calendar"],["maintenance","Mantenimiento","Órdenes de trabajo y reparaciones","wrench"],["purchasing","Inventario y compras","Proveedores y movimientos de stock","services"],["core_pms","Tarifas e informes","Disponibilidad y análisis de gestión","report"],["core_pms","Caja de recepción","Movimientos y arqueo diario","cash"],["finance","Finanzas","Cobros, gastos y gestión financiera","subscription"],["housekeeping","Housekeeping","Limpieza y estado de habitaciones","clean"],["core_pms","Equipo y soporte","Usuarios, permisos y ayuda","team"]]
const TABS=[["overview","Resumen","plan_summary"],["email","Consumo de correos","message"],["billing","Pagos y facturación","subscription"],["addons","Módulos adicionales","services"]]
function Glyph({name}){return <span className={s.glyph}><PmsIcon name={name} size={19}/></span>}
function Status({text,tone="muted"}){return <span className={s.status} data-tone={tone}><i/>{text}</span>}
export default function SubscriptionPanel({propertyId,onSupport}){
 const[state,setState]=useState({propertyId:null,loading:true,snapshot:null,rooms:0,error:""}),[tab,setTab]=useState("overview")
 const tabId=useId()
 const revision=useRef(0)
 const selectTab=(next)=>setTab(next)
 function tabKeys(e,index){const n=TABS.length;const next=e.key==="ArrowRight"?(index+1)%n:e.key==="ArrowLeft"?(index+n-1)%n:e.key==="Home"?0:e.key==="End"?n-1:-1;if(next<0)return;e.preventDefault();selectTab(TABS[next][0]);e.currentTarget.parentElement?.children[next]?.focus()}
 const load=useCallback(async()=>{const id=++revision.current;setState(prev=>prev.propertyId===propertyId?{...prev,loading:true,error:""}:{propertyId,loading:true,snapshot:null,rooms:0,error:""});if(!propertyId){setState({propertyId,loading:false,snapshot:null,rooms:0,error:"No hay una propiedad seleccionada."});return}try{const[a,b]=await Promise.all([supabase.rpc("hl_property_subscription_snapshot",{p_property_id:propertyId}),supabase.from("habitaciones").select("id",{count:"exact",head:true}).eq("property_id",propertyId).eq("activa",true)]);if(a.error||a.data?.error||b.error||!a.data)throw Error("No se pudo consultar el plan de esta propiedad.");if(id===revision.current)setState({propertyId,loading:false,snapshot:a.data,rooms:b.count??0,error:""})}catch(e){if(id===revision.current)setState({propertyId,loading:false,snapshot:null,rooms:0,error:e.message||"No se pudo consultar la suscripción."})}},[propertyId])
 useEffect(()=>{const requested=new URLSearchParams(window.location.search).get("subscriptionTab");setTab(TABS.some(([id])=>id===requested)?requested:"overview");load();return()=>{revision.current++}},[load])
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
 const tabsProps=id=>({role:"tabpanel",id:tabId+"-panel-"+id,"aria-labelledby":tabId+"-tab-"+id,hidden:tab!==id,className:s.tabPanel,tabIndex:0})
 return <div className={s.page} aria-busy={state.loading}>
  <div className={s.toolbar}><div className={s.tabs} data-hl-tabs role="tablist" aria-label="Secciones de mi suscripción">{TABS.map(([id,label,icon],index)=><button key={id} id={tabId+"-tab-"+id} type="button" role="tab" aria-selected={tab===id} aria-controls={tabId+"-panel-"+id} tabIndex={tab===id?0:-1} onClick={()=>selectTab(id)} onKeyDown={e=>tabKeys(e,index)}><PmsIcon name={icon} size={17}/>{label}</button>)}</div><div className={s.toolbarActions}><Status text={status} tone={tone}/>{onSupport&&<button type="button" className={s.planHelp} onClick={onSupport}><PmsIcon name="help" size={16}/> Ayuda con mi plan</button>}</div></div>
  <div {...tabsProps("overview")}>
   <PlanSectionHero icon="plan_summary" title="Tu plan y tus servicios" description="Conocé el alcance de tu suscripción y administrá tu servicio."/>
   <section className={s.summary} aria-label="Resumen de suscripción">
    <PlanMetric icon="subscription" label="Plan de la propiedad" value={planName} accent><div className={s.metricDetail}>{price!==null?<>{money(price,currency)} <span>{currency} {cycle}</span></>:"Sin tarifa asignada"}</div><p>{sub?"Condiciones registradas para esta propiedad.":"Tu propiedad conserva el acceso existente, sin un plan comercial asignado."}</p></PlanMetric>
    <PlanMetric icon="portfolio" label="Habitaciones activas" value={<>{state.rooms}{limit?<small> / {limit}</small>:null}</>}>{limit?<><div className={s.usage} role="progressbar" aria-label="Capacidad del plan" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(state.rooms,limit)}><i style={{width:Math.min(100,state.rooms/limit*100)+"%"}} data-over={state.rooms>limit}/></div><p>{state.rooms>limit?state.rooms-limit+" por encima del límite registrado":limit-state.rooms+" disponibles dentro del plan"}</p></>:<p>Sin límite comercial asignado.</p>}</PlanMetric>
    <PlanMetric icon="calendar" label={trial?"Vencimiento de prueba":"Próxima renovación"} value={deadline||"No programada"}><p>{trialDays!==null?trialDays+" días restantes":sub&&cycle?"Ciclo "+(cycle==="por año"?"anual":"mensual"):"Sin fecha registrada"}</p></PlanMetric>
   </section>
   <section className={s.serviceSection}><header className={s.sectionHeading}><div><h2>Servicios de tu propiedad</h2><p>Herramientas que acompañan tu operación diaria.</p></div><span>{modules?modulesEnabled.length+" áreas habilitadas":"Estado no disponible"}</span></header><div className={s.serviceGrid}>{features.map(([code,title,desc,icon])=><div className={s.serviceTile} key={title}><Glyph name={icon}/><div><b>{title}</b><small>{desc}</small></div><span className={s.featureState} data-enabled={modules?.[code]===true}>{modules?modules[code]===true?"Habilitado":"No habilitado":"Sin confirmar"}</span></div>)}</div></section>
   {!sub?<section className={s.reference}><div><b>Elegí el plan que se adapta a tu hotel</b><p>Referencia comercial desde <strong>{money(normalizeQuote(5).base,LAUNCH_PLAN.currency)} ARS/mes</strong> hasta 5 habitaciones · Demo disponible a solicitud. No es un cargo aplicado a tu propiedad.</p></div>{onSupport?<button type="button" className={s.billingPrimary} onClick={onSupport}>Consultar condiciones</button>:null}</section>:null}
   <div className={s.quickLinks}><button type="button" className={s.action} onClick={()=>{selectTab("email");requestAnimationFrame(()=>document.getElementById(tabId+"-tab-email")?.focus())}}>Ver consumo de correos <span aria-hidden="true">›</span></button><button type="button" className={s.action} onClick={()=>{selectTab("billing");requestAnimationFrame(()=>document.getElementById(tabId+"-tab-billing")?.focus())}}>Ver pagos y facturación <span aria-hidden="true">›</span></button></div>
  </div>
  <div {...tabsProps("email")}><GuestEmailUsage key={propertyId} propertyId={propertyId} detailed/></div>
  <div {...tabsProps("billing")}>
   <PlanSectionHero icon="subscription" title="Abono de Habitación Llena" description="Administrá los pagos de tu sistema, no los cobros a huéspedes."/>
   <section className={s.billingMetrics} aria-label="Datos de facturación">
    <PlanMetric icon="cash" label="Importe registrado" value={price!==null?money(price,currency)+" "+currency:"No asignado"} accent/>
    <PlanMetric icon="refresh" label="Ciclo de facturación" value={cycle==="por año"?"Anual":cycle==="por mes"?"Mensual":"Sin definir"}/>
    <PlanMetric icon="plan_summary" label="Estado del plan" value={status}/>
    <PlanMetric icon="calendar" label={trial?"Vencimiento de prueba":"Próxima renovación"} value={deadline||"No programada"}/>
   </section>
   <CommercialBillingPanel key={propertyId} propertyId={propertyId} onSupport={onSupport}/>
  </div>
  <div {...tabsProps("addons")}>
   <AddonExplorer key={propertyId} modules={modules} onSupport={onSupport}/>
  </div>
 </div>
}
