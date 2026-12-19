"use client"
import{useEffect,useMemo,useState}from"react"
import ReportsWorkspace from"./ReportsWorkspace"
import ReportExplorer from"./ReportExplorer"
import ChannelCommissionReport from"./ChannelCommissionReport"
import {confirmLeaveAsync} from "../../core/SaveChanges"
import ReportSubscriptions from "./ReportSubscriptions"
import {audiences} from "./subscriptions.mjs"
import DailyReportSettings from"./DailyReportSettings"
import{normalize}from"./reportCenterModel.mjs"
import s from"./reportCenter.module.css"

const ITEMS=[
 {id:"manager",title:"Informe del gerente",description:"Operación, rendimiento y previsión del hotel",group:"Producción"},
 {id:"occupancy",title:"Ocupación comparada",description:"Noches vendidas y comparación entre años",group:"Producción"},
 {id:"performance",title:"Rendimiento diario",description:"Ocupación, ADR, RevPAR y alojamiento estimado",group:"Producción",legacy:true},
 {id:"categories",title:"Rendimiento por categoría",description:"Noches e indicadores por tipo de habitación",group:"Producción",legacy:true},
 {id:"channels",title:"Producción por canal",description:"Participación, noches vendidas y tarifa media",group:"Producción",legacy:true},
 {id:"commissions",title:"Comisiones estimadas",description:"Costos por origen según reglas vigentes y alojamiento neto",group:"Finanzas",finance:true},
 {id:"revenue",title:"Ingresos diarios",description:"Cargos por servicio y consulta del diario protegido",group:"Finanzas",finance:true},
 {id:"transactions",title:"Transacciones",description:"Filtrar cargos, pagos y actividad de folios",group:"Finanzas",finance:true},
 {id:"cash",title:"Arqueos y turnos de caja",description:"Aperturas, cierres, saldos y diferencias",group:"Finanzas",finance:true},
 {id:"balances",title:"Saldos de folios",description:"Cargos, pagos asignados, deudas y saldos a favor",group:"Finanzas",finance:true},
 {id:"balance",title:"Balance de comprobación",description:"Diario contable y saldos de libros",group:"Finanzas",finance:true,link:"finance",financeTab:"trialbalance"},
 {id:"arrivals",title:"Llegadas",description:"Reservas, huéspedes, habitaciones y horarios",group:"Recepción"},
 {id:"departures",title:"Salidas",description:"Estadías que terminan en el período",group:"Recepción"},
 {id:"inhouse",title:"Huéspedes alojados",description:"Estadías con estado alojado",group:"Recepción"},
 {id:"cancelled",title:"Cancelaciones",description:"Reservas canceladas por fecha de estadía",group:"Recepción"},
 {id:"noshow",title:"No show",description:"Reservas ausentes por fecha de estadía",group:"Recepción"},
 {id:"incidents",title:"Historial de incidencias",description:"Registro de no show y cancelaciones",group:"Recepción",legacy:true},
 {id:"reception",title:"Hojas de recepción",description:"Desayunos, housekeeping y hojas operativas editables",group:"Recepción",link:"receptionreports"},
 {id:"audit",title:"Registro de actividad",description:"Cambios y acciones registradas en el sistema",group:"Recepción",link:"audit"}
]
const groups=["Producción","Recepción","Finanzas"]
const roles=new Set(["owner","admin","manager","night_audit"])
export default function ReportHub({propertyId,property,userId,role,allowedViews=[],onNavigate,timeZone,baseCurrency="ARS"}){
 const canFinance=allowedViews.includes("finance")&&roles.has(role),allowed=useMemo(()=>ITEMS.filter(i=>(!i.finance||canFinance)&&(!i.link||allowedViews.includes(i.link))),[canFinance,allowedViews])
 const [mode,setMode]=useState("home"),[section,setSection]=useState("all"),[query,setQuery]=useState(""),[favorites,setFavorites]=useState([]),[recent,setRecent]=useState([])
 const key=propertyId&&userId?"hl:report-center:v1:"+propertyId+":"+userId:""
 useEffect(()=>{setFavorites([]);setRecent([]);if(!key)return;try{const p=JSON.parse(localStorage.getItem(key)||"{}");setFavorites(Array.isArray(p.favorites)?p.favorites:[]);setRecent(Array.isArray(p.recent)?p.recent:[])}catch{}},[key])
 const item=allowed.find(i=>i.id===mode)
 function persist(f,r){setFavorites(f);setRecent(r);if(key)try{localStorage.setItem(key,JSON.stringify({favorites:f,recent:r}))}catch{}}
 function toggle(id){persist(favorites.includes(id)?favorites.filter(v=>v!==id):[...favorites,id],recent)}
 function open(i){persist(favorites,[i.id,...recent.filter(v=>v!==i.id)].slice(0,6));if(i.link){onNavigate?.(i.link,i.financeTab?{financeTab:i.financeTab}:{});return}setMode(i.id)}
 const search=normalize(query),matching=allowed.filter(i=>(section==="all"||section==="favorites"&&favorites.includes(i.id)||section===i.group)&&(!search||normalize(i.title+" "+i.description+" "+i.group).includes(search)))
 const pinned=allowed.filter(i=>favorites.includes(i.id)),history=recent.map(id=>allowed.find(i=>i.id===id)).filter(Boolean)
 function card(i){return <article key={i.id} className={s.reportCard}><button type="button" className={s.cardOpen} onClick={()=>open(i)}><span><strong>{i.title}</strong><small>{i.description}</small></span><span aria-hidden="true" className={s.cardArrow}>›</span></button><button type="button" className={s.star} aria-label={(favorites.includes(i.id)?"Quitar favorito: ":"Marcar favorito: ")+i.title} aria-pressed={favorites.includes(i.id)} onClick={()=>toggle(i.id)}>{favorites.includes(i.id)?"★":"☆"}</button></article>}
 return <section className={s.root} data-hl-workspace="report-center">
 {mode==="subscriptions"&&Object.hasOwn(audiences,role)?<>
  <div className={s.top}><button type="button" data-pms-back onClick={async()=>{if(await confirmLeaveAsync("reports",()=>{}))setMode("home")}}>Volver a informes</button></div>
  <ReportSubscriptions key={propertyId+":"+role} pid={propertyId} role={role} timeZone={timeZone}/>
 </>:mode==="settings"&&canFinance?<><div className={s.top}><button type="button" data-pms-back onClick={()=>setMode("home")}>Volver a informes</button><h2>Resumen diario por correo</h2></div><DailyReportSettings propertyId={propertyId} property={property}/></>:item?<><div className={s.top}><button type="button" data-pms-back onClick={()=>setMode("home")}>Volver a informes</button><div><small>{item.group}</small><h2>{item.title}</h2></div><span className={s.spacer}/><button type="button" aria-pressed={favorites.includes(item.id)} onClick={()=>toggle(item.id)}>{favorites.includes(item.id)?"★ Favorito":"☆ Favorito"}</button></div>{mode==="commissions"?<ChannelCommissionReport key={propertyId} propertyId={propertyId} timeZone={timeZone}/>:item.legacy?<ReportsWorkspace key={mode} propertyId={propertyId} property={property} initialMode={mode} embedded/>:<ReportExplorer key={mode} mode={mode} propertyId={propertyId} property={property} timeZone={timeZone} baseCurrency={baseCurrency} onNavigate={onNavigate} allowedViews={allowedViews}/>}</>:<>
 <div className={s.hubHeader}><div><h2>Centro de informes</h2><p>Elegí un informe o buscá por nombre.</p></div><div className={s.top}>{canFinance&&<button type="button" onClick={()=>setMode("settings")}>Resumen diario</button>}{Object.hasOwn(audiences,role)&&<button type="button" onClick={()=>setMode("subscriptions")}>Informes programados</button>}</div></div>
 <div className={s.hubToolbar}><input type="search" aria-label="Buscar informes" placeholder="Buscar informes…" value={query} onChange={e=>setQuery(e.target.value)}/><div className={s.tabs} aria-label="Categorías de informes">{[["all","Todos"],["favorites","Favoritos"],...groups.map(g=>[g,g])].filter(([id])=>id!=="Finanzas"||allowed.some(i=>i.group===id)).map(([id,label])=><button type="button" key={id} aria-pressed={section===id} onClick={()=>setSection(id)}>{label}</button>)}</div></div>
 {section==="all"&&!search&&(pinned.length||history.length)?<div className={s.shortcuts}>{pinned.length?<section><h3>Favoritos</h3><div>{pinned.map(card)}</div></section>:null}{history.length?<section><h3>Recientes</h3><div>{history.slice(0,4).map(card)}</div></section>:null}</div>:null}
 {matching.length?<div className={s.catalog}>{groups.filter(g=>matching.some(i=>i.group===g)).map(g=><section key={g}><h3>{g}</h3><div className={s.cards}>{matching.filter(i=>i.group===g).map(card)}</div></section>)}</div>:<div className={s.notice}>{section==="favorites"&&!search?"Todavía no tenés informes favoritos. Marcá la estrella de los que usás habitualmente.":"No encontramos informes con esa búsqueda."}</div>}
 </>}
 </section>
}
