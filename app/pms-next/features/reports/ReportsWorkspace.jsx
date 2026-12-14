"use client"
import{useCallback,useEffect,useMemo,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import usePmsAutoRefresh from"../../core/usePmsAutoRefresh"
import DailyReportSettings from"./DailyReportSettings"
import ReportPerformance from"./ReportPerformance"
import ReportIncidents from"./ReportIncidents"
import{buildPerformance,dayCount,previousPeriod,shiftDay,validRange}from"./reportPerformance.mjs"
import{downloadXlsx,printSheet}from"./reportDocumentExport"
import s from"./reports.module.css"

const dateKey=date=>date.toLocaleDateString("en-CA")
const preset=(n)=>{const to=dateKey(new Date());return{from:shiftDay(to,1-n),to}}
const columns=["id","numero_reserva","nombre_huesped","fecha_entrada","fecha_salida","estado","tarifa_noche","moneda","canal_reserva","no_show","habitacion_id","habitaciones_ids","habitaciones_detalle","room_checkout_dates","tipo_estadia","descuento_importe"].join(",")
async function allRows(make){const out=[];for(let start=0;;start+=500){const r=await make().range(start,start+499);if(r.error)throw r.error;out.push(...(r.data||[]));if((r.data||[]).length<500)return out}}
const money=(v,c)=>v==null?"—":new Intl.NumberFormat("es-AR",{style:"currency",currency:c,maximumFractionDigits:0}).format(v)
const modes=[["performance","Rendimiento"],["channels","Canales de venta"],["incidents","No show y cancelaciones"]]
export default function ReportsWorkspace({propertyId,property}){
 const[range,setRange]=useState(()=>preset(30)),[mode,setMode]=useState("performance"),[data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(""),[currency,setCurrency]=useState(""),[settingsOpen,setSettingsOpen]=useState(false),[incidentRevision,setIncidentRevision]=useState(0)
 const revision=useRef(0),{from,to}=range,valid=validRange(from,to)
 const load=useCallback(async()=>{const id=++revision.current;if(!propertyId||!validRange(from,to)){setLoading(false);return}setLoading(true);setError("");try{
  const prev=previousPeriod(from,to),end=shiftDay(to,1)
  const[rooms,reservations,prefs]=await Promise.all([
   allRows(()=>supabase.from("habitaciones").select("id,nombre,tipo").eq("property_id",propertyId).eq("activa",true).order("id")),
   allRows(()=>supabase.from("reservas").select(columns).eq("property_id",propertyId).lt("fecha_entrada",end).gt("fecha_salida",prev.from).order("id")),
   supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle()
  ])
  if(prefs.error)throw prefs.error
  if(id===revision.current)setData({rooms,reservations,baseCurrency:prefs.data?.settings?.preferences?.currency||"ARS",key:propertyId+":"+from+":"+to})
 }catch(e){if(id===revision.current){setError(e?.message||"No se pudieron consultar los informes.");setData(null)}}finally{if(id===revision.current)setLoading(false)}},[propertyId,from,to])
 useEffect(()=>{load();return()=>{revision.current++}},[load])
 const liveGeneration=usePmsAutoRefresh(propertyId,load,["reservas","habitaciones","hotel_no_show_history"])
 useEffect(()=>{setCurrency("");setSettingsOpen(false);setMode("performance")},[propertyId])
 const ready=valid&&data?.key===propertyId+":"+from+":"+to,cur=currency||data?.baseCurrency||"ARS",previous=valid?previousPeriod(from,to):null
 const report=useMemo(()=>ready?buildPerformance({...data,from,to,currency:cur}):null,[ready,data,from,to,cur]),prior=useMemo(()=>ready?buildPerformance({...data,...previous,currency:cur}):null,[ready,data,from,to,cur])
 const currencyChoices=[...new Set([data?.baseCurrency||"ARS",...(data?.reservations||[]).map(r=>r.moneda||data.baseCurrency),cur])].sort()
 const common=[{key:"sold",label:"Noches vendidas"},{key:"revenue",label:"Alojamiento estimado "+cur},{key:"adr",label:"ADR "+cur}]
 function exportReport(print=false){if(!report)return;const channels=mode==="channels",cols=channels?[{key:"name",label:"Canal"},{key:"bookings",label:"Reservas"},...common]:[{key:"date",label:"Fecha"},{key:"available",label:"Noches disponibles"},{key:"occupancy",label:"Ocupación %" },...common,{key:"revpar",label:"RevPAR "+cur}],rows=channels?report.channels:report.days;const opts={fileName:"rendimiento-"+from+"-"+to+".xlsx",title:channels?"Canales de venta":"Rendimiento diario",subtitle:"Tarifa de alojamiento estimada, descontada, sin sumar cobros. Moneda: "+cur,day:from+" a "+to,propertyName:property?.name,columns:cols,rows,totalText:"Noches vendidas: "+report.sold+" · Importe estimado: "+money(report.revenue,cur)};if(print)printSheet(opts);else downloadXlsx(opts)}
 return <section className={s.page} data-hl-workspace="reports">
  <header data-compact-controls data-hl-bar className={s.header}>{settingsOpen?<strong>Configuración de envíos</strong>:<div className={s.reportNav} data-hl-tabs aria-label="Tipos de informe">{modes.map(([id,label])=><button key={id} type="button" aria-pressed={mode===id} onClick={()=>setMode(id)}>{label}</button>)}</div>}<button type="button" data-pms-back={settingsOpen?true:undefined} className={s.secondary} onClick={()=>setSettingsOpen(v=>!v)} aria-expanded={settingsOpen}>{settingsOpen?"← Volver a informes":"⚙ Envíos automáticos"}</button></header>
  {settingsOpen?<div className={s.settingsArea}><DailyReportSettings propertyId={propertyId} property={property}/></div>:<>
   <div className={s.toolbar} data-hl-filterbar><div className={s.presets} data-hl-tabs="compact" aria-label="Período de informe">{[["Hoy",1],["7 días",7],["30 días",30],["90 días",90]].map(([label,n])=><button type="button" key={n} aria-pressed={to===dateKey(new Date())&&valid&&dayCount(from,to)===n} onClick={()=>setRange(preset(n))}>{label}</button>)}</div><label>Desde<input type="date" value={from} max={to||undefined} onChange={e=>setRange(v=>({...v,from:e.target.value}))}/></label><label>Hasta<input type="date" value={to} min={from||undefined} onChange={e=>setRange(v=>({...v,to:e.target.value}))}/></label>{mode!=="incidents"?<label>Moneda<select value={cur} onChange={e=>setCurrency(e.target.value)}>{currencyChoices.map(c=><option key={c}>{c}</option>)}</select></label>:null}<div className={s.toolbarEnd}><button type="button" onClick={()=>{load();setIncidentRevision(v=>v+1)}} title="Actualizar informe" aria-label="Actualizar informe">↻</button>{mode!=="incidents"?<><button type="button" disabled={!report||loading} onClick={()=>window.dispatchEvent(new CustomEvent("hl:starter-ai",{detail:{propertyId,mode:"report",from,to,currency:cur}}))}>✦ Analizar con OlivIA</button><button type="button" disabled={!report||loading} onClick={()=>exportReport(true)}>Imprimir</button><button className={s.primary} data-hl-primary type="button" disabled={!report||loading} onClick={()=>exportReport()}>Excel ↓</button></>:null}</div></div>
   {!valid?<div className={s.notice}>Elegí un período válido de hasta 366 días.</div>:mode==="incidents"?<ReportIncidents key={propertyId+":"+from+":"+to+":"+incidentRevision+":"+liveGeneration} propertyId={propertyId} property={property} from={from} to={to}/>:error?<div className={s.notice} role="alert">{error} <button onClick={load}>Reintentar</button></div>:!report?<div className={s.notice}>Cargando datos del período…</div>:<><div className={s.periodNote}>{from} a {to} · comparación con {previous.from} a {previous.to}{loading?" · Actualizando…":""}</div><ReportPerformance mode={mode} report={report} prior={prior} currency={cur}/></>}
  </>}
 </section>
}
