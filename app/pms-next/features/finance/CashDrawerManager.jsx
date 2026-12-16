"use client"
import{useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{notifyPms}from"../../core/pmsFeedback.mjs"
import s from"./cashActions.module.css"
import c from"./cashDrawers.module.css"
export default function CashDrawerManager({propertyId,drawers,openSessions=[],canManage,onChanged}){
 const[name,setName]=useState(""),[editing,setEditing]=useState(null),[saving,setSaving]=useState(false),[error,setError]=useState("")
 async function persist(id,patch){
   if(!canManage||saving)return
   setSaving(true);setError("")
   try{
     const result=id?await supabase.from("hotel_cash_drawers").update(patch).eq("property_id",propertyId).eq("id",id).select("id").single():await supabase.from("hotel_cash_drawers").insert({property_id:propertyId,name:patch.name}).select("id").single()
     if(result.error)throw result.error
     setEditing(null);setName("");notifyPms(id?"Caja actualizada.":"Caja creada.");onChanged?.()
   }catch(e){setError(e?.message||"No se pudo guardar la caja.")}finally{setSaving(false)}
 }
 const submit=()=>{const next=name.trim();if(!next||next.length>80){setError("Ingresá un nombre de hasta 80 caracteres.");return}persist(editing,{name:next})}
 return <section className={c.manager}><p className={s.hint}>Configurá los puntos de cobro de tu hotel. Por ahora se admite un turno abierto por propiedad. Desactivar una caja conserva sus cierres.</p>{error&&<p role="alert" className={s.alert}>{error}</p>}{canManage&&<form className={c.editor} onSubmit={e=>{e.preventDefault();submit()}}><label className={s.field}><span>{editing?"Editar nombre":"Nueva caja"}</span><input value={name} maxLength={80} onChange={e=>setName(e.target.value)} placeholder="Ej. Restaurante"/></label><button className={s.save} disabled={saving||!name.trim()}>{editing?"Guardar nombre":"Crear caja"}</button>{editing&&<button type="button" className={s.secondary} onClick={()=>{setEditing(null);setName("")}}>Cancelar edición</button>}</form>}<div className={c.list}>{drawers.map(d=>{const open=openSessions.some(session=>session.drawer_id===d.id||(!session.drawer_id&&d.is_default));return <article key={d.id} className={c.item}><div><b>{d.name}</b><small>{d.is_default?"Principal · ":""}{!d.active?"Inactiva":open?"Turno abierto":"Activa · sin turno"}</small></div>{canManage&&<div className={c.buttons}><button type="button" className={s.secondary} disabled={saving} onClick={()=>{setEditing(d.id);setName(d.name)}}>Editar</button>{!d.is_default&&<button type="button" className={s.secondary} disabled={saving||Boolean(open)} onClick={()=>persist(d.id,{active:!d.active})}>{d.active?"Desactivar":"Activar"}</button>}</div>}</article>})}{!drawers.length&&<p className={s.hint}>No hay cajas disponibles.</p>}</div></section>
}
