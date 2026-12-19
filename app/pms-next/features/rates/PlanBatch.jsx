"use client"
import {useEffect,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import {usePendingChanges} from "../../core/SaveChanges"
import {actions,cap,changeDetails,previewBatch,shortDate,weekdayChoices} from "./planBatch.mjs"
import s from "../reception/deskTools.module.css"

export default function PlanBatch({pid,rows,today,reload,loading,onDirty,children}){
 const [view,open]=useState(""),[note,status]=useState("")
 const [selected,pick]=useState([]),[operation,change]=useState("limit"),[value,amount]=useState("")
 const [intervals,dates]=useState([{start:today,end:today}]),[days,toggle]=useState([1,2,3,4,5,6,0])
 const [review,show]=useState(null),[busy,lock]=useState(false),[error,fail]=useState(""),[filter,search]=useState("")
 const [history,setHistory]=useState(null)
 const exceptions=p=>{const n=Object.keys(p.quota_calendar||{}).length;return n===0?"Sin excepciones":n===1?"1 noche con excepción":n+" noches con excepción"}
 const dirty=view==="edit"&&selected.length>0
 usePendingChanges("rates",dirty,()=>{pick([]);open("");show(null)})
 useEffect(()=>{onDirty(dirty);return()=>onDirty(false)},[dirty,onDirty])
 useEffect(()=>{
  if(view!=="history")return
  let live=true
  setHistory(null)
  supabase.from("hl_plan_changes").select("id,plan_name,changes,changed_at").eq("property_id",pid).order("changed_at",{ascending:false}).limit(50).then(({data,error})=>{
   if(!live)return
   if(error)fail("No se pudo consultar el historial.")
   else setHistory(data)
  })
  return()=>{live=false}
 },[pid,view])
 const plans=rows.filter(r=>selected.includes(r.id))
 const visible=rows.filter(p=>(p.name+" "+(p.room_type||"")).toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()))
 function swap(next){if(busy)return;fail("");status("");show(null);open(next);if(!next){pick([]);search("")}}
 function preview(){
  fail("")
  if(plans.length!==selected.length)return fail("Cambió la lista de planes. Limpiá la selección y volvé a elegir.")
  try{show(previewBatch({plans,operation,value,intervals,weekdays:days,today}))}catch(e){fail(e.message)}
 }
 async function save(){
  if(busy||!review)return
  const {targets,operation,nights,amount}=review
  lock(true);fail("")
  try{
   const {data,error}=await supabase.rpc("hl_change_plan_batch",{pid,targets,operation,nights,amount})
   if(error||data!==targets.length)throw Error(error?.message||"Revisá el historial antes de repetir el cambio.")
   status("Se actualizaron "+data+(data===1?" plan.":" planes."));open("");pick([]);show(null);search("")
   window.dispatchEvent(new CustomEvent("hl:rates-updated",{detail:{propertyId:pid}}))
   reload()
  }catch(e){fail(e.message||"No se pudieron guardar los cambios.");show(null);reload()}finally{lock(false)}
 }
 return <><div className={s.root}>
  {!view?<div className={s.actions}>
   <button type="button" className={s.gold} disabled={loading||!rows.length} onClick={()=>swap("edit")}>Editar varios planes</button>
   <button type="button" onClick={()=>swap("history")}>Historial de cambios</button>
   {note&&<span role="status">{note}</span>}
  </div>:<section className={s.card}>
   <div className={s.row}><h3>{view==="history"?"Últimos cambios de precio, cupo y venta":review?"Revisá los cambios":"Edición de planes"}</h3>
    <button type="button" disabled={busy} onClick={()=>swap("")}>{view==="history"?"Volver":"Descartar y volver"}</button></div>
   {view==="history"?<>
    <p>Últimos 50 movimientos desde la incorporación del historial.</p>
    {!history&&!error&&<p>Cargando historial…</p>}
    {history?.length===0&&<p>Todavía no hay cambios registrados.</p>}
    {history?.map(h=><details className={s.details} key={h.id}><summary>{h.plan_name} · {new Date(h.changed_at).toLocaleString("es-AR")}</summary>{changeDetails(h.changes).map((line,i)=><p key={i}>{line}</p>)}</details>)}
   </>:review?<>
    <div className={s.hero}><span>{actions[operation]}</span><b>{review.items.length} de {plans.length} {plans.length===1?"plan":"planes"} con cambios</b>
     <small>{operation==="percent"?"El porcentaje reemplaza el ajuste de toda la vigencia.":review.nights.length===1?"1 noche seleccionada.":review.nights.length+" noches seleccionadas. Las fechas repetidas cuentan una sola vez."} Las reservas existentes conservan su precio.</small></div>
    {review.items.map(({plan,lines},i)=><details key={plan.id} open={i===0} className={s.details}>
     <summary>{plan.name} · {lines.length} {lines.length===1?"cambio":"cambios"}{plan.active?"":" · Inactivo"}</summary>
     <div className={s.scroll}>{lines.map(line=><div key={line.date} className={s.line}><b>{line.date}</b><span>Antes · {line.before}</span><strong>Después · {line.after}</strong></div>)}</div>
    </details>)}
    <div className={s.end}><button type="button" disabled={busy} onClick={()=>show(null)}>Volver a editar</button><button type="button" className={s.gold} disabled={busy} onClick={save}>{busy?"Guardando…":"Confirmar cambios"}</button></div>
   </>:<>
    <div className={s.row}><h4>1. Elegí los planes · {selected.length} {selected.length===1?"seleccionado":"seleccionados"}</h4><div className={s.actions}>
     <button type="button" disabled={!visible.length||visible.length>50} onClick={()=>pick(visible.map(p=>p.id))}>Seleccionar visibles</button>
     <button type="button" disabled={!selected.length} onClick={()=>pick([])}>Limpiar</button></div></div>
    <input type="search" placeholder="Buscar plan o categoría" aria-label="Buscar planes para editar" value={filter} onChange={e=>search(e.target.value)}/>
    <div className={s.scroll}>{visible.map(p=><label className={s.pick} key={p.id}>
     <input type="checkbox" checked={selected.includes(p.id)} disabled={!selected.includes(p.id)&&selected.length>=50}
      onChange={()=>pick(a=>a.includes(p.id)?a.filter(id=>id!==p.id):[...a,p.id])}/>
     <span><b>{p.name}{!p.active?" · Inactivo":""}</b><small>{p.room_type||"Todas las categorías"} · {shortDate(p.valid_from)} al {shortDate(p.valid_to)}</small></span>
     <small>{cap(p.daily_quota)} · {exceptions(p)}</small></label>)}
     {!visible.length&&<p>No hay coincidencias.</p>}</div>
    <h4>2. Indicá el cambio</h4>
    <div className={s.grid}>
     <label>Acción<select value={operation} onChange={e=>{change(e.target.value);amount("");fail("")}}>{Object.entries(actions).map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label>
     {["limit","percent"].includes(operation)&&<label>{operation==="limit"?"Habitaciones por noche":"Nuevo porcentaje sobre tarifa base"}<input type="number" step={operation==="limit"?1:0.01} value={value} onChange={e=>amount(e.target.value)}/></label>}
    </div>
    {operation==="percent"?<p className={s.note}>Se reemplaza el porcentaje de toda la vigencia de cada plan porcentual. Usá valores negativos para descuentos y positivos para aumentos.</p>:<>
     <p>{operation==="limit"?"Cero impide nuevas ventas. El cupo limita las habitaciones que se pueden vender con ese plan, sin aumentar la disponibilidad física.":operation==="inherit"?"Se quitan los topes especiales y vuelve a regir el cupo habitual.":"Se mantiene el cupo de cada noche. Una noche sin cupo no se pone a la venta al reabrir."}</p>
     <h4>3. Elegí las noches</h4>
     {intervals.map((period,i)=><div className={s.grid} key={i}>{["start","end"].map(k=><label key={k}>{k==="start"?"Desde":"Última noche incluida"}<input type="date" min={k==="start"?today:period.start} value={period[k]} onChange={e=>dates(intervals.map((v,j)=>j===i?{...v,[k]:e.target.value}:v))}/></label>)}
      {intervals.length>1&&<button type="button" onClick={()=>dates(intervals.filter((_,j)=>i!==j))}>Quitar período</button>}</div>)}
     <div className={s.actions}><button type="button" disabled={intervals.length>=8} onClick={()=>dates([...intervals,{start:"",end:""}])}>+ Otro período</button>
      {weekdayChoices.map(([id,name])=><button className={s.week} key={id} type="button" aria-pressed={days.includes(id)} onClick={()=>toggle(d=>d.includes(id)?d.filter(x=>x!==id):[...d,id])}>{name}</button>)}</div>
    </>}
    <div className={s.end}><button type="button" disabled={loading||!plans.length||busy} className={s.gold} onClick={preview}>Ver cambios</button></div>
   </>}
   {error&&<p role="alert">{error}</p>}
  </section>}
 </div>{!view&&children}</>
}
