"use client"
import{useState}from"react"
import{SaveChanges,usePendingChanges}from"../../core/SaveChanges"
import{changed}from"../../core/editState.mjs"
import{reservationOrigins,validateOrigins,originKey}from"../../core/reservationOrigins.mjs"
import s from"./settings.module.css"
import o from"./reservationOrigins.module.css"

export default function ReservationOriginsPanel({value,canEdit,saving,onSave}){
 let baseline,errorMessage
 try{baseline=reservationOrigins(value)}catch(error){errorMessage=error.message}
 return errorMessage?<section className={s.panel}><h2>Orígenes de reserva</h2><p role="alert" className={s.error}>{errorMessage} No se modificaron tus datos.</p></section>:<OriginsEditor key={JSON.stringify(baseline)} {...{baseline,canEdit,saving,onSave}}/>
}
function OriginsEditor({baseline,canEdit,saving,onSave}){
 const[draft,setDraft]=useState(baseline),[name,setName]=useState(""),[kind,setKind]=useState("direct"),[query,setQuery]=useState(""),[status,setStatus]=useState("all"),[error,setError]=useState("")
 const dirty=canEdit&&changed(draft,baseline)
 usePendingChanges("settings",dirty||canEdit&&Boolean(name.trim()),()=>{setDraft(baseline);setName("");setError("")})
 const matches=draft.filter(x=>(status==="all"||x.active===(status==="active"))&&originKey(x.name).includes(originKey(query)))
 const add=()=>{try{setDraft(validateOrigins([...draft,{name:name.trim(),kind,active:true}]));setName("");setQuery("");setStatus("all");setError("")}catch(err){setError(err.message)}}
 const toggle=source=>{try{setDraft(validateOrigins(draft.map(x=>x.name===source.name?{...x,active:!x.active}:x)));setError("")}catch(err){setError(err.message)}}
 const save=async()=>{try{setError("");await onSave(validateOrigins(draft),baseline)}catch(err){setError(err.message||"No se pudieron guardar los orígenes.")}}
 return <section className={s.panel}><h2>Orígenes de reserva</h2><p className={s.panelIntro}>Elegí cómo identificar las reservas manuales. Desactivar un origen lo retira de nuevas reservas, sin modificar el historial. Los canales externos se conectan desde Channel Manager.</p>
 <div className={o.metrics}><div><small>Directos activos</small><b>{draft.filter(x=>x.active&&x.kind==="direct").length}</b></div><div><small>Intermediarios activos</small><b>{draft.filter(x=>x.active&&x.kind==="third_party").length}</b></div><div><small>Inactivos</small><b>{draft.filter(x=>!x.active).length}</b></div></div>
 {canEdit&&<div className={o.add}><label>Nuevo origen<input value={name} maxLength={80} onChange={e=>setName(e.target.value)} placeholder="Ej.: Empresa conveniada" onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();add()}}}/></label><label>Tipo<select value={kind} onChange={e=>setKind(e.target.value)}><option value="direct">Directo</option><option value="third_party">Intermediario / OTA</option></select></label><button type="button" className={s.primary} disabled={saving||!name.trim()} onClick={add}>Agregar</button></div>}
 <div className={o.filters}><input aria-label="Buscar origen" placeholder="Buscar origen…" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Estado" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">Todos los estados</option><option value="active">Activos</option><option value="inactive">Inactivos</option></select></div>
 {["direct","third_party"].map(type=><div className={o.group} key={type}><h3>{type==="direct"?"Reservas directas":"Intermediarios y OTA"}</h3>{matches.filter(x=>x.kind===type).map(x=><div key={x.name} className={o.item}><b>{x.name}</b><label className={o.state}><span data-active={x.active}>{x.active?"Activo":"Inactivo"}</span><input type="checkbox" aria-label={x.name+" activo"} checked={x.active} disabled={!canEdit||saving} onChange={()=>toggle(x)}/></label></div>)}{!matches.some(x=>x.kind===type)&&<p className={s.fieldHint}>Sin resultados.</p>}</div>)}
 {error&&<p role="alert" className={s.error}>{error}</p>}{!canEdit&&<p className={s.fieldHint}>Sólo Propietario o Gerencia pueden modificar el catálogo.</p>}{canEdit&&<footer className="hl-save-footer"><SaveChanges className={s.primary} dirty={dirty} busy={saving} disabled={Boolean(name.trim())} onClick={save} label="Guardar orígenes"/></footer>}</section>
}
