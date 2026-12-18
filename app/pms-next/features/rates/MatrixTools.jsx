import {useEffect,useRef,useState} from "react"
import PmsIcon from "../../components/shell/PmsIcons"
import {zoomStep,zoomPercent,ZOOM_MIN,ZOOM_MAX,ZOOM_DEFAULT} from "../planning/planningZoom.mjs"
import {rowLabels,firstAllowed} from "./matrixEdits.mjs"
import {OFFICIAL_CALENDAR_URL,TOURISM_CALENDAR_URL} from "./commercialCalendar.mjs"
import s from "./rates.module.css"
import ui from "./matrix.module.css"

const info={free:"Disponibilidad",occupancy:"Ocupación",sell:"Vendibles por una noche"}
const restrictions=Object.fromEntries(Object.entries(rowLabels).filter(([key])=>key!=="price"))
const rows={allocation:"Cantidad asignada para venta",stock:"Inventario restante",holds:"Cupos de grupos",bookable:"Vendibles por una noche",...restrictions,seasons:"Temporada",advance:"Anticipación de los planes",quota:"Cupo diario del plan",extras:"Adultos y menores adicionales",quote:"Precio según ocupación"}
export const defaults={free:true,occupancy:true,sell:false,allocation:true,stock:false,holds:false,bookable:false,min_stay:true,max_stay:false,stop_sell:true,closed_to_arrival:false,closed_to_departure:false,extras:false,quote:false,advance:false,quota:false,seasons:false,details:false,quick:false,plans:[],adults:2,children:0}
const toggle=(list,key)=>list.includes(key)?list.filter(x=>x!==key):[...list,key]

