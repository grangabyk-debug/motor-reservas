"use client"
import{useEffect,useMemo,useRef,useState}from"react"
import{Field}from"./ReservationTableControls"
import{matchesReservationSearch,stateLabel}from"./reservationListPresentation.mjs"
import{listColumns,defaultColumns,filterLabels,dateFilters,matchesListFilters,columnValue,sortListRows}from"./reservationTableModel.mjs"
import{loadReservationExportFinance}from"./loadReservationExportFinance"
import{financialExportColumns,financialExportValue}from"./reservationExportFinance.mjs"
import{reservationXlsx}from"./reservationXlsx.mjs"
import s from"./reservationList.module.css"
const exportColumns=[...listColumns.filter(([k])=>!["balance","payment"].includes(k)),["folioBalance","Saldo de folios"],["heldDeposit","Depósitos retenidos"]]
const mandatory=["number","guest"]
const groups=[["Reserva y estadía",["number","booked","room","category","arrival","departure","nights","status","source","meal","tags"]],["Huésped y contacto",["guest","email","phone"]],["Importes y contabilidad",["total","folioBalance","heldDeposit"]]]
const label=k=>exportColumns.find(([id])=>id===k)?.[1]||k
function exportRows(rows,selected,finance){
 const keys=financialExportColumns(selected,finance).flatMap(k=>k.key==="total"?[k,{key:"currency"}]:[k])
 return [keys.map(k=>k.label||(k.key==="currency"?"Moneda":label(k.key))),...rows.map(r=>keys.map(k=>k.currency?financialExportValue(finance,r.id,k.key,k.currency):k.key==="currency"?r.moneda||"":k.key==="status"?stateLabel(r):columnValue(r,k.key)??""))]
}
export default function ReservationExportWizard({items,onClose,tagsReady=false,propertyId}){
 const columns=exportColumns.filter(([k])=>k!=="tags"||tagsReady),defaults=defaultColumns.filter(k=>columns.some(([id])=>id===k))
 const [step,setStep]=useState(0),[query,setQuery]=useState(""),[filters,setFilters]=useState({enabled:[],values:{}}),[selected,setSelected]=useState([...defaults]),[search,setSearch]=useState(""),[error,setError]=useState(""),[done,setDone]=useState(false),[busy,setBusy]=useState(false),[dragKey,setDragKey]=useState(null)
 const alive=useRef(true)
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
 const rows=useMemo(()=>sortListRows(items.filter(r=>matchesReservationSearch(r,query)&&matchesListFilters(r,filters.enabled.filter(k=>k!=="tags"||tagsReady),filters.values)),"booked","desc"),[items,filters,query,tagsReady])
 const tagsUnavailable=!tagsReady&&(selected.includes("tags")||filters.enabled.includes("tags"))
 const invalid=filters.enabled.some(k=>dateFilters.includes(k)&&filters.values[k]?.from&&filters.values[k]?.to&&filters.values[k].from>filters.values[k].to)
 const filterKeys=Object.keys(filterLabels).filter(k=>k!=="payment"&&(k!=="tags"||tagsReady))
 function move(k,n){setSelected(old=>{const i=old.indexOf(k),j=i+n;if(j<0||j>=old.length)return old;const a=[...old];[a[i],a[j]]=[a[j],a[i]];return a})}
 function drop(target){setSelected(old=>{const i=old.indexOf(dragKey),j=old.indexOf(target);if(i<0||j<0||i===j)return old;const a=[...old];a.splice(i,1);a.splice(j,0,dragKey);return a});setDragKey(null)}
 async function download(){
  if(busy)return;setBusy(true)
  try{
   if(tagsUnavailable)throw Error("Las etiquetas no están disponibles. Cerrá y volvé a abrir la exportación.")
   setError("");const finance=selected.some(k=>["folioBalance","heldDeposit"].includes(k))?await loadReservationExportFinance(propertyId,rows):{byId:new Map(),currencies:[]};if(!alive.current)return;const bytes=reservationXlsx(exportRows(rows,selected,finance)),blob=new Blob([bytes],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),url=URL.createObjectURL(blob),a=document.createElement("a")
   a.href=url;a.download="reservas-"+new Date().toISOString().slice(0,10)+".xlsx";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);setDone(true);setStep(3)
  }catch(e){if(alive.current)setError(e?.message||"No se pudo preparar el archivo.")}finally{if(alive.current)setBusy(false)}
 }
 return <div className={s.drawerOverlay}><section className={s.drawer} role="dialog" aria-modal="true" aria-label="Exportar reservas a Excel"><header><h3>Exportar reservas</h3><button type="button" aria-label="Cerrar exportación" disabled={busy} onClick={onClose}>×</button></header><div className={s.drawerBody}>
 <p>Excel (.xlsx) · Paso {step+1} de 4</p><div className={s.exportSteps}>{["Filtros","Columnas","Confirmación","Descarga"].map((name,i)=><span key={name} data-current={i===step}>{name}</span>)}</div>
 {step===0&&<><p>La exportación tiene sus propios filtros. No se copian los de la tabla. Sin filtros, incluye todas las reservas autorizadas de esta propiedad.</p><label className={s.filterField}>Buscar reserva o huésped<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nombre, email, teléfono o reserva"/></label>{filterKeys.map(k=><div key={k} className={s.filterField}><label className={s.toggleLabel}><input type="checkbox" role="switch" checked={filters.enabled.includes(k)} onChange={e=>setFilters(f=>({...f,enabled:e.target.checked?[...f.enabled,k]:f.enabled.filter(x=>x!==k)}))}/><b>{filterLabels[k]}</b></label>{filters.enabled.includes(k)&&<Field name={k} value={filters.values[k]} items={items} onChange={v=>setFilters(f=>({...f,values:{...f.values,[k]:v}}))}/>}</div>)}</>}
 {step===1&&<><p>Elegí y ordená las columnas. Reserva y huésped son obligatorios. El importe total incluye una columna separada de moneda.</p><h4>Seleccionadas ({selected.length})</h4>{selected.map((k,i)=><div key={k} className={s.columnRow} draggable onDragStart={e=>{setDragKey(k);e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",k)}} onDragEnd={()=>setDragKey(null)} onDragOver={e=>{if(dragKey)e.preventDefault()}} onDrop={e=>{e.preventDefault();drop(k)}}><b>{label(k)}</b><button type="button" aria-label={"Subir "+label(k)} disabled={i===0} onClick={()=>move(k,-1)}>↑</button><button type="button" aria-label={"Bajar "+label(k)} disabled={i===selected.length-1} onClick={()=>move(k,1)}>↓</button><button type="button" aria-label={"Quitar "+label(k)} disabled={mandatory.includes(k)} onClick={()=>setSelected(old=>old.filter(x=>x!==k))}>×</button></div>)}<h4>Disponibles ({columns.length-selected.length})</h4><input type="search" placeholder="Buscar columna" aria-label="Buscar columna de exportación" value={search} onChange={e=>setSearch(e.target.value)}/>{groups.map(([group,keys])=>{const available=columns.filter(([k,n])=>keys.includes(k)&&!selected.includes(k)&&n.toLowerCase().includes(search.toLowerCase()));if(!available.length)return null;return <details key={group} open><summary>{group} ({available.length})</summary><div className={s.drawerActions}><button type="button" onClick={()=>setSelected(old=>[...new Set([...old,...available.map(([k])=>k)])])}>Añadir grupo</button></div>{available.map(([k,n])=><div key={k} className={s.columnRow}><b>{n}</b><button type="button" aria-label={"Añadir "+n} onClick={()=>setSelected(old=>[...old,k])}>＋</button></div>)}</details>})}<div className={s.drawerActions}><button type="button" onClick={()=>setSelected([...defaults])}>Restablecer columnas</button><button type="button" onClick={()=>setSelected(columns.map(([k])=>k))}>Añadir todas</button></div></>}
 {step===2&&<><h4>{rows.length} reservas · {selected.length} campos elegidos</h4><p>Se descargarán datos de esta propiedad. El archivo puede contener información personal: guardalo y compartilo únicamente con personas autorizadas.</p><p>Los saldos de folios son cargos activos menos asignaciones registradas. Los depósitos retenidos se muestran por separado; no descuentan el saldo. Si elegís campos financieros, se generan columnas por moneda real, sin conversiones.</p><p>{selected.map(label).join(" · ")}</p></>}
 {step===3&&done&&<><h4>Archivo generado</h4><p>Se solicitó la descarga de Excel a tu navegador. Verificá la carpeta de descargas.</p></>}
 {tagsUnavailable&&<div className={s.error} role="alert">Las etiquetas no están disponibles. Cerrá y volvé a abrir la exportación.</div>}{error&&<div className={s.error} role="alert">{error}</div>}
 </div><footer>{step<3&&<span>{rows.length} reservas</span>}{step>0&&step<3&&<button type="button" disabled={busy} onClick={()=>setStep(n=>n-1)}>Atrás</button>}<button type="button" disabled={busy} onClick={onClose}>{step===3?"Cerrar":"Cancelar"}</button>{step<2&&<button className={s.primary} type="button" disabled={tagsUnavailable||(step===0&&invalid)} onClick={()=>setStep(n=>n+1)}>Continuar</button>}{step===2&&<button className={s.primary} type="button" onClick={download} disabled={busy||!rows.length||tagsUnavailable}>{busy?"Preparando Excel…":"Descargar Excel"}</button>}</footer></section></div>
}
