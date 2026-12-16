"use client"
import{useMemo,useState}from"react"
import{SaveChanges,usePendingChanges,confirmDiscardAsync}from"../../core/SaveChanges"
import{guestDuplicateCandidates,guestStatusLabel}from"./guestDirectoryModel.mjs"
import s from"./guestProfileV2.module.css"

const fields=[["full_name","Nombre y apellido","text",180],["email","Correo electrónico","email",254],["phone","Teléfono","tel",80],["document_type","Tipo de documento","text",40],["document_number","Número de documento","text",80],["birth_date","Fecha de nacimiento","date",10],["country","País de residencia","text",100],["nationality","Nacionalidad","text",100],["language","Idioma","text",40],["address","Dirección","text",240],["city","Localidad","text",120],["province","Provincia / región","text",120],["postal_code","Código postal","text",30],["occupation","Ocupación","text",120],["travel_reason","Motivo de viaje","text",120]]
const start=p=>Object.fromEntries([...fields.map(([k])=>[k,p?.[k]||""]),["vip_level",p?.vip_level||"standard"],["status",p?.status||"active"],["custom_status_id",p?.custom_status_id||""],["tags",(p?.tags||[]).join(", ")],["notes",p?.notes||""]])
function payload(draft,p){
 const v=Object.fromEntries(fields.map(([key,,type,max])=>[key,String(draft[key]||"").trim().slice(0,max)||null]))
 if(!v.full_name)throw Error("Completá el nombre y apellido.")
 if(v.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email))throw Error("Revisá el correo electrónico.")
 if(v.birth_date&&v.birth_date>new Date().toISOString().slice(0,10))throw Error("La fecha de nacimiento no puede ser futura.")
 const tags=[...new Set(draft.tags.split(",").map(t=>t.trim()).filter(Boolean))];if(draft.tags!==(p?.tags||[]).join(", ")&&(tags.length>20||tags.some(t=>t.length>60)))throw Error("Usá hasta 20 etiquetas de 60 caracteres.")
 const patch={...v,status:draft.status,custom_status_id:draft.custom_status_id||null,vip_level:draft.vip_level,tags:draft.tags===(p?.tags||[]).join(", ")?p?.tags||[]:tags,notes:draft.notes===(p?.notes||"")?p?.notes||null:draft.notes.trim().slice(0,6000)||null}
 if(p){
  const oldMarketing=p.preferences?.marketing||{},emailChanged=(p.email||"").trim().toLowerCase()!==(v.email||"").toLowerCase(),phoneChanged=String(p.phone||"").replace(/\D/g,"")!==String(v.phone||"").replace(/\D/g,"")
  // Contact consent is never carried over to a different email or phone.
  if(emailChanged||phoneChanged)patch.preferences={...(p.preferences||{}),marketing:{...oldMarketing,...(emailChanged?{email:false}:{}),...(phoneChanged?{whatsapp:false}:{}),updated_at:new Date().toISOString(),source:"pms_contact_changed"}}
 }
 return patch
}
export default function GuestProfileEditor({profile,profiles,onSave,onCancel,onExisting,canEdit=true,statuses=[]}){
 const[initial]=useState(()=>start(profile)),[draft,setDraft]=useState(initial),[busy,setBusy]=useState(false),[error,setError]=useState("")
 const dirty=JSON.stringify(draft)!==JSON.stringify(initial)
 const clearPending=usePendingChanges("guests",dirty,()=>onCancel())
 const candidate=useMemo(()=>guestDuplicateCandidates({...draft,id:profile?.id||"new"},profiles),[draft,profile?.id,profiles])
 const change=(key,value)=>setDraft(v=>({...v,[key]:value}))
 async function cancel(){if(!busy&&await confirmDiscardAsync(dirty)){clearPending();onCancel()}}
 async function save(){
  if(busy||!canEdit)return;setError("");setBusy(true)
  try{const patch=payload(draft,profile);if(!profile&&candidate.some(x=>x.signals.includes("Documento")||x.signals.includes("Correo")&&x.profile.full_name.trim().toLowerCase()===draft.full_name.trim().toLowerCase()))throw Error("Encontramos una coincidencia de identidad. Revisá el perfil existente antes de crear otro.");await onSave(patch,profile?.updated_at);clearPending()}catch(e){setError(e.message||"No se pudo guardar el huésped.")}finally{setBusy(false)}
 }
 return <form className={s.editor} onSubmit={e=>{e.preventDefault();save()}}>
  <div className={s.formGrid}>{fields.map(([key,label,type,max])=><label key={key}>{label}{key==="full_name"?" *":""}<input required={key==="full_name"} disabled={busy} type={type} maxLength={max} value={draft[key]} onChange={e=>change(key,e.target.value)}/></label>)}<label>Nivel<select value={draft.vip_level} disabled={busy} onChange={e=>change("vip_level",e.target.value)}><option value="standard">Estándar</option><option value="frequent">Habitual</option><option value="vip">VIP</option><option value="signature">Signature</option></select></label><label>Estado interno<select value={draft.status} disabled={busy} onChange={e=>change("status",e.target.value)}>{["active","watch","restricted"].map(x=><option value={x} key={x}>{guestStatusLabel(x)}</option>)}</select></label><label>Estado personalizado<select value={draft.custom_status_id} disabled={busy} onChange={e=>change("custom_status_id",e.target.value)}><option value="">Sin estado personalizado</option>{statuses.filter(x=>x.active||x.id===profile?.custom_status_id).map(x=><option key={x.id} value={x.id}>{x.name}{!x.active?" (inactivo)":""}</option>)}</select></label><label className={s.wide}>Etiquetas personalizadas (separadas por comas)<input value={draft.tags} disabled={busy} maxLength={1250} onChange={e=>change("tags",e.target.value)}/></label><label className={s.wide}>Notas y preferencias del huésped<textarea rows={4} value={draft.notes} maxLength={6000} disabled={busy} onChange={e=>change("notes",e.target.value)}/></label></div>
  <p className={s.muted}>El estado y las etiquetas son referencias internas. No cambian ni cancelan reservas ni habilitan comunicaciones.</p>
  {!!candidate.length&&<section className={s.notice}><b>Posibles coincidencias</b><p>Un correo o teléfono puede corresponder a varias personas. Verificá la identidad antes de modificar un perfil.</p>{candidate.slice(0,8).map(x=><div className={s.match} key={x.profile.id}><span>{x.profile.full_name} · {x.signals.join(", ")}</span>{!profile&&onExisting&&<button type="button" disabled={busy} onClick={async()=>{if(await confirmDiscardAsync(dirty)){clearPending();onExisting(x.profile)}}}>Abrir perfil</button>}</div>)}</section>}
  {error&&<p role="alert" className={s.error}>{error}</p>}
  <footer className={s.footer}><button type="button" disabled={busy} onClick={cancel}>Cancelar</button><SaveChanges type="submit" busy={busy} dirty={dirty||!profile} disabled={!draft.full_name.trim()||!canEdit} label="Guardar huésped"/></footer>
 </form>
}
