"use client"
import {localLink} from "../../../../lib/propertyPaths.mjs"
import {useState} from "react"
import {supabase} from "../../../../lib/supabase"
import s from "./directBookingPanel.module.css"
import {hours,hourLabel} from "../../../book/[slug]/engineChoices.mjs"
import ui from "./directChoices.module.css"
function GuestLookup({propertyId}){
 const [number,setNumber]=useState(""),[result,setResult]=useState(null),[pending,setPending]=useState(false)
 async function lookup(){
  setPending(true);setResult(null)
  try{
   const {data,error}=await supabase.rpc("hl_direct_guest_fields",{p_property:propertyId,p_number:number.trim()})
   setResult(error?{Aviso:"No se pudo consultar la reserva."}:data&&Object.keys(data).length?data:{Aviso:"Sin datos para esa reserva en este alojamiento."})
  }finally{setPending(false)}
 }
 return <details onToggle={e=>{if(!e.currentTarget.open){setResult(null);setNumber("")}}}>
  <summary>Consultar datos de una reserva directa</summary>
  <div className={ui.row}><input aria-label="Número de reserva" placeholder="Número de reserva" disabled={pending} value={number} onChange={e=>{setNumber(e.target.value);setResult(null)}} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();if(number.trim())lookup()}}}/>
  <button type="button" onClick={lookup} disabled={pending||!number.trim()}>{pending?"Consultando…":"Consultar"}</button></div>
  {result&&Object.entries(result).map(([k,v])=><p key={k}><b>{k}</b> · {v}</p>)}
 </details>
}

