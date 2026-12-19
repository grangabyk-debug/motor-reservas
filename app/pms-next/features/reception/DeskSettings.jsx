"use client"
import {useEffect,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import {usePendingChanges} from "../../core/SaveChanges"
import {types,scopes,flags,standard,formData,definition,editDefinition,fieldCols,formCols,readAll} from "./deskModel.mjs"
import s from "./deskTools.module.css"

export default function DeskSettings({pid,canEdit,hotel}){
 const [tab,choose]=useState("fields"),[list,set]=useState(null),[version,reload]=useState(0)
 const [draft,edit]=useState(null),[archive,show]=useState(false),[busy,lock]=useState(false)
 const [note,status]=useState(""),[error,fail]=useState("")
 const field=tab==="fields",table=field?"hl_desk_fields":"hl_arrival_forms",cols=field?fieldCols:formCols
 usePendingChanges("settings",!!draft,()=>edit(null))
 useEffect(()=>{
  let live=true
  set(null);fail("")
  readAll(()=>supabase.from(table).select(cols).eq("property_id",pid).order(field?"label":"name")).then(rows=>{if(live)set(rows)}).catch(()=>{if(live)fail("No se pudo leer la configuración.")})
  return()=>{live=false}
 },[pid,table,cols,version,field])
 const visible=list?.filter(r=>r.active!==archive)
 function open(item){fail("");status("");edit(item)}
 function patch(key,value){edit(d=>({...d,[key]:value}))}
 async function save(event,item=draft,state=false){
  event.preventDefault()
  if(!canEdit||busy)return
  lock(true);fail("");status("")
  try{
   const payload=state?{active:!item.active}:field?definition(item):formData(item)
   await editDefinition(supabase,table,pid,item,payload)
   edit(null);status(state?(item.active?"Archivado. Los datos se conservan.":"Restaurado."):"Cambios guardados.")
   reload(v=>v+1)
   window.dispatchEvent(new CustomEvent("hl:desk-settings",{detail:{propertyId:pid}}))
  }catch(e){fail(e.message||"No se pudo guardar.")}
  finally{lock(false)}
 }
 return <section className={s.root}>
  <div className={s.hero}><span>Recepción</span><h2>Campos y fichas de ingreso</h2>
   <p>Elegí qué datos guarda el equipo y qué verá el huésped en la ficha impresa.</p></div>
  <div className={s.tabs}>{[["fields","Campos personalizados"],["forms","Fichas de ingreso"]].map(([key,title])=><button key={key} type="button" aria-pressed={tab===key} disabled={!!draft||busy} onClick={()=>{choose(key);set(null);show(false);status("")}}>{title}</button>)}</div>
  {!canEdit&&<p>Solo la propiedad o gerencia pueden cambiar esta configuración.</p>}
  {note&&<p role="status">{note}</p>}
  {draft?<form className={s.card} onSubmit={e=>save(e)}>
   <h3>{field?draft.id?"Editar campo":"Nuevo campo":draft.id?"Editar plantilla":"Nueva plantilla"}</h3>
   {field?<><div className={s.grid}>
    <label>Nombre del campo<input autoFocus required maxLength={65} placeholder="Ej. Patente del vehículo" value={draft.label} onChange={e=>patch("label",e.target.value)}/></label>
    <label>Dónde se completa<select disabled={!!draft.id} value={draft.scope} onChange={e=>patch("scope",e.target.value)}>{Object.entries(scopes).map(([k,label])=><option value={k} key={k}>{label}</option>)}</select></label>
    <label>Tipo de respuesta<select disabled={!!draft.id} value={draft.kind} onChange={e=>patch("kind",e.target.value)}>{Object.entries(types).map(([k,label])=><option value={k} key={k}>{label}</option>)}</select></label>
   </div>
   {draft.kind==="choice"&&<label>Opciones, una por línea<textarea rows={5} required disabled={!!draft.id} value={Array.isArray(draft.options)?draft.options.join("\n"):draft.options} onChange={e=>patch("options",e.target.value)}/></label>}
   <label className={s.check}><input type="checkbox" checked={draft.printable} onChange={e=>patch("printable",e.target.checked)}/>Permitir que aparezca en las fichas de ingreso</label>
   <p>{draft.scope==="guest"?"El dato se conserva en Huéspedes → Datos y se comparte entre estadías del titular.":"El dato pertenece solo a una estadía y se completa en la ficha de reserva."} Evitá guardar contraseñas o datos de tarjetas.</p>
   </>:<>
    <div className={s.grid}>{[["name","Nombre interno",65],["heading","Título impreso",110],["signature","Texto bajo la firma",70]].map(([key,label,max])=><label key={key}>{label}<input required maxLength={max} value={draft[key]} onChange={e=>patch(key,e.target.value)}/></label>)}</div>
    <div className={s.grid}>{Object.entries(flags).map(([k,label])=><label className={s.check} key={k}><input type="checkbox" checked={draft[k]} onChange={e=>patch(k,e.target.checked)}/>{label}</label>)}</div>
    <label>Condiciones del alojamiento<textarea rows={5} maxLength={3000} placeholder="Escribí las condiciones que lee y firma el titular." value={draft.terms} onChange={e=>patch("terms",e.target.value)}/></label>
    <div className={s.note}><small>Vista previa · {hotel}</small><h3>{draft.heading}</h3><p>Titular · Reserva · Fechas · Habitaciones · Pasajeros</p>
     <p>{Object.keys(flags).filter(k=>draft[k]).map(k=>flags[k]).join(" · ")}</p><p className={s.pre}>{draft.terms}</p><hr/>{draft.signature}</div>
   </>}
   <div className={s.end}><button type="button" disabled={busy} onClick={()=>open(null)}>Cancelar</button><button type="submit" disabled={busy} className={s.gold}>{busy?"Guardando…":"Guardar cambios"}</button></div>
  </form>:<div className={s.card}>
   <div className={s.row}><h3>{field?"Datos del hotel por ficha":"Plantillas para imprimir"}</h3><div className={s.actions}>
    <button type="button" aria-pressed={archive} disabled={busy} onClick={()=>show(!archive)}>{archive?"Volver a activos":"Ver archivo"}</button>
    {canEdit&&!archive&&<button type="button" disabled={!list||busy} className={s.gold} onClick={()=>open(field?{scope:"reservation",kind:"text",label:"",options:"",printable:false}:{...standard,name:""})}>{field?"+ Nuevo campo":"+ Nueva plantilla"}</button>}</div></div>
   <p>{field?"Por reserva para datos de la estadía, por huésped para información que se conserva entre visitas.":"Desde Informes de recepción → Llegadas podés elegir una plantilla para las reservas visibles. La ficha estándar siempre está disponible."}</p>
   {!list&&!error&&<p>Cargando…</p>}
   {visible?.length===0&&<p className={s.note}>{archive?"No hay elementos archivados.":field?"Creá el primer campo, por ejemplo «Necesita cuna» o «Patente del vehículo».":"Podés empezar con la ficha estándar o crear una con tus condiciones."}</p>}
   {visible?.map(r=><div className={s.row} key={r.id}>
    <div><b>{r.label||r.name}</b><small>{field?[scopes[r.scope],types[r.kind],r.printable?"Admite impresión":"Solo uso interno"].join(" · "):r.heading}</small></div>
    {canEdit&&<div className={s.actions}>{!archive&&<button type="button" disabled={busy} onClick={()=>open(r)}>Editar</button>}<button type="button" disabled={busy} onClick={e=>save(e,r,true)}>{archive?"Restaurar":"Archivar"}</button></div>}
   </div>)}
  </div>}
  {error&&<p role="alert">{error}</p>}
 </section>
}
