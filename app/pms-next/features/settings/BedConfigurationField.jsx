"use client"
import{useState}from"react"
import{bedOptions,bedKey,bedLabel,serializeBeds,validBedConfiguration,availableBedLayouts,addBedLayout,primaryBedLayout}from"../../../../lib/bookingBeds.mjs"
import s from"./propertyRooms.module.css"
export default function BedConfigurationField({value,capacity,inherited,categoryName,categoryCapacity,onChange,disabled=false}){
 const [choice,setChoice]=useState("")
 const cap=Number(capacity),own=Boolean(String(value||"").trim()),selected=bedOptions(value,cap),inheritedOptions=bedOptions(inherited,cap),inheriting=!own&&inheritedOptions.length>0,active=inheriting?inheritedOptions:selected
 const invalid=!validBedConfiguration(value,cap),mismatch=categoryName&&Number(categoryCapacity)>0&&Number(categoryCapacity)!==cap
 const available=availableBedLayouts(cap,active),candidate=available.find(b=>bedKey(b)===choice),validCapacity=Number.isInteger(cap)&&cap>0
 function commit(next){onChange(serializeBeds(next),next[0]?next[0].matrimonial+next[0].individual:0);setChoice("")}
 function add(){if(candidate&&!disabled)commit(addBedLayout(cap,active,candidate))}
 return <div className={s.bedEditor}>
  <div className={s.bedEditorTop}><div><b>Armados de camas</b><small>Capacidad de la habitación: {validCapacity?cap:"—"} {cap===1?"persona":"personas"}</small></div>{inheriting?<span className={s.bedOrigin}>De la categoría</span>:own?<span className={s.bedOrigin}>Configuración propia</span>:null}</div>
  {mismatch&&<p className={s.bedNotice} role="status">La categoría {categoryName} tiene {categoryCapacity} plazas. Esta habitación tiene {cap||"—"}. Si corresponde, corregí la capacidad arriba.</p>}
  {invalid&&<p className={s.bedNotice} role="alert">El armado anterior no coincide con la capacidad. Revisá las camas y guardá una configuración válida. <button type="button" disabled={disabled} onClick={()=>commit(selected)}>Descartar armados incompatibles</button></p>}
  {active.length? <div className={s.bedLayoutList}>{active.map((bed,index)=><div className={s.bedLayout} key={bedKey(bed)}>
   <div className={s.bedLayoutTitle}><b>{index===0?"Armado principal":"Armado alternativo "+index}</b><span>{index===0?"Predeterminado":cap+" plazas"}</span></div>
   <div className={s.bedQuantityGrid}><div><span>Matrimoniales</span><strong>{bed.matrimonial}</strong></div><div><span>Individuales</span><strong>{bed.individual}</strong></div><div><span>Plazas</span><strong>{bed.matrimonial*2+bed.individual}</strong></div></div>
   <div className={s.bedLayoutActions}>{index>0&&!inheriting&&<button type="button" disabled={disabled} onClick={()=>commit(primaryBedLayout(active,bedKey(bed)))}>Hacer principal</button>}{!inheriting&&<button type="button" disabled={disabled} onClick={()=>commit(active.filter(b=>bedKey(b)!==bedKey(bed)))}>Quitar</button>}</div>
  </div>)}</div>:<div className={s.bedEmpty}>Todavía no hay camas configuradas. Agregá el armado que tiene físicamente la habitación.</div>}
  {inheriting?<button type="button" className={s.bedAdd} disabled={disabled} onClick={()=>commit(active)}>Personalizar camas de esta habitación</button>:<>
   {available.length>0&&<div className={s.bedAddRow}><label><span>{active.length?"Agregar armado alternativo":"Agregar armado principal"}</span><select value={candidate?choice:""} disabled={disabled} onChange={e=>setChoice(e.target.value)}><option value="">Elegí tipo y cantidad de camas</option>{available.map(bed=><option key={bedKey(bed)} value={bedKey(bed)}>{bedLabel(bed)}</option>)}</select></label><button type="button" className={s.bedAdd} disabled={disabled||!candidate} onClick={add}>Agregar</button></div>}
   {candidate&&<small>{candidate.matrimonial} matrimonial(es) × 2 + {candidate.individual} individual(es) × 1 = {cap} plazas.</small>}
   {active.length>0&&available.length>0&&<small>Agregá alternativas sólo si las camas se pueden convertir físicamente.</small>}
   {own&&categoryName&&<button type="button" className={s.bedReset} disabled={disabled} onClick={()=>commit([])}>Usar configuración de la categoría</button>}
  </>}
  {!validCapacity&&<small>Ingresá una capacidad válida para configurar camas.</small>}
 </div>
}
