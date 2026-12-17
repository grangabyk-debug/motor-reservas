"use client"
import {useEffect,useState} from "react"
import{supabase}from"../../../../lib/supabase"
import{propose}from"./roomPlanModel.mjs"
import {categoryOffer,selectableReservationRoom,suggestRoomsForGuests} from "./reservationCategoryModel.mjs"
import{roomCleaningStatus}from"./reservationGuestModel.mjs"
import ReservationDailyCalendar from"./ReservationDailyCalendar"
import c from "./reservationCategory.module.css"
import {groupRoomsForView} from "../../core/roomOrder"
import w from "./reservationWizard.module.css"
const dateLabel=value=>value?String(value).split("-").reverse().join("/"):"—"
const unavailable=r=>!selectableReservationRoom(r)
const status=r=>r.activa===false?"Inactiva":r.estado==="fuera_servicio"?"Fuera de servicio":r.estado==="mantenimiento"?"Mantenimiento":r.available?(r.calendarRateMissing?"Sin tarifa":"Disponible"):r.commercialRestriction?({stop_sell:"Venta cerrada",cta:"Entrada cerrada",ctd:"Salida cerrada",min_stay:"Estadía mínima"}[r.commercialRestriction]||"Restricción comercial"):"Ocupada / bloqueada"
export default function ReservationRoomPicker({minorCount=0,propertyId,promoCode="",allowOffers,rooms,selectedIds,selectedNames,capacity,guests,roomPlans={},currency,finalRateCaption,formatRate,onToggle,onAdd,locked=false,start,end,nights,dailySnapshot,formatNet}){
 const [counts,setCounts]=useState({}),[query,setQuery]=useState(""),[view,setView]=useState("category"),[expanded,setExpanded]=useState({})
 const normalize=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase()
 const ordered=groupRoomsForView(rooms,"category").flatMap(g=>g.rooms)
 const suggestedIds=suggestRoomsForGuests(ordered,selectedIds,guests)
 const proposedCapacity=capacity+rooms.filter(r=>suggestedIds.includes(String(r.id))).reduce((n,r)=>n+Number(r.capacidad),0)
 const available=rooms.filter(r=>!unavailable(r)),blocked=rooms.filter(unavailable),matches=r=>normalize([r.nombre,r.tipo,r.floor_name].join(" ")).includes(normalize(query)),visible=available.filter(matches),visibleBlocked=blocked.filter(matches)
 function list(items){return groupRoomsForView(items,"category").map(group=><section key={group.key||group.name} className={w.roomGroup}><h4>{group.name} <small>{group.rooms.length}</small></h4>{group.rooms.map(room=>{const disabled=unavailable(room),active=!disabled&&selectedIds.includes(String(room.id)),suggested=!disabled&&!active&&suggestedIds.includes(String(room.id));return <button type="button" key={room.id} className={w.roomRow} data-selected={active} disabled={disabled||locked||(!active&&selectedIds.length>=5)} aria-pressed={active} onClick={()=>onToggle(room)}><span className={w.check} aria-hidden="true">{active?"✓":""}</span><span className={w.identity}><b>{room.nombre}</b><small>{room.capacidad||1} personas{suggested?" · Sugerida":""}</small><small className={c.cleaningLabel} data-tone={roomCleaningStatus(room).tone}>Ahora: {roomCleaningStatus(room).label}</small></span><span className={w.roomStatus} data-available={!disabled}>{status(room)}</span><span className={w.roomPrice}><b>{room.calendarRateMissing?"Sin tarifa":formatRate(room)}</b><small>{room.calendarRateMissing?"Revisar tarifa":"/ noche"}</small></span></button>})}</section>)}
 return <><div className={w.selectionSummary} role="status"><div><small>Seleccionadas</small><b>{selectedIds.length} {selectedIds.length===1?"habitación":"habitaciones"}</b><span>{selectedNames.join(", ")||"Sin selección"}</span></div><div><small>Capacidad / huéspedes</small><b>{capacity} / {guests} pax</b><span>{capacity>=guests?"Capacidad suficiente":"Falta capacidad"}</span></div></div>{selectedIds.length>0&&<div className={c.selected}>{available.filter(r=>selectedIds.includes(String(r.id))).map(r=><div key={r.id}><span>{r.tipo} · {r.nombre}{roomPlans[r.id]&&<small> · {roomPlans[r.id].name}</small>}</span><b>{r.calendarRateMissing?"Sin tarifa":roomPlans[r.id]?formatNet(roomPlans[r.id].net_total)+" estadía":formatRate(r)+" / noche"}</b>{!locked&&<button type="button" aria-label={"Quitar "+r.nombre} onClick={()=>onToggle(r)}>×</button>}</div>)}</div>}{!locked&&capacity<guests?<div className={c.autoAssign}><button type="button" className={c.addPrimary} disabled={!suggestedIds.length} onClick={()=>onAdd(suggestedIds)}>Agregar sugerencia</button><small>{suggestedIds.length? "Propuesta: "+suggestedIds.map(id=>rooms.find(r=>String(r.id)===id)?.nombre||id).join(", ")+(proposedCapacity>guests?" · Alternativa grupal de "+proposedCapacity+" plazas para "+guests+" personas.":" · capacidad exacta y orden del planning."):"No hay una combinación de capacidad exacta con tarifa. Elegí manualmente otra opción disponible."}</small>{allowOffers&&suggestedIds.length===1&&!selectedIds.length&&<SuggestedPrice {...{propertyId,start,end,guests,minorCount,formatNet,promoCode}} id={suggestedIds[0]}/>}</div>:null}<div className={w.listHeading}><b>Disponibles · {available.length}</b><small>{currency} · {finalRateCaption}</small></div><div className={c.filters}><label>Buscar habitación o categoría<input type="search" disabled={view==="calendar"} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Ej. Doble, 201…"/></label><div className={c.view}><button type="button" aria-pressed={view==="category"} onClick={()=>setView("category")}>Categorías</button><button type="button" aria-pressed={view==="unit"} onClick={()=>setView("unit")}>Habitaciones</button>{!locked&&<button type="button" aria-pressed={view==="calendar"} onClick={()=>setView("calendar")}>Calendario</button>}</div></div><div className={c.stayContext}><span>Entrada <b>{dateLabel(start)}</b></span><span>Salida <b>{dateLabel(end)}</b></span><span><b>{nights}</b> noches</span></div>{view!=="calendar"&&<div role="status" className={c.result}>{visible.length} de {available.length} disponibles para toda la estadía</div>}{view==="calendar"&&!locked?<ReservationDailyCalendar key={start+":"+end} snapshot={dailySnapshot} start={start} end={end} guests={guests} selectedIds={selectedIds} formatNet={formatNet}/>:view==="unit"?<div className={w.roomList}>{list(visible)}</div>:<div className={c.categoryTableWrap}><table className={c.categoryTable}><thead><tr><th>Categoría</th><th>Base / noche</th><th>Por agregar</th><th>Capacidad libre</th><th>Cantidad</th><th><span>Acción</span></th></tr></thead><tbody>{groupRoomsForView(visible,"category").map(group=>{const offer=categoryOffer(group.rooms,selectedIds),max=offer.max,n=max?Math.min(max,Math.max(1,Number(counts[group.name])||1)):0,ids=group.rooms.filter(r=>offer.priced.includes(r)).slice(0,n).map(r=>String(r.id)),key=group.key||group.name;return <CategoryRow key={key} group={group} offer={offer} max={max} n={n} ids={ids} expanded={!!expanded[key]} onExpand={()=>setExpanded(old=>({...old,[key]:!old[key]}))} onCount={value=>setCounts(old=>({...old,[group.name]:value}))} onAdd={onAdd} locked={locked} formatRate={formatRate} list={list}/>})}</tbody></table></div>}{view!=="calendar"&&!visible.length&&<p className={w.formHint}>{available.length?"No hay habitaciones que coincidan con la búsqueda.":"No hay habitaciones disponibles para estas fechas."}</p>}{view!=="calendar"&&visibleBlocked.length>0&&<details className={w.unavailable}><summary>{visibleBlocked.length} habitaciones no disponibles</summary><div className={w.roomList} role="group" aria-label="Habitaciones no disponibles">{list(visibleBlocked)}</div></details>}</>
}

