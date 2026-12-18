"use client"

import {useEffect,useRef,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import {usePendingChanges,confirmDiscardAsync} from "../../core/SaveChanges"
import {Calendar,RateList,Detail} from "./SmartManager"
import {Insights,History,Review} from "./SmartInsights"
import SmartRules from "./SmartRules"
import {calendar,cleanRules,move,open,selection,stamp} from "./smartModel.mjs"
import s from "./smart.module.css"

const sections={panel:"Panel",market:"Comparación",rules:"Reglas y alertas",manager:"Administrador de tarifas",events:"Eventos",history:"Registro de actividad"}
function Modal({title,close,busy,children}){
  const ref=useRef(null)
  useEffect(()=>{const dialog=ref.current;dialog.showModal();return ()=>dialog.close()},[])
  return <dialog ref={ref} aria-labelledby="smart-title" onCancel={e=>{e.preventDefault();if(!busy)close()}} className={s.modal}>
    <header className={s.bar}><h2 id="smart-title">{title}</h2><button aria-label="Cerrar" disabled={busy} onClick={close}>×</button></header>{children}
  </dialog>
}
async function request(property,action,input){
  const {data,error}=await supabase.rpc("hl_smart_rates",{p_property:property,p_action:action,p_input:input})
  if(error)throw Error(["42501","P0001"].includes(error.code)?error.message:"No se pudo confirmar la operación. Actualizá la pantalla para verificar el estado.")
  if(!data||(action==="read"?!Array.isArray(data.rows):!data.ok))throw Error("Respuesta incompleta. Actualizá antes de volver a operar.")
  return data
}
export default function RevenueWorkspace(props){
  return <PropertyRates key={props.propertyId} {...props}/>
}
function PropertyRates({propertyId,property,onNavigate,active=true}){
  const [data,set]=useState(null),[page,section]=useState("manager"),[view,mode]=useState("calendar")
  const [draft,edit]=useState(null),[type,filter]=useState(""),[error,fail]=useState(""),[notice,notify]=useState("")
  const [busy,wait]=useState(false),[detail,inspect]=useState(null),[decision,decide]=useState(null)
  const [stale,mark]=useState(false),[date,pick]=useState(""),[span,range]=useState(14)
  const lock=useRef(false),generation=useRef(0),calendarRef=useRef({})
  const close=()=>{inspect(null);decide(null);fail("")}
  usePendingChanges("revenue",!!draft,()=>edit(null))
  async function refresh(start=data?.start||null,days=data?.days||14,message=""){
    const seq=++generation.current
    wait(true);fail("");notify("");mark(false)
    try{
      const holidays=calendar(data?.today)
      const result=await request(propertyId,"read",{start,days,holidays})
      if(seq!==generation.current)return
      calendarRef.current=holidays
      set(result);pick(result.start);range(result.days);notify(message)
      filter(prev=>result.categories.includes(prev)?prev:"")
    }catch(e){if(seq===generation.current){set(null);fail((message?message+" ":"")+e.message)}}
    finally{if(seq===generation.current)wait(false)}
  }
  useEffect(()=>{
    if(!active){inspect(null);decide(null);return}
    if(!draft&&!lock.current)refresh()
    const dirty=()=>mark(true)
    const events=["hl:pms-reservation-updated","hl:property-settings-updated","focus"]
    events.forEach(k=>window.addEventListener(k,dirty))
    return ()=>{generation.current++;events.forEach(k=>window.removeEventListener(k,dirty))}
  },[active,propertyId])
  async function navigate(next){
    if(next===page||busy||!await confirmDiscardAsync(!!draft))return
    edit(null);fail("");notify("");section(next)
  }
  async function commit(action,input,message){
    if(lock.current||busy)return
    lock.current=true;wait(true);fail("");notify("")
    try{
      await request(propertyId,action,input)
      edit(null);close()
      await refresh(data.start,data.days,message)
    }catch(e){fail(e.message);mark(true)}
    finally{lock.current=false;wait(false)}
  }
  function save(cfg){
    try{commit("save",{rules:cleanRules(cfg,data.categories),version:data.version},"Configuración guardada. Se recalcularon las propuestas sin cambiar precios.")}
    catch(e){fail(e.message)}
  }
  function review(action,rows,history=null){fail("");decide({action,rows,history})}
  function submit(){
    const {action,rows,history}=decision
    const input=history?{id:history.id}:{start:data.start,days:data.days,items:selection(rows),holidays:calendarRef.current}
    commit(action,input,({apply:"Precios actualizados en el calendario.",dismiss:"Propuestas rechazadas. Los precios se conservan.",undo:"Decisión deshecha."})[action])
  }
  const alert=error?<div role="alert" className={s.error}>{error}</div>:null
  if(!data)return <div className={s.main}>{alert}{busy?<p role="status">Consultando disponibilidad y tarifas…</p>:<button onClick={()=>refresh(null)}>Volver a consultar desde hoy</button>}</div>
  const days=Array.from({length:data.days},(_,i)=>move(data.start,i))
  const types=type?[type]:data.categories,rows=type?data.rows.filter(r=>r.type===type):data.rows
  const shared={data,days,review,inspect,activeTypes:types,rows}
  const max=move(data.today,365-span),first=data.start===data.today
  const count=data.rows.filter(open).length
  const editor=["rules","events","market"].includes(page)
  return <section className={s.shell} aria-label="Tarifas inteligentes" aria-busy={busy}>
    <nav className={s.side} aria-label="Inteligencia de precios">
      <strong>Tarifas inteligentes</strong>
      <select className={s.mobileNav} aria-label="Sección de tarifas inteligentes" value={page} onChange={e=>navigate(e.target.value)}>
        {Object.entries(sections).map(([k,v])=><option key={k} value={k}>{v}</option>)}
      </select>
      {Object.entries(sections).map(([key,label])=><button disabled={busy} aria-current={page===key?"page":undefined} key={key} onClick={()=>navigate(key)}>{label}{key==="manager"&&count>0&&<span>{count}</span>}</button>)}
      <small>{data.canWrite?"Aprobación manual":"Solo lectura"} · {data.rules.currency}</small>
    </nav>
    <div className={s.main}>
      <header className={s.bar}><h2>{sections[page]}</h2>
        {page==="manager"&&<div className={s.toggle}>{[["calendar","Calendario"],["list","Lista"]].map(([k,v])=><button key={k} aria-pressed={view===k} onClick={()=>mode(k)}>{v}</button>)}</div>}
        <button className={s.refresh} disabled={busy||!!draft} onClick={()=>refresh()}>{busy?"Actualizando…":stale?"↻ Actualizar datos":"↻ Actualizar"}</button>
      </header>
      {!editor&&<div className={s.bar+' '+s.filters}>
        <button aria-label="Período anterior" disabled={first||busy} onClick={()=>refresh(move(data.start,-data.days)<data.today?data.today:move(data.start,-data.days))}>‹</button>
        <button disabled={busy} onClick={()=>refresh(data.today)}>Hoy</button>
        <button aria-label="Período siguiente" disabled={data.start>=move(data.today,365-data.days)||busy} onClick={()=>refresh(move(data.start,data.days)>move(data.today,365-data.days)?move(data.today,365-data.days):move(data.start,data.days))}>›</button>
        <label>Desde<input type="date" min={data.today} max={max} value={date} onChange={e=>pick(e.target.value)}/></label>
        <label>Período<select value={span} onChange={e=>range(Number(e.target.value))}>{[7,14,30].map(n=><option value={n} key={n}>{n} noches</option>)}</select></label>
        {(date!==data.start||span!==data.days)&&<button className={s.primary} disabled={busy||!date||date<data.today||date>max} onClick={()=>refresh(date,span)}>Ver período</button>}
        {page==="manager"&&<label>Categoría<select value={type} onChange={e=>filter(e.target.value)}><option value="">Todas</option>{data.categories.map(t=><option key={t}>{t}</option>)}</select></label>}
        <small className={s.range}>{stamp(data.start)} – {stamp(days.at(-1),{day:"numeric",month:"short",year:"numeric"})}</small>
      </div>}
      {!decision&&!detail&&alert}
      {notice&&<div className={s.notice} role="status">{notice}</div>}
      {data.currencyChanged&&<p role="alert">Cambió la moneda. Volvé a configurar los límites y las referencias antes de guardar las reglas.</p>}
      {!data.categories.length?<p>Primero cargá las habitaciones activas en la configuración del hotel.</p>:
        busy?<p role="status">Consultando el calendario…</p>:
        editor?<SmartRules {...{data,page,draft,setDraft:edit,save,busy}}/>:
        page==="manager"?view==="calendar"?<Calendar {...shared}/>:<RateList key={type} {...shared}/>:
        page==="panel"?<Insights {...{data,propertyId,property,days}}/>:
        <History {...{data,propertyId}} undo={h=>review("undo",[h.detail],h)}/>}
    </div>
    {(decision||detail)&&<Modal title={decision?({apply:"Revisá los precios",dismiss:"Rechazar propuestas",undo:"Deshacer decisión"})[decision.action]:"Detalle del alojamiento"} busy={busy} close={close}>
      {alert}
      {decision?<Review {...decision} currency={decision.history?.detail.pricing.rate_currency||data.rules.currency} {...{busy,submit}} close={()=>{decide(null);fail("")}}/>:
        <Detail key={detail.rev} {...shared} row={detail} goRates={()=>{close();onNavigate("rates")}}/>}
    </Modal>}
  </section>
}
