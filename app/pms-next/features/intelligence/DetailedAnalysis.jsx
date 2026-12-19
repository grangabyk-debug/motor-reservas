"use client"

import {useMemo,useState} from "react"
import PmsIcon from "../../components/shell/PmsIcons"
import AnalysisChart,{Change,Dialog,Icon} from "./AnalysisChart"
import useDetailedAnalysis from "./useDetailedAnalysis"
import {analyze,chartRows,comparisons,comparisonRange,dateText,dayCount,dayInZone,dimensions,format,measures,periods,rangeFor,validRange} from "./analysisModel.mjs"
import s from "./detailed.module.css"

const all=Object.keys(dimensions)
const list=values=>[...new Set(values)].sort((a,b)=>a.localeCompare(b,"es"))
const periodName=r=>dateText(r.from,true)+" – "+dateText(r.to,true)
const states={confirmada:"Confirmadas",tentativa:"Tentativas",pendiente:"Pendientes",alojado:"Alojadas",finalizada:"Finalizadas"}
function readLayout(key){
  try{
    const saved=JSON.parse(localStorage.getItem(key))
    if(Array.isArray(saved)&&saved.every(k=>all.includes(k)))return [...new Set(saved)]
  }catch{}
  return all
}
function Controls({title,options,value,set}){
  return <select aria-label={title} value={value} onChange={e=>set(e.target.value)}>
    {Object.entries(options).map(([key,label])=><option key={key} value={key}>{label}</option>)}
  </select>
}
function Settings({initial,goal,currency,save,close}){
  const [items,set]=useState(initial),[target,edit]=useState(goal||"")
  function move(key,i){
    const next=items.filter(k=>k!==key)
    next.splice(i,0,key)
    set(next)
  }
  return <Dialog title="Personalizar panel" close={close}>
    <form onSubmit={e=>{e.preventDefault();save(items,Number(target))}} className={s.custom}>
      <p>Elegí los gráficos y el orden. La distribución se guarda solo para tu usuario y este hotel en este navegador.</p>
      {[...items,...all.filter(k=>!items.includes(k))].map((key,i)=><div className={s.order} key={key}>
        <label><input type="checkbox" checked={items.includes(key)} onChange={e=>set(e.target.checked?[...items,key]:items.filter(k=>k!==key))}/>{dimensions[key]}</label>
        {items.includes(key)&&<><button type="button" className={s.icon} disabled={!i} aria-label={"Subir "+dimensions[key]} onClick={()=>move(key,i-1)}>↑</button>
          <button type="button" className={s.icon} disabled={i===items.length-1} aria-label={"Bajar "+dimensions[key]} onClick={()=>move(key,i+1)}>↓</button></>}
      </div>)}
      <label className={s.goalInput}>Objetivo de ingresos del período · {currency}
        <input min="0" max="999999999999" step="0.01" type="number" value={target} placeholder="Opcional" onChange={e=>edit(e.target.value)}/>
      </label>
      <p>El objetivo se reparte por noche en el gráfico. Se borra al cambiar las fechas, el filtro o la moneda.</p>
      <div className={s.actions}><button type="button" onClick={()=>{set(all);edit("")}}>Restablecer</button><button className={s.primary}>Aplicar</button></div>
    </form>
  </Dialog>
}
const makeSeries=(a,b)=>{
  const types=new Set([...a.byType.keys(),...(b?.byType.keys()||[])])
  const sorted=[...types].sort((x,y)=>(a.byType.get(y)?.revenue||0)-(a.byType.get(x)?.revenue||0)||x.localeCompare(y))
  const items=sorted.slice(0,sorted.length>4?3:4).map(t=>({label:t,types:[t]}))
  if(sorted.length>4)items.push({label:"Otras categorías",types:sorted.slice(3)})
  return items
}
function Summary({current,prior,series,currency,goal,choose,measure}){
  const total=current.total,prev=prior?.total.sold?prior.total:null
  const sum=(row,item)=>!row||row.revenue==null?null:item.types.reduce((acc,k)=>acc+(row.byType.get(k)?.revenue||0),0)
  return <div className={s.summary}>
    <section className={s.panel}>
      <div className={s.summaryTitle}><h3>Alojamiento</h3><span>{currency}</span></div>
      <div className={s.breakdown}>
        {series.map((item,i)=>{
          const value=sum(total,item),past=sum(prev,item)
          return <div key={i}>
            <span><i style={{background:"var(--series"+i+")"}}/>{item.label}</span>
            <strong>{format(value,"revenue",currency)}</strong>
            {prev?<Change value={value} past={past} metric="revenue"/>:<small>{item.types.reduce((n,t)=>n+(total.byType.get(t)?.sold||0),0)} noches</small>}
          </div>
        })}
        {!series.length&&<p>Sin reservas con habitación asignada.</p>}
      </div>
      <button className={s.total} onClick={()=>choose("revenue")}>
        <span>Ingresos del período</span>
        <strong>{format(total.revenue,"revenue",currency)}</strong>
        {prev?<Change value={total.revenue} past={prev.revenue} metric="revenue"/>:<small>{total.sold} noches vendidas</small>}
      </button>
      {goal>0&&total.revenue!=null&&<p>{format(100*total.revenue/goal,"occupancy",currency)} del objetivo de {format(goal,"revenue",currency)}</p>}
    </section>
    <section className={s.kpis}>
      {["occupancy","sold","adr","revpar"].map(k=><button key={k} aria-pressed={measure===k} onClick={()=>choose(k)}>
        <span>{measures[k]}</span><strong>{format(total[k],k,currency)}</strong>
        {prev?<Change value={total[k]} past={prev[k]} metric={k}/>:<small>{({occupancy:"Sobre cupo útil",sold:"Habitación y noche",adr:"Por noche vendida",revpar:"Por disponible"})[k]}</small>}
      </button>)}
    </section>
  </div>
}
function Grid({data,range,prior,opts,visible,changeMode,onNavigate,allowedViews,goal}){
  const [measure,choose]=useState("revenue")
  const [selection,group]=useState(null)
  const n=dayCount(range.from,range.to),grain=selection||(n>100?"month":n>35?"week":"day")
  const {currency,comparison}=opts
  const [current,past]=useMemo(()=>[analyze(data,{...opts,...range,grain}),prior?analyze(data,{...opts,...prior,grain,alignTo:range}):null],[data,opts,range,prior,grain])
  const series=makeSeries(current.total,past?.total)
  const income=goal>0?goal/n:0
  const timeline=chartRows(current,past,null).map(r=>({...r,goal:income*dayCount(r.start,r.end)}))
  const common={series,currency,comparison:comparisons[comparison]}
  const {warnings:w,total:t}=current
  const messages=[
    prior&&!past?.total.sold&&"Sin historial comparable para esta selección.",
    w.other>0&&w.other+" noches en otra moneda cuentan solo para la ocupación y las noches vendidas.",
    w.missing>0&&"Hay estadías sin habitación asignada.",
    w.conflicts>0&&"Se detectaron superposiciones. Cada habitación se cuenta una sola vez por noche.",
    w.zero>0&&"Hay noches sin importe positivo."
  ].filter(Boolean)
  return <>
    <div className={s.top}>
      <Summary {...{current,prior:past,series,currency,goal,measure,choose}}/>
      <AnalysisChart {...common} title="Evolución" rows={timeline} main {...{measure,choose,grain,group,goal}}/>
    </div>
    <div className={s.context}>
      <span>{periodName(range)}{prior&&past?.total.sold>0?" · vs. "+periodName(prior):""}</span>
      {messages.map(m=><span key={m}>{m}</span>)}
    </div>
    <div className={s.grid}>
      {visible.map(k=><AnalysisChart key={k} {...common} title={dimensions[k]} rows={chartRows(current,past,k)}/>)}
    </div>
    <div className={s.next}>
      <div><b>{t.net==null?"Comisiones de canales":"Neto de comisiones · "+format(t.net,"net",currency)}</b>
        <p>{t.net==null?"Para estimar el neto se necesita una comisión de cada canal con ventas en "+currency+".":"Se descontaron "+format(t.fees,"net",currency)+" de comisiones estimadas con las reglas vigentes."}</p></div>
      <div className={s.actions}><button onClick={()=>changeMode("hotel")}>Ver rendimiento</button>
        {allowedViews.includes("revenue")&&<button onClick={()=>onNavigate("revenue")}>Tarifas inteligentes <Icon name="arrow"/></button>}
        {allowedViews.includes("portfolio")&&<button onClick={()=>onNavigate("portfolio")}>Multipropiedad</button>}
      </div>
    </div>
  </>
}
function Definitions({close}){
  return <Dialog title="Cómo leer el análisis" close={close}><div className={s.custom}>
    <p><b>Ingresos.</b> Importe estimado de alojamiento por noche asignada después del descuento. Excluye extras, anulaciones, ausencias, reservas fusionadas y estadías de día. Los cobros se consultan en Finanzas.</p>
    <p><b>Ocupación.</b> Noches vendidas en todas las monedas sobre habitaciones activas disponibles. Se descuentan los bloqueos sin duplicarlos. Al filtrar por canal se muestra la participación de ese canal sobre la capacidad seleccionada.</p>
    <p><b>ADR y RevPAR.</b> Ingresos de alojamiento divididos por noches vendidas en la moneda elegida y por noches disponibles, respectivamente. La capacidad histórica se estima con el inventario activo actual.</p>
    <p><b>Comparación.</b> El período anterior tiene la misma duración. Año por día se desplaza 52 semanas. Año por fecha usa las fechas del año anterior. La variación de ocupación se expresa en puntos porcentuales. Sin registros previos no se infiere crecimiento.</p>
    <p><b>Segmento.</b> Se distinguen grupos, convenios con empresa o agencia y particulares. La anticipación se mide desde la creación hasta la llegada.</p>
    <p><b>Neto estimado.</b> Descuenta la comisión porcentual y distribuye el cargo fijo por reserva entre las noches de sus habitaciones. Faltan datos cuando un canal no tiene una regla vigente en esa moneda.</p>
    <p><b>Fechas futuras.</b> Reflejan reservas ya tomadas, sin imputar ventas futuras. El objetivo es una referencia personal.</p>
  </div></Dialog>
}
export default function DetailedAnalysis({property,propertyId,userId,allowedViews,onNavigate,changeMode}){
  const zone=property.preferences?.timezone||"America/Argentina/Buenos_Aires"
  const today=dayInZone(new Date(),zone)
  const baseCurrency=property.currency||"ARS"
  const storage="hl.analysis.layout.v1."+propertyId+"."+userId
  const [visible,show]=useState(()=>readLayout(storage)),[goal,target]=useState(0)
  const [dialog,open]=useState(""),[more,filters]=useState(false),[warning,notify]=useState("")
  const [preset,period]=useState("30"),[custom,setCustom]=useState(()=>rangeFor("30",today))
  const [draft,edit]=useState(custom),[comparison,compare]=useState("prior")
  const [type,category]=useState(""),[source,channel]=useState(""),[state,status]=useState(""),[currency,money]=useState(baseCurrency)
  const range=useMemo(()=>preset==="custom"?custom:rangeFor(preset,today),[preset,custom,today])
  const prior=useMemo(()=>comparisonRange(range,comparison),[range,comparison])
  const {data,error,refresh}=useDetailedAnalysis(propertyId,range,prior)
  const opts=useMemo(()=>({type,source,state,currency,baseCurrency,zone,comparison}),[type,source,state,currency,baseCurrency,zone,comparison])
  const types=list((data?.rooms||[]).filter(r=>r.activa!==false).map(r=>r.tipo||"Sin categoría"))
  const sources=list([...(data?.reservations||[]).map(r=>r.canal_reserva||"Sin origen"),...(source?[source]:[])])
  const count=[type,source,state].filter(Boolean).length
  function change(value){
    if(value==="custom"){edit(range);open("range");return}
    period(value);target(0)
  }
  function save(items,amount){
    show(items);target(amount);open("");notify("")
    try{localStorage.setItem(storage,JSON.stringify(items))}catch{notify("La distribución se conservará solo hasta que cierres esta vista.")}
  }
  function select(set){return v=>{set(v);target(0)}}
  return <section className={s.page} aria-label="Análisis detallado">
    <div className={s.toolbar}>
      <div className={s.heading}><h2>Análisis detallado</h2><button className={s.icon} aria-label="Cómo leer el análisis" title="Cómo leer el análisis" onClick={()=>open("help")}><Icon name="info"/></button></div>
      <div className={s.actions}>
        <span className={s.hotel} title={property.name}><PmsIcon name="portfolio" size={15}/>{property.name}</span>
        <Controls title="Período" options={periods} value={preset} set={change}/>
        {preset==="custom"&&<button onClick={()=>change("custom")}>Editar fechas</button>}
        <Controls title="Comparar con" options={comparisons} value={comparison} set={compare}/>
        <Controls title="Moneda" options={{ARS:"ARS",USD:"USD"}} value={currency} set={select(money)}/>
        <button title="Filtros" aria-label="Filtros" aria-expanded={more} aria-controls="analysis-filter" onClick={()=>filters(!more)}><PmsIcon name="filter" size={16}/>{count||null}</button>
        <button className={s.icon} title="Personalizar panel" aria-label="Personalizar panel" onClick={()=>open("settings")}><PmsIcon name="sliders" size={17}/></button>
        <button className={s.icon} title="Actualizar" aria-label="Actualizar" onClick={refresh}><PmsIcon name="refresh" size={16}/></button>
      </div>
    </div>
    {more&&<div id="analysis-filter" className={s.filters}>
      <label>Categoría<Controls title="Categoría" value={type} options={{"":"Todas",...Object.fromEntries(types.map(t=>[t,t]))}} set={select(category)}/></label>
      <label>Canal<Controls title="Canal" value={source} options={{"":"Todos",...Object.fromEntries(sources.map(t=>[t,t]))}} set={select(channel)}/></label>
      <label>Estado<Controls title="Estado" value={state} options={{"":"Vigentes y finalizadas",...states}} set={select(status)}/></label>
      <button onClick={()=>{category("");channel("");status("");target(0)}}>Limpiar filtros</button>
    </div>}
    {!more&&count>0&&<button className={s.chip} onClick={()=>filters(true)}>{[type,source,states[state]].filter(Boolean).join(" · ")} · Editar filtros</button>}
    {warning&&<p role="status">{warning}</p>}
    {error?<div className={s.panel} role="alert">{error} <button onClick={refresh}>Reintentar</button></div>:
      !data?<div className={s.loading} role="status">Consultando las noches del período…</div>:
        <Grid {...{data,range,prior,opts,visible,goal,changeMode,onNavigate,allowedViews}}/>}
    {dialog==="help"&&<Definitions close={()=>open("")}/>}
    {dialog==="settings"&&<Settings initial={visible} {...{goal,currency,save}} close={()=>open("")}/>}
    {dialog==="range"&&<Dialog title="Período personalizado" close={()=>open("")}>
      <form className={s.custom} onSubmit={e=>{e.preventDefault();if(validRange(draft.from,draft.to)){setCustom(draft);period("custom");target(0);open("")}}}>
        <label>Desde<input type="date" required value={draft.from} onChange={e=>edit({...draft,from:e.target.value})}/></label>
        <label>Hasta<input type="date" required value={draft.to} onChange={e=>edit({...draft,to:e.target.value})}/></label>
        {!validRange(draft.from,draft.to)&&<p role="alert">Seleccioná entre 1 y 366 días consecutivos.</p>}
        <button className={s.primary} disabled={!validRange(draft.from,draft.to)}>Aplicar período</button>
      </form>
    </Dialog>}
  </section>
}