export default function DirectRoomOptions({area,setArea,propertyId,property,draft,setDraft,inventory,patch,dirty,busy,canManage,setUnitOnline}){
 const finderSettings=draft.room_type_rules?.__hl_search_v1||{}
 function changeRoom(key,fields){setDraft(d=>({...d,room_type_rules:{...d.room_type_rules,[key]:{...d.room_type_rules?.[key],...fields}}}))}
 const changeFinder=fields=>changeRoom("__hl_search_v1",fields)
return <><div className={ui.subnav} role="group" aria-label="Opciones de habitaciones">{[["rooms","Disponibilidad"],["filters","Filtros de búsqueda"],["guests","Datos del huésped"]].map(([id,name])=><button type="button" key={id} aria-pressed={area===id} onClick={()=>setArea(id)}>{name}</button>)}</div>
 {area==="filters"&&<section className={s.card}>
 <h3>Filtros del buscador</h3>
 <div className={s.grid}><label>Ocupación<select value={finderSettings.mode||"total"} onChange={e=>changeFinder({mode:e.target.value})}><option value="total">Total de huéspedes</option><option value="split">Adultos y menores</option><option value="hidden">Ocultar en portada</option></select></label>
 {[["types","Tipos de alojamiento"],["features","Comodidades"],["sort","Ordenar por precio"]].map(([field,label])=><label key={field} className={s.roomChoice}><input type="checkbox" checked={finderSettings[field]!==false} onChange={e=>changeFinder({[field]:e.target.checked})}/>{label}</label>)}</div>
 <small>La ocupación se guarda por habitación. El precio se calcula según la cantidad total de huéspedes.</small>
 </section>}
 {area==="guests"&&<section className={s.card}>
 <h3>Datos del titular</h3><small>Pedí solo los datos que necesita tu alojamiento. Nombre, apellido y correo son obligatorios.</small>
 <div className={ui.options}>
 {["Nombre","Apellido","Correo electrónico"].map(label=><label key={label}><input type="checkbox" disabled checked readOnly/>{label}<small>Obligatorio</small></label>)}
 {[["phoneRequired","Teléfono obligatorio",true],["nationality","Nacionalidad"],["gender","Género"],["taxId","Identificación fiscal del huésped"],["company","Empresa"],["companyTax","Identificación fiscal de la empresa"],["requests","Pedidos especiales"],["arrival","Hora estimada de llegada"],["termsRequired","Aceptación obligatoria de condiciones",true]].map(([key,title,initial])=><label key={key}><input role="switch" type="checkbox" checked={finderSettings[key]??!!initial} onChange={e=>changeFinder({[key]:e.target.checked})}/>{title}</label>)}
 </div>
 {finderSettings.arrival&&<div className={ui.hours}>
 <label>Formato de hora<select value={finderSettings.clock||"24"} onChange={e=>changeFinder({clock:e.target.value})}><option value="24">24 horas</option><option value="12">12 horas</option></select></label>
 <details><summary>Horas de llegada bloqueadas · {(finderSettings.blockedHours||[]).length}</summary>
 <small>Cada hora marcada excluye sus dos turnos de media hora.</small>
 <div className={ui.hourgrid}>{hours.map(h=>{
  const blocked=finderSettings.blockedHours||[],on=blocked.includes(h)
  return <button type="button" key={h} aria-pressed={on} disabled={!on&&blocked.length>=23} onClick={()=>changeFinder({blockedHours:on?blocked.filter(x=>x!==h):[...blocked,h]})}>{hourLabel(h,finderSettings.clock)}</button>
 })}</div></details></div>}
 <small>Recepción verá la llegada, la empresa y los pedidos en las notas. Los datos fiscales y de género se consultan con permisos de administración.</small>
 {["owner","manager","admin"].includes(property?.role)&&<GuestLookup propertyId={propertyId} key={propertyId}/>}
 </section>}
 {area==="rooms"&&<section className={s.card}>
 <h3>Precio que verá el huésped</h3>
 <div className={ui.options}>{[["total","Total de la estadía"],["lowest","Noche más económica"],["average","Promedio por noche"]].map(([id,label])=><label key={id}><input type="radio" name="price-display" checked={(finderSettings.priceMode||"total")===id} onChange={()=>changeFinder({priceMode:id})}/>{label}</label>)}</div>
 <small>El resumen de la reserva siempre muestra el total.</small>
 <details className={ui.hours}><summary>Permitir elegir una unidad específica · {inventory.groups.filter(g=>draft.room_type_rules?.[g.type]?.choose_unit).length} de {inventory.groups.length}</summary>
 <p>Se publicará el nombre de cada unidad disponible en las categorías seleccionadas. En las demás, el PMS asigna la habitación automáticamente.</p>
 <div className={ui.options}>
 <label><input type="checkbox" checked={inventory.groups.length>0&&inventory.groups.every(g=>draft.room_type_rules?.[g.type]?.choose_unit)} onChange={e=>{const checked=e.target.checked;patch({room_type_rules:{...draft.room_type_rules,...Object.fromEntries(inventory.groups.map(g=>[g.type,{...draft.room_type_rules?.[g.type],choose_unit:checked}]))}})}}/>Seleccionar todas</label>
 {inventory.groups.map(g=><label key={g.type}><input type="checkbox" checked={!!draft.room_type_rules?.[g.type]?.choose_unit} onChange={e=>changeRoom(g.type,{choose_unit:e.target.checked})}/>{g.type}</label>)}
 </div></details>
 <div className={s.roomSummary}><h3>Habitaciones a la venta</h3><span>{inventory.sellable} de {inventory.total} unidades</span></div>
 <small>Guardá los cambios de categoría con el botón superior. La venta online de cada habitación se actualiza al instante.</small>
 {dirty&&<p role="status">Guardá los cambios para editar las unidades.</p>}<div className={s.inventoryGroups}>{inventory.groups.map(g=><article key={g.type} className={s.inventoryGroup}><label className={s.roomChoice}><input type="checkbox" checked={g.enabled} onChange={e=>patch({room_type_rules:{...draft.room_type_rules,[g.type]:{...draft.room_type_rules?.[g.type],enabled:e.target.checked}}})}/><div><b>{g.type}</b><small>{g.online}/{g.units.length} unidades habilitadas online · {g.sellable} a la venta</small></div></label><details className={ui.category}><summary >Límite por reserva, fotos y comodidades</summary><label>Máximo de esta categoría por operación<input type="number" min="1" max="10" step="1" placeholder="Hasta 10, según disponibilidad" value={draft.room_type_rules?.[g.type]?.public_limit??""} onChange={e=>changeRoom(g.type,{public_limit:e.target.value})}/></label>
 <label>Fotos de la categoría · hasta 8 enlaces HTTPS, uno por línea<textarea rows={3} maxLength={8000} value={draft.room_type_rules?.[g.type]?.public_photos||""} onChange={e=>changeRoom(g.type,{public_photos:e.target.value})}/></label>
 <label>Comodidades adicionales separadas por comas<input maxLength={600} placeholder="Balcón, cafetera" value={draft.room_type_rules?.[g.type]?.public_features||""} onChange={e=>changeRoom(g.type,{public_features:e.target.value})}/></label>
 <small>Se suman a las comodidades del tipo de habitación en el PMS. Usá solo fotos públicas de esta categoría.</small>
 </details><div className={s.inventoryUnits}>{g.units.map(unit=><label key={unit.id} className={s.unitRow}><span>Habitación {unit.nombre||unit.id}{unit.estado==="mantenimiento"?" · mantenimiento":""}</span><span>{unit.online_bookable!==false?"Online":"Solo PMS"}</span><input type="checkbox" aria-label={"Venta online habitación "+(unit.nombre||unit.id)} checked={unit.online_bookable!==false} disabled={!canManage||busy||dirty} onChange={e=>setUnitOnline(unit,e.target.checked)}/></label>)}</div></article>)}</div>{!inventory.groups.length&&<p>No hay habitaciones activas. Crealas primero en la sección Habitaciones de Configuración.</p>}<a className={s.manage} target="_blank" rel="noreferrer" href={localLink("settings","settings_tab=rooms")}>Administrar habitaciones</a></section>}</>
}