function Pop({title,icon,active,disabled,children,align}){
 const ref=useRef(),button=useRef(),[open,set]=useState(false)
 useEffect(()=>{
  if(!open)return
  const close=e=>{if(!ref.current?.contains(e.target))set(false)}
  const escape=e=>{if(e.key==="Escape"){set(false);button.current?.focus()}}
  document.addEventListener("pointerdown",close)
  document.addEventListener("focusin",close)
  document.addEventListener("keydown",escape)
  return()=>{document.removeEventListener("pointerdown",close);document.removeEventListener("focusin",close);document.removeEventListener("keydown",escape)}
 },[open])
 return <div ref={ref} className={ui.pop}>
 <button ref={button} className={ui.control} type="button" disabled={disabled} aria-expanded={open} data-active={active==="primary"?"primary":!!active} onClick={()=>set(!open)}>
 {icon&&<PmsIcon name={icon} size={15}/>}{title} <span aria-hidden="true">⌄</span></button>
 {open&&<div className={ui.menu} data-left={align==="left"} onClick={e=>{if(e.target.closest("button[data-close]"))set(false)}}>{children}</div>}
 </div>
}
function Icon({name,title,disabled,onClick}){
 return <button className={ui.icon} type="button" aria-label={title} title={title} disabled={disabled} onClick={onClick}><PmsIcon name={name} size={17}/></button>
}
export default function MatrixTools({props,mode,changeMode,commercial,filters:f,setFilters,state,setHistory}){
 const {today,start,dates,span,shift,changeDates,setSpan,ready,load,loading,saving,draft,canEdit,go,begin,beginInitial,filtered,categories,type,setType,query,setQuery,setSelected,zoom,setZoom,argentineCalendar,holidayUnavailable,edit}=props
 const locked=!!draft||!!saving, noEdit=locked||!ready||!filtered.length||!canEdit
 const change=patch=>setFilters(v=>({...v,...patch}))
 const clearSelection=()=>setSelected(new Set())
 const types=Array.isArray(type)?type:[],count=types.length+Number(!!query)+(commercial?f.plans.length:0)
 const checks=options=>Object.entries(options).map(([key,label])=><label key={key}><input type="checkbox" disabled={locked} checked={!!f[key]} onChange={()=>change({[key]:!f[key]})}/>{label}</label>)
 const min=firstAllowed(today)
 const planList=(state?.plans||[]).filter(p=>!f.plans.length||f.plans.includes(p.id))
 const allowBase=!commercial||!f.plans.length||f.plans.includes("base")
 const planButton=p=>{
  const from=[start,p.valid_from,today].sort().at(-1),to=[dates.at(-1),p.valid_to].sort()[0]
  return <button type="button" key={p.id} data-close disabled={noEdit||from>to} title={p.valid_from+" a "+p.valid_to} onClick={()=>edit.openPlan(p,from,to)}>Abrir o cerrar · {p.name}</button>
 }
 return <div className={ui.tools}>
  <div className={ui.dates}>
   <button aria-label="Período anterior" disabled={locked||start<=min} onClick={()=>shift(-span)}>‹</button>
   <input aria-label="Fecha inicial" type="date" min={min} value={start} disabled={locked} onChange={e=>changeDates(e.target.value)}/>
   <button aria-label="Período siguiente" disabled={locked} onClick={()=>shift(span)}>›</button>
  </div>
  <button disabled={locked} onClick={()=>changeDates(today)}>Hoy</button>
  <select aria-label="Vista de matriz" disabled={locked} value={mode} onChange={e=>changeMode(e.target.value)}>
   <option value="byType">Habitaciones</option>{canEdit&&<option value="byPlan">Planes de tarifas</option>}
   <option value="rates">Precios por unidad</option><option value="availability">Disponibilidad física</option>
  </select>
  <Pop title="Información" align="left">{checks(info)}
   <hr/><small>Totales del hotel. Las unidades libres pueden tener restricciones o cupos de grupos. Vendibles estima estadías de una noche. Las fechas anteriores son de solo lectura.</small>
   {argentineCalendar&&<small>{holidayUnavailable&&"Faltan referencias para algunas fechas. "}<a href={OFFICIAL_CALENDAR_URL} target="_blank" rel="noreferrer">Feriados oficiales</a> · <a href={TOURISM_CALENDAR_URL} target="_blank" rel="noreferrer">Calendario 2027</a></small>}
  </Pop>
  <span className={ui.space}/>
  <Pop title={(commercial&&canEdit?"Planes y habitaciones":"Habitaciones")+(count?" · "+count:"")} icon="filter" active={count} disabled={locked}>
   <button onClick={()=>{change({plans:[]});setType("all");setQuery("");clearSelection()}}>Limpiar filtros</button>
   {commercial&&canEdit&&<><b>Planes de tarifas</b>{[{id:"base",name:"Tarifa base"},...(state?.plans||[])].map(p=><label key={p.id}><input type="checkbox" checked={f.plans.includes(p.id)} onChange={()=>change({plans:toggle(f.plans,p.id)})}/>{p.name}</label>)}<hr/></>}
   <b>Tipos de habitación</b>
   <input type="search" aria-label="Buscar habitación" placeholder="Buscar habitación" value={query} onChange={e=>{setQuery(e.target.value);clearSelection()}}/>
   {categories.map(c=><label key={c}><input type="checkbox" checked={types.includes(c)} onChange={()=>{const next=toggle(types,c);setType(next.length?next:"all");clearSelection()}}/>{c}</label>)}
   <small>Sin selección se muestran todas las opciones.</small>
  </Pop>
  <Pop title="Opciones" icon="sliders" disabled={locked}>
   <b>Período y escala</b><div className={ui.scale}>
   <select aria-label="Período del calendario" value={span} onChange={e=>setSpan(Number(e.target.value))}>{[7,14,15,30].map(n=><option key={n} value={n}>{n} días</option>)}</select>
   <button aria-label="Alejar calendario" disabled={zoom<=ZOOM_MIN} onClick={()=>setZoom(z=>zoomStep(z,-1))}>−</button>
   <button aria-label="Restablecer zoom" onClick={()=>setZoom(ZOOM_DEFAULT)}>{zoomPercent(zoom)}%</button>
   <button aria-label="Acercar calendario" disabled={zoom>=ZOOM_MAX} onClick={()=>setZoom(z=>zoomStep(z,1))}>+</button></div>
   {commercial?<><b>Filas de la matriz</b>{checks(canEdit?rows:{allocation:rows.allocation,stock:rows.stock,holds:rows.holds,bookable:rows.bookable,...restrictions,seasons:rows.seasons})}
   {canEdit&&<><hr/><b>Ocupación para calcular planes</b>{[["adults","Adultos"],["children","Menores con plaza"]].map(([k,l])=><label key={k}>{l}<input type="number" min={k==="adults"?1:0} max={20} value={f[k]} onChange={e=>change({[k]:e.target.value})}/></label>)}
   <button data-close onClick={()=>go("occupancy")}>Editar adicionales</button></>}</>:mode==="rates"&&checks({details:"Filas de restricciones",...(canEdit?{quick:"Edición rápida de precios"}:{})})}
   {canEdit&&<button data-close disabled={noEdit} onClick={beginInitial}>Generar tarifas iniciales</button>}
   <button data-close onClick={()=>{setFilters({...defaults,plans:f.plans});setZoom(ZOOM_DEFAULT);setSpan(30)}}>Restablecer vista</button>
  </Pop>
  <Icon name="refresh" title="Actualizar tarifas" disabled={locked||loading} onClick={load}/>
  {canEdit&&<Icon name="activity" title="Registros de cambios" disabled={locked} onClick={()=>setHistory(true)}/>}
  <Icon name="settings" title="Configuración de tarifas" disabled={locked} onClick={()=>go("settings")}/>
  {canEdit&&(commercial&&planList.length?<Pop title="＋ Intervalos" disabled={noEdit} active="primary">
   {allowBase&&<button data-close onClick={()=>begin()}>Tarifa base y restricciones</button>}
   {planList.map(planButton)}
   <small>Los precios derivados se calculan a partir de la base. Los cierres se aplican al plan completo.</small>
  </Pop>:<button className={s.primary} disabled={noEdit||!allowBase} onClick={()=>begin()}>＋ Intervalos</button>)}
 </div>
}
