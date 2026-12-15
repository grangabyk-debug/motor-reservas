"use client"
import{useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{notifyPms}from"../../core/pmsFeedback.mjs"
import{money,typeLabels}from"./folioDisplayUtils.mjs"
import s from"./folioLedger.module.css"
export const canManageFolio=f=>!!f&&f.status==="open"&&!f.is_primary&&f.room_id==null&&["custom","guest","company","agency"].includes(f.folio_type)
export default function FolioManagement({mode,initialItemId=null,selected,folios,items,hasPayments,documents=[],reservation={},onClose,onSaved}){
 const [label,setLabel]=useState(selected.label),[target,setTarget]=useState(""),[kind,setKind]=useState("individual"),[type,setType]=useState(""),[ids,setIds]=useState(()=>new Set(initialItemId?[initialItemId]:[])),[saving,setSaving]=useState(false),[error,setError]=useState("")
 const targets=folios.filter(f=>f.id!==selected.id&&f.status==="open"&&f.currency===selected.currency)
 const dest=targets.find(f=>f.id===target)
 const protectedDocs=documents.some(d=>d.status!=="void"&&(hasPayments||d.folio_id===selected.id||d.folio_id===target))
 const samePayer=!hasPayments||!dest||(selected.payer_type===dest.payer_type&&(selected.payer_name?.trim()||reservation.nombre_huesped||"")===(dest.payer_name?.trim()||reservation.nombre_huesped||""))
 const eligible=items.filter(i=>i.status==="active"&&!i.invoice_document_id&&i.currency===selected.currency&&Number(i.total)>0&&!["discount","adjustment"].includes(i.source_type)&&(!dest?.room_id||String(dest.room_id)===String(i.room_id)))
 const types=[...new Set(eligible.map(i=>i.source_type))]
 const chosen=kind==="type"?eligible.filter(i=>i.source_type===type):eligible.filter(i=>ids.has(i.id))
 const toggle=id=>setIds(old=>{const next=new Set(old);next.has(id)?next.delete(id):next.add(id);return next})
 async function save(){
 if(saving)return;setSaving(true);setError("")
 try{let res;if(mode==="move"){if(!samePayer||protectedDocs||!dest||!chosen.length||chosen.length>200)throw Error("Revisá la selección y los movimientos protegidos.");res=await supabase.rpc("hl_move_folio_items_v3",{p_source_folio_id:selected.id,p_target_folio_id:dest.id,p_item_ids:chosen.map(i=>i.id)})}else{res=await supabase.rpc("hl_manage_custom_folio_v2",{p_folio_id:selected.id,p_action:mode,p_label:mode==="rename"?label:null})}if(res.error)throw res.error;notifyPms(mode==="move"?"Cargos redistribuidos.":mode==="remove"?"Folio vacío retirado.":"Folio renombrado.");await onSaved();onClose()}catch(e){setError(e?.message||"No se pudo completar la operación.")}finally{setSaving(false)}
 }
 return <div className={s.filterOverlay}><section role="dialog" aria-modal="true" aria-label="Administrar folio" className={s.filterDrawer}><header><h3>{mode==="move"?"Mover entre folios":mode==="rename"?"Editar nombre del folio":"Retirar folio vacío"}</h3><button type="button" disabled={saving} onClick={onClose} aria-label="Cerrar">×</button></header><div className={s.managementFields}>
 <p className={s.caption}>Origen: {selected.label}</p>
 {mode==="rename"?<label>Nombre del folio<input value={label} maxLength={100} disabled={saving} onChange={e=>setLabel(e.target.value)} autoFocus/></label>:mode==="remove"?<p>El folio se retirará de la vista activa sólo si no tiene cargos, pagos, documentos ni otras referencias. Se conserva el historial.</p>:<>
 <label>Mover a<select value={target} disabled={saving} onChange={e=>{setTarget(e.target.value);setIds(new Set(initialItemId?[initialItemId]:[]));setType("")}}><option value="">Seleccionar folio</option>{targets.map(f=><option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
 <div className={s.moveModes}><label><input type="radio" checked={kind==="individual"} disabled={saving} onChange={()=>setKind("individual")}/> Transacciones individuales</label><label><input type="radio" checked={kind==="type"} disabled={saving} onChange={()=>setKind("type")}/> Por tipo de cargo</label></div>
 {kind==="type"&&<label>Tipo de cargo<select value={type} disabled={saving} onChange={e=>setType(e.target.value)}><option value="">Seleccionar</option>{types.map(t=><option key={t} value={t}>{typeLabels[t]||t}</option>)}</select></label>}
 {!samePayer?<p role="status" className={s.error}>El folio de destino tiene otro pagador.</p>:protectedDocs?<p className={s.error}>El origen o destino tiene documentación financiera protegida.</p>:eligible.length?eligible.filter(i=>kind==="individual"||i.source_type===type).map(i=><label className={s.moveItem} key={i.id}>{kind==="individual"&&<input type="checkbox" disabled={saving} checked={ids.has(i.id)} onChange={()=>toggle(i.id)}/>}<span>{i.description}<small>{i.service_date||"Sin fecha"}</small></span><b>{money(i.total,i.currency)}</b></label>):<p>No hay cargos elegibles.</p>}
 {hasPayments&&<p className={s.caption}>Los pagos imputados acompañarán a los cargos. Se rechazarán devoluciones, imputaciones incompletas y cuentas no conciliadas.</p>}<p className={s.caption}>{chosen.length} cargos · {money(chosen.reduce((sum,i)=>sum+Number(i.total),0),selected.currency)}. Se conservan fechas, habitación e importes.</p></>}
 {error&&<p role="alert" className={s.error}>{error}</p>}</div><footer><button type="button" disabled={saving} onClick={onClose}>Cancelar</button><button type="button" className={s.primary} disabled={saving||(mode==="rename"&&(!label.trim()||label.trim()===selected.label))||(mode==="move"&&(!samePayer||protectedDocs||!target||!chosen.length||chosen.length>200))} onClick={save}>{saving?"Guardando…":mode==="move"?"Mover transacciones":mode==="remove"?"Retirar folio":"Guardar nombre"}</button></footer></section></div>
}
