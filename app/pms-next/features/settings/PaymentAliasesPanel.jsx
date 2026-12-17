"use client"
import{useState}from"react"
import{SaveChanges,usePendingChanges}from"../../core/SaveChanges"
import{changed}from"../../core/editState.mjs"
import{validatePaymentAliases,RECEIPT_METHODS,MANUAL_PAYMENT_METHODS}from"../../../pms-shared/core/paymentMethodAliases.mjs"
import s from"./settings.module.css"
import o from"./reservationOrigins.module.css"

export default function PaymentAliasesPanel({value,canEdit,saving,onSave}){
 let baseline=[]
 try{baseline=validatePaymentAliases(value)}catch(err){return <section className={s.panel}><h2>Medios de cobro</h2><p role="alert" className={s.error}>{err.message}</p></section>}
 return <Editor key={JSON.stringify(baseline)} {...{baseline,canEdit,saving,onSave}}/>
}
function Editor({baseline,canEdit,saving,onSave}){
 const[draft,setDraft]=useState(baseline),[label,setLabel]=useState(""),[base,setBase]=useState(RECEIPT_METHODS[1]),[error,setError]=useState("")
 const dirty=canEdit&&changed(draft,baseline)
 usePendingChanges("settings",dirty||canEdit&&!!label.trim(),()=>{setDraft(baseline);setLabel("");setError("")})
 function add(){try{setDraft(validatePaymentAliases([...draft,{label,base,active:true}]));setLabel("");setError("")}catch(e){setError(e.message)}}
 async function save(){try{setError("");await onSave(draft,baseline)}catch(e){setError(e.message||"No se pudo guardar el catálogo.")}}
 return <section className={s.panel}><h2>Medios de cobro de reservas</h2><p className={s.panelIntro}>Personalizá las opciones de cobro manual sin modificar la cuenta contable ni activar una pasarela. El nombre elegido quedará en la nota del pago y el medio base seguirá determinando caja, conciliación y devoluciones.</p>
 <div className={o.group}><h3>Medios base del sistema</h3><p className={s.fieldHint}>{MANUAL_PAYMENT_METHODS.join(" · ")}</p></div>
 {canEdit&&<div className={o.add}><label>Nombre personalizado<input maxLength={80} placeholder="Ej.: Transferencia Banco Nación" value={label} onChange={e=>setLabel(e.target.value)}/></label><label>Clasificación contable<select value={base} onChange={e=>setBase(e.target.value)}>{RECEIPT_METHODS.map(m=><option key={m}>{m}</option>)}</select></label><button type="button" className={s.primary} disabled={saving||!label.trim()} onClick={add}>Agregar</button></div>}
 <div className={o.group}><h3>Medios personalizados</h3>{draft.map(x=><div className={o.item} key={x.label}><div><b>{x.label}</b><p className={s.fieldHint}>{x.base}</p></div><label className={o.state}><span data-active={x.active}>{x.active?"Activo":"Inactivo"}</span><input type="checkbox" aria-label={x.label+" activo"} disabled={!canEdit||saving} checked={x.active} onChange={()=>setDraft(current=>current.map(y=>y.label===x.label?{...y,active:!y.active}:y))}/></label></div>)}{!draft.length&&<p className={s.fieldHint}>No hay medios personalizados.</p>}</div>
 {error&&<p role="alert" className={s.error}>{error}</p>}{!canEdit&&<p className={s.fieldHint}>Sólo Propietario o Gerencia pueden administrar los medios.</p>}{canEdit&&<footer className="hl-save-footer"><SaveChanges className={s.primary} dirty={dirty} busy={saving} disabled={!!label.trim()} onClick={save} label="Guardar medios de cobro"/></footer>}</section>
}