function CategoryRow({group,offer,max,n,ids,expanded,onExpand,onCount,onAdd,locked,formatRate,list}){return <><tr><th scope="row"><button type="button" className={c.categoryExpand} aria-expanded={expanded} onClick={onExpand}>{group.name} <small>{expanded?"Ocultar":"Ver unidades"}</small></button>{offer.withoutRate>0&&<small>{offer.withoutRate} sin tarifa configurada</small>}</th><td>{offer.priced.length?formatRate(group.rooms.find(r=>offer.priced.includes(r))):"—"}</td><td>{offer.free}</td><td>{offer.capacity} pax</td><td><select aria-label={"Cantidad "+group.name} disabled={!max||locked} value={n} onChange={e=>onCount(Number(e.target.value))}>{max?Array.from({length:max},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>):<option value={0}>0</option>}</select></td><td><button className={c.addPrimary} type="button" disabled={locked||!ids.length} onClick={()=>onAdd(ids)}>Agregar</button></td></tr>{expanded&&<tr><td colSpan={6}>{list(group.rooms)}</td></tr>}</>}

function SuggestedPrice({propertyId,start,end,guests,minorCount,formatNet,promoCode,id}){
 const [result,setResult]=useState(null)
 const code=promoCode.trim().toUpperCase(),key=JSON.stringify([propertyId,start,end,guests,minorCount,code,id])
 useEffect(()=>{
  let active=true
  const rooms=[{id,guests,minors:minorCount}]
  const timer=setTimeout(async()=>{
   try{
    const {data,error}=await supabase.rpc("hl_reception_stay_offers",{pid:propertyId,arrival:start,departure:end,rooms,code})
    if(error||!data)throw Error()
    const plan=propose(rooms,data,{},code).chosen[id]
    if(active)setResult({key,plan})
   }catch{if(active)setResult({key,failed:true})}
  },200)
  return()=>{active=false;clearTimeout(timer)}
 },[key])
 if(result?.key!==key)return <small role="status">Consultando promociones…</small>
 if(result.failed)return <small>Confirmá las tarifas al agregar la habitación.</small>
 const plan=result.plan
 if(!plan)return null
 return <strong role="status">{plan.name} · {formatNet(plan.net_total)} por la estadía{plan.net_total<(plan.compare_total??plan.base_total)?" · Ahorrás "+formatNet((plan.compare_total??plan.base_total)-plan.net_total):""}</strong>
}
