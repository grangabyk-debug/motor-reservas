"use client"

import{useEffect,useMemo,useState}from"react"
import AnalyticsOverview from"./AnalyticsOverview"
import SalesIntelligence from"./SalesIntelligence"
import DemandIntelligence from"./DemandIntelligence"
import PipelineIntelligence from"./PipelineIntelligence"
import CommercialAutomation from"./CommercialAutomation"
import CommercialCopilot from"./CommercialCopilot"
import IntelligenceHome from"./IntelligenceHome"
import useIntelligenceData from"./useIntelligenceData"

import DetailedAnalysis from "./DetailedAnalysis"
import PmsIcon from "../../components/shell/PmsIcons"
import s from "./detailed.module.css"

const detailReadability=`
[data-intelligence]{display:block;min-width:0}
[data-intelligence] button{min-height:38px;font-size:12px!important}
[data-intelligence] small{font-size:11px!important;line-height:1.4}
[data-intelligence] span,[data-intelligence] em,[data-intelligence] label,[data-intelligence] footer{font-size:max(10px,.82em)!important;line-height:1.4}
[data-intelligence] table{font-size:12px}
[data-intelligence] th,[data-intelligence] td{font-size:11px!important}
[data-intelligence] select,[data-intelligence] input{min-height:38px;font-size:13px!important}
[data-intelligence] article>div span>b,[data-intelligence] article footer b,[data-intelligence] aside>div>b{font-size:10px!important}
`

const sections=[
  ["overview","Análisis detallado","report"],["hotel","Rendimiento","rates"],
  ["demand","Demanda","activity"],["sales","Venta directa","growth"],
  ["pipeline","Oportunidades","tasks"],["operation","Resumen operativo","grid"],["olivia","OlivIA","message"]
]
const modes=new Set([...sections.map(item=>item[0]),"automation"])
export default function IntelligenceWorkspace({propertyId,property,settings,userId,allowedViews=[],onNavigate,active=true}){
  const [mode,setMode]=useState("overview")
  const info=useMemo(()=>({...property,preferences:settings?.preferences||property?.preferences,
    currency:settings?.pricing?.rate_currency||settings?.preferences?.currency||property?.currency||"ARS"}),[property,settings])
  useEffect(()=>{
    if(!active)return
    function read(){
      const key=new URL(window.location.href).searchParams.get("intelligence")
      if(modes.has(key))setMode(key)
    }
    read()
    window.addEventListener("popstate",read)
    return ()=>window.removeEventListener("popstate",read)
  },[active])
  function changeMode(next){
    if(!modes.has(next))return
    setMode(next)
    const url=new URL(window.location.href)
    url.searchParams.set("intelligence",next)
    window.history.replaceState(window.history.state||{},"",url)
  }
  if(!active)return null
  return <div className={s.workspace}>
    <nav className={s.nav} aria-label="Secciones de Inteligencia">
      <select aria-label="Sección de Inteligencia" value={mode==="automation"?"pipeline":mode} onChange={e=>changeMode(e.target.value)}>
        {sections.map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select>
      {sections.map(([key,label,icon])=><button key={key} aria-current={(mode==="automation"?"pipeline":mode)===key?"page":undefined} onClick={()=>changeMode(key)}>
        <PmsIcon name={icon} size={16}/>{label}
      </button>)}
    </nav>
    {mode==="overview"?<DetailedAnalysis key={propertyId} property={info} {...{propertyId,userId,allowedViews,onNavigate,changeMode}}/>:
      <RelatedAnalysis key={propertyId} propertyId={propertyId} property={info} mode={mode} changeMode={changeMode}/>}
  </div>
}

function RelatedAnalysis({propertyId,property,mode,changeMode}){
  const data=useIntelligenceData(propertyId),canManage=["owner","manager"].includes(property?.role)
  const commercialGroups=useMemo(()=>{const latestByGroup=new Map();[...data.quotes].sort((a,b)=>new Date(b.updated_at||b.created_at||0)-new Date(a.updated_at||a.created_at||0)).forEach(quote=>{const key=String(quote.group_id||"");if(key&&!latestByGroup.has(key))latestByGroup.set(key,quote)});return data.groups.map(group=>{const quote=latestByGroup.get(String(group.id)),status=String(quote?.status||"").trim().toLowerCase();return status==="rejected"||status.includes("rechaz")?{...group,sales_stage:"lost"}:group})},[data.groups,data.quotes])
  if(data.loading)return <section style={{padding:24,fontSize:15,fontWeight:750}}>Cargando Inteligencia…</section>
  if(data.error)return <section style={{padding:24}}><div style={{padding:14,borderRadius:14,background:"rgba(229,72,77,.1)",color:"#b42343",fontWeight:750}}>{data.error}</div></section>
  let content
  if(mode==="operation")content=<IntelligenceHome data={data} property={property||{}} onNavigate={changeMode}/>
  else if(mode==="sales")content=<SalesIntelligence reservations={data.reservations} conversations={data.conversations} messages={data.messages} webEvents={data.webEvents} quotes={data.quotes} groups={data.groups} channelCosts={data.channelCosts} settings={property||{}}/>
  else if(mode==="demand")content=<DemandIntelligence reservations={data.reservations} groups={data.groups} quotes={data.quotes} webEvents={data.webEvents} settings={property||{}}/>
  else if(mode==="pipeline")content=<PipelineIntelligence reservations={data.reservations} conversations={data.conversations} messages={data.messages} quotes={data.quotes} groups={commercialGroups}/>
  else if(mode==="automation")content=<CommercialAutomation propertyId={propertyId} property={property} reservations={data.reservations} conversations={data.conversations} messages={data.messages} quotes={data.quotes} groups={commercialGroups}/>
  else if(mode==="olivia")content=<CommercialCopilot property={property} rooms={data.rooms} reservations={data.reservations} blocks={data.blocks} conversations={data.conversations} messages={data.messages} quotes={data.quotes} groups={commercialGroups} bookingEngine={data.bookingEngine}/>
  else content=<AnalyticsOverview rooms={data.rooms} reservations={data.reservations} payments={data.payments} blocks={data.blocks} snapshots={data.snapshots} channelCosts={data.channelCosts} settings={property||{}} canManageChannelCosts={canManage} onSaveChannelCost={data.saveChannelCost}/>
  return <section data-intelligence className={s.related}>
    <style>{detailReadability}</style>
    {["automation","pipeline"].includes(mode)&&<div className={s.actions}>
      <button onClick={()=>changeMode(mode==="pipeline"?"automation":"pipeline")}>{mode==="pipeline"?"Reglas y seguimiento":"Volver a oportunidades"}</button>
    </div>}
    {content}
  </section>
}
