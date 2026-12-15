"use client"
import{useState}from"react"
import{bedOptions,bedKey,bedLabel,serializeBeds,validBedConfiguration,availableBedLayouts,addBedLayout,primaryBedLayout,replaceBedLayout}from"../../../../lib/bookingBeds.mjs"
import s from"./propertyRooms.module.css"
export default function BedConfigurationField({value,capacity,inherited,categoryName,categoryCapacity,onChange,disabled=false}){
 const [draft,setDraft]=useState(null)
 const cap=Number(capacity),own=Boolean(String(value||"").trim()),selected=bedOptions(value,cap),inheritedOptions=bedOptions(inherited,cap),inheriting=!own&&inheritedOptions.length>0,active=inheriting?inheritedOptions:selected
 const invalid=!validBedConfiguration(value,cap),mismatch=categoryName&&Number(categoryCapacity)>0&&Number(categoryCapacity)!==cap
 const available=availableBedLayouts(cap,active),validCapacity=Number.isInteger(cap)&&cap>0,allowed=draft?.key?availableBedLayouts(cap,active.filter(b=>bedKey(b)!==draft.key)):available,candidate=draft&&allowed.find(b=>bedKey(b)===bedKey(draft)),counts=Array.from({length:Math.min(8,Math.max(0,Number.isFinite(cap)?Math.floor(cap):0))+1},(_,i)=>i)
 function commit(next){onChange(serializeBeds(next),next[0]?next[0].matrimonial+next[0].individual:0);setDraft(null)}
 function add(){if(candidate&&!disabled)commit(draft.key?replaceBedLayout(cap,active,draft.key,candidate):addBedLayout(cap,active,candidate))}
 return <div className={s.bedEditor}>
  <div className={s.bedEditorTop}><div><b>Armados de camas</b><small>Capacidad de la habitación: {validCapacity?cap:"—"} {cap===1?"persona":"personas"}</small></div>{inheriting?<span className={s.bedOrigin}>De la categoría</span>:own?<span className={s.bedOrigin}>Configuración propia</span>:null}</div>
  {mismatch&&<p className={s.bedNotice} role="status">La categoría {categoryName} tiene {categoryCapacity} plazas. Esta habitación tiene {cap||"—"}. Si corresponde, corregí la capacidad arriba.</p>}
  {invalid&&<p className={s.bedNotice} role="alert">El armado anterior no coincide con la capacidad. Revisá las camas y guardá una configuración válida. <button type="button" disabled={disabled} onClick={()=>commit(selected)}>Descartar armados incompatibles</button></p>}
  {active.length? <div className={s.bedLayoutList}>{active.map((bed,index)=><div className={s.bedLayout} key={bedKey(bed)}>
   <div className={s.bedLayoutTitle}><b>{index===0?"Armado principal":"Armado alternativo "+index}</b><span>{index===0?"Predeterminado":cap+" plazas"}</span></div>
   <div className={s.bedQuantityGrid}><div><span>Matrimoniales</span><strong>{bed.matrimonial}</strong></div><div><span>Individuales</span><strong>{bed.individual}</strong></div><div><span>Plazas</span><strong>{bed.matrimonial*2+bed.individual}</strong></div></div>
   <div className={s.bedLayoutActions}>{index>0&&!inheriting&&<button type="button" disabled={disabled} onClick={()=>commit(primaryBedLayout(active,bedKey(bed)))}>Hacer principal</button>}{!inheriting&&<><button type="button" disabled={disabled} onClick={()=>setDraft({...bed,key:bedKey(bed)})}>Editar</button><button type="button" disabled={disabled} onClick={()=>commit(active.filter(b=>bedKey(b)!==bedKey(bed)))}>Quitar</button></>}</div>
  </div>)}</div>:<div className={s.bedEmpty}>Todavía no hay camas configuradas. Agregá el armado que tiene físicamente la habitación.</div>}
  {inheriting?<button type="button" className={s.bedAdd} disabled={disabled} onClick={()=>commit(active)}>Personalizar camas de esta habitación</button>:<>
   {!draft&&available.length>0&&<button type="button" className={s.bedAdd} disabled={disabled} onClick={()=>setDraft({matrimonial:0,individual:0,key:null})}>+ {active.length?"Agregar armado alternativo":"Agregar armado principal"}</button>}
   {draft&&<div className={s.bedDraft}><b>{draft.key?"Editar armado":active.length?"Nuevo armado alternativo":"Nuevo armado principal"}</b><div className={s.bedDraftGrid}><label>Tipo de cama<span>Matrimonial</span><select aria-label="Cantidad de camas matrimoniales" disabled={disabled} value={draft.matrimonial} onChange={e=>setDraft(d=>({...d,matrimonial:Number(e.target.value)}))}>{counts.filter(n=>n*2<=cap).map(n=><option key={n} value={n}>{n}</option>)}</select></label><label>Tipo de cama<span>Individual</span><select aria-label="Cantidad de camas individuales" disabled={disabled} value={draft.individual} onChange={e=>setDraft(d=>({...d,individual:Number(e.target.value)}))}>{counts.map(n=><option key={n} value={n}>{n}</option>)}</select></label></div><div className={s.bedDraftTotal} aria-live="polite"><b>{draft.matrimonial*2+draft.individual} / {cap} plazas</b><small>{candidate?"Armado válido":draft.matrimonial*2+draft.individual!==cap?"La suma debe coincidir con la capacidad.":"Este armado ya existe."}</small></div><div className={s.bedQuickChoices}><small>Combinaciones disponibles</small>{allowed.map(b=><button type="button" disabled={disabled} key={bedKey(b)} onClick={()=>setDraft(d=>({...d,...b}))}>{bedLabel(b)}</button>)}</div><div className={s.bedLayoutActions}><button type="button" disabled={disabled} onClick={()=>setDraft(null)}>Cancelar</button><button type="button" className={s.bedAdd} disabled={disabled||!candidate} onClick={add}>{draft.key?"Aplicar cambios":"Agregar armado"}</button></div></div>}
   {active.length>0&&available.length>0&&<small>Agregá alternativas sólo si las camas se pueden convertir físicamente.</small>}
   {own&&categoryName&&<button type="button" className={s.bedReset} disabled={disabled} onClick={()=>commit([])}>Usar configuración de la categoría</button>}
  </>}
  {!validCapacity&&<small>Ingresá una capacidad válida para configurar camas.</small>}
 </div>
}
