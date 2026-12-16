"use client"
import{useState}from"react"
import{confirmDiscardAsync,usePendingChanges,SaveChanges}from"../../core/SaveChanges"
import{GuestDrawer}from"./GuestProfilePanel"
import s from"./guestProfileV2.module.css"
const blank={name:"",description:"",active:true}
export default function GuestStatusCatalog({statuses,onSave,onClose}){
 const[editing,setEditing]=useState(null),[draft,setDraft]=useState(blank),[busy,setBusy]=useState(false),[error,setError]=useState("")
 const current=editing==="new"?blank:statuses.find(x=>x.id===editing)
 const dirty=!!editing&&["name","description","active"].some(k=>draft[k]!==current?.[k])
 const clear=usePendingChanges("guests",dirty,()=>setEditing(null))
 const change=(k,v)=>setDraft(d=>({...d,[k]:v}))
 async function choose(item){if(busy||!await confirmDiscardAsync(dirty))return;clear();setEditing(item?.id||"new");setDraft(item?{name:item.name,description:item.description,active:item.active}:blank);setError("")}
 async function cancel(){if(!busy&&await confirmDiscardAsync(dirty)){clear();setEditing(null);setError("")}}
 async function close(){if(!busy&&await confirmDiscardAsync(dirty)){clear();onClose()}}
 async function save(){if(busy||!editing)return;setBusy(true);setError("");try{await onSave(draft,editing==="new"?null:current);clear();setEditing(null)}catch(e){setError(e.message||"No se pudo guardar el estado.")}finally{setBusy(false)}}
 return <GuestDrawer label="Estados personalizados" busy={busy} onClose={close}><div className={s.shell} style={{gridTemplateRows:"auto minmax(0,1fr)"}}><header className={s.head}><div className={s.identity}><h2>Estados personalizados</h2><p>Clasificación interna de esta propiedad</p></div><button aria-label="Cerrar estados" onClick={close} disabled={busy}>×</button></header><main className={s.body}><section className={s.section}><div className={s.sectionHead}><h3>Catálogo</h3><button className={s.primary} disabled={busy} onClick={()=>choose(null)}>+ Agregar estado</button></div><p>Estos estados complementan Activo, Atención y Restringido. No modifican reservas ni bloquean el motor directo.</p>{statuses.length?statuses.slice().sort((a,b)=>a.name.localeCompare(b.name,"es")).map(item=><div className={s.match} key={item.id}><div><b>{item.name}</b><small>{item.active?"Activo":"Inactivo"}{item.description?" · "+item.description:""}</small></div><button disabled={busy} onClick={()=>choose(item)}>Editar</button></div>):<p>Sin estados personalizados. Podés crear el primero.</p>}</section>{editing&&<section className={s.section}><h3>{editing==="new"?"Nuevo estado":"Editar estado"}</h3><form className={s.editor} onSubmit={e=>{e.preventDefault();save()}}><div className={s.formGrid}><label className={s.wide}>Nombre<input required value={draft.name} maxLength={60} onChange={e=>change("name",e.target.value)} disabled={busy}/></label><label className={s.wide}>Descripción<textarea rows={3} value={draft.description} maxLength={500} onChange={e=>change("description",e.target.value)} disabled={busy}/></label></div><label className={s.consent}><span><b>Activo</b><small>Desactivar conserva las asignaciones históricas.</small></span><input type="checkbox" checked={draft.active} onChange={e=>change("active",e.target.checked)} disabled={busy}/></label>{error&&<p role="alert" className={s.error}>{error}</p>}<footer className={s.footer}><button type="button" onClick={cancel} disabled={busy}>Cancelar</button><SaveChanges type="submit" busy={busy} dirty={dirty||editing==="new"} disabled={!draft.name.trim()} label="Guardar estado"/></footer></form></section>}</main></div></GuestDrawer>
}
