"use client"
import{useCallback,useEffect,useRef,useState}from"react"
import{confirmLeaveAsync}from"../../core/SaveChanges"
import ReservationsWorkspaceBase from"../reservations/ReservationsWorkspaceBase"
import ReservationMidStayRoomSplitControl from"../reservations/ReservationMidStayRoomSplitControl"
import PlanningStayEditor from"./PlanningStayEditor"
import{eligibleStay,firstCut}from"./planningStayModel.mjs"
import s from"./planningReservationSheet.module.css"
import{planningStageLabel}from"./planningLifecycle"
import{planningSummary}from"./planningSummaryModel.mjs"
import{paymentStateLabel}from"./planningPayment"

const ACTIONS=[
 {id:"notes",label:"Notas",section:"notes"},
 {id:"folio",label:"Folio y pagos",section:"folio"},
 {id:"stay",label:"Editar estadía / habitación",section:"rooms",action:"editStay"},
 {id:"guest",label:"Datos del huésped",section:"guest"},
 {id:"overview",label:"Acciones de reserva",section:"overview"},
]
const fmtMoney=(value,currency)=>{try{return new Intl.NumberFormat("es-AR",{style:"currency",currency:currency||"ARS"}).format(Number(value)||0)}catch{return String(value??"—")}}

export default function PlanningReservationSheet({item,room,rooms=[],inventory=[],today,suggestedSplitRoomId,propertyId,allowedViews,onClose,onLocate,onNavigate,onOpenFull,context="planning",initialSection,initialAction,pins=["notes","folio","stay"],onPinsChange}){
 const reception=context==="reception";
 const [editing,setEditing]=useState(null)
 const canAssign=!reception&&eligibleStay(item,today)
 const scheduled=item._room_detail?.segment_role==="scheduled_room"&&item._room_detail?.planning_chain
 const canDivide=canAssign&&!item.planning_pending_rooms?.length&&!item._room_detail?.planning_chain&&firstCut(item.fecha_entrada)<item.fecha_salida
 const openEditor=action=>{setMenu(false);setEditing({action,item})}
 const assignmentActions=canAssign?<>{canDivide?<button type="button" onClick={()=>openEditor("split")}>Dividir estadía</button>:null}<button type="button" onClick={()=>openEditor("unassign")}>Desasignar habitación</button></>:null
 const[pendingId,setPendingId]=useState(Number(item.id));
 const[expanded,setExpanded]=useState(false),[desk,setDesk]=useState(reception||Boolean(initialSection||initialAction)),[summaryOpen,setSummaryOpen]=useState(false),[menu,setMenu]=useState(false),[summaryTab,setSummaryTab]=useState("overview");
 const[route,setRoute]=useState({section:initialSection,action:initialAction});
 const summary=planningSummary(item),historical=Boolean(item._room_checkout_date||item._room_detail?.segment_role==="previous_room"),closed=item.no_show||["finalizada","cancelada"].includes(item.estado);
 const root=useRef(null),closeButton=useRef(null);
 async function close(){if(await confirmLeaveAsync("reservations",()=>{}))onClose?.()}
 async function openFull(){if(await confirmLeaveAsync("reservations",()=>{}))onOpenFull?.()}
 function launch(section="overview",action){setRoute({section,action});setPendingId(Number(item.id));setMenu(false);setDesk(true)}
 function togglePin(id){onPinsChange?.(pins.includes(id)?pins.filter(key=>key!==id):[...pins.slice(-2),id])}
 async function compact(){if(await confirmLeaveAsync("reservations",()=>{})){setDesk(false);setExpanded(false);setSummaryOpen(false)}}
 const handled=useCallback(()=>setPendingId(null),[]);
 useEffect(()=>{const before=document.activeElement;const node=root.current;const parent=node?.parentElement;const siblings=parent?Array.from(parent.children).filter(el=>el!==node):[];const previous=siblings.map(el=>[el,el.inert]);siblings.forEach(el=>{el.inert=true});closeButton.current?.focus({preventScroll:true});return()=>{previous.forEach(([el,value])=>{el.inert=value});if(before instanceof HTMLElement&&before.isConnected)before.focus({preventScroll:true})}},[]);
 return <div className={s.layer} ref={root} data-planning-reservation-sheet>
  {editing?<PlanningStayEditor {...editing} inventory={inventory} propertyId={propertyId} stale={editing.item.planning_revision!==item.planning_revision} onClose={()=>setEditing(null)} onDone={onClose}/>:null}
  <div className={s.scrim} aria-hidden="true"/>
  <section className={[s.sheet,expanded?s.expanded:"",!desk?s.compact:""].join(" ")} role="dialog" aria-modal="true" aria-label={reception?"Ficha de reserva en recepción":"Ficha de reserva en Planning"} onKeyDown={e=>{if(e.key==="Escape"&&!desk){e.stopPropagation();close()}}}>
   <header className={s.header}>
    <div className={s.context}><button data-pms-back ref={closeButton} type="button" onClick={close}>{reception?"Volver a recepción":"Volver al calendario"}</button><span className={s.guest}>{summary.reference}</span></div>
    <div className={s.tools}>
     {desk&&!reception?<button type="button" onClick={compact}>Resumen</button>:null}
     {desk&&reception?<button type="button" aria-expanded={summaryOpen} onClick={()=>setSummaryOpen(v=>!v)}>Resumen rápido</button>:null}
     {desk?<button type="button" aria-pressed={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?"Reducir panel":"Ampliar ficha"}</button>:null}
     <button type="button" className={s.close} onClick={close} aria-label="Cerrar reserva">×</button>
    </div>
   </header>
   {(!desk||summaryOpen)?<section className={desk?s.summary:s.compactBody} aria-label="Resumen de reserva">
    <div className={s.identity}><span className={s.avatar}>{summary.guest.split(/\s+/).slice(0,2).map(v=>v[0]?.toUpperCase()).join("")}</span><div><h2>{summary.guest}</h2><small>{summary.reference}</small> <span className={s.stage}>{planningStageLabel(item)}{historical?" · Tramo anterior":""}</span></div></div>
    {!desk?<div className={s.quickActions}>
     {!closed&&!historical&&!item.planning_pending_rooms?.length&&item._room_detail?.segment_role!=="scheduled_room"?<button type="button" className={s.primary} onClick={()=>launch("overview",item.estado==="alojado"?"checkout":"checkin")}>{item.estado==="alojado"?"Check-out":"Check-in"}</button>:null}
     {pins.map(key=>{const a=ACTIONS.find(x=>x.id===key);return a?<button type="button" key={key} onClick={()=>launch(a.section,a.action)}>{a.label}</button>:null})}
     <button type="button" aria-expanded={menu} onClick={()=>setMenu(v=>!v)} aria-label="Más acciones">···</button>
    </div>:null}
    {!desk&&menu?<div className={s.actionMenu}><b>Acciones disponibles</b>{assignmentActions}{ACTIONS.map(a=><div key={a.id}><button type="button" onClick={()=>launch(a.section,a.action)}>{a.label}</button>{onPinsChange?<button type="button" aria-pressed={pins.includes(a.id)} aria-label={pins.includes(a.id)?"Quitar "+a.label+" de accesos rápidos":"Fijar "+a.label+" en accesos rápidos"} onClick={()=>togglePin(a.id)}>{pins.includes(a.id)?"★":"☆"}</button>:null}</div>)}</div>:null}
    {!desk?<div className={s.summaryTabs} role="group" aria-label="Información rápida"><button type="button" aria-pressed={summaryTab==="overview"} onClick={()=>setSummaryTab("overview")}>Resumen</button><button type="button" aria-pressed={summaryTab==="notes"} onClick={()=>setSummaryTab("notes")}>Notas</button><button type="button" onClick={()=>launch("folio")}>Folio y pagos</button></div>:null}
    {desk||summaryTab==="overview"?<>
    <div className={s.factCard}><div className={s.dates}><div><small>Ingreso</small><strong>{summary.arrival}</strong></div><span>→</span><div><small>Salida</small><strong>{summary.departure}</strong></div></div>{item.hora_llegada_estimada?<small>Llegada estimada · {item.hora_llegada_estimada.slice(0,5)}</small>:null}</div>
    <div className={s.factCard}><small>Habitación {rooms.length>1?"· tramo seleccionado":""}</small><strong>{room?.nombre||item._room_detail?.nombre||"Sin asignar"}{room?.tipo?" · "+room.tipo:""}</strong><div className={s.factLine}>{item._room_detail?.huespedes||summary.guests} huéspedes{rooms.length>1?" · "+rooms.length+" habitaciones en la reserva":""}{item._room_detail?.movement_locked?" · Movimiento fijo":""}</div>{!desk?<button type="button" onClick={()=>launch("rooms","editStay")}>Gestionar habitación y bloqueo</button>:null}{!desk&&onLocate?<button type="button" onClick={onLocate}>Ubicar en el calendario</button>:null}{!desk?assignmentActions:null}</div>
    {!desk&&scheduled?<div className={s.factCard}><strong>Traslado programado</strong><small>Desde {summary.arrival} · La habitación de destino debe estar limpia para confirmar.</small>{item.estado==="alojado"&&item.fecha_entrada<=today?<button type="button" onClick={()=>openEditor("transfer")}>Confirmar traslado</button>:null}</div>:null}
    {!desk&&!historical&&!scheduled&&item.estado==="alojado"&&<ReservationMidStayRoomSplitControl item={{...item,habitaciones_ids:item._reservation_room_ids||item.habitaciones_ids}} rooms={rooms} propertyId={propertyId} suggestedRoomId={suggestedSplitRoomId}/>}
    <div className={s.factCard}><small>Contacto</small><strong>{summary.email}</strong><span>{summary.phone}</span></div>
    <div className={s.factCard}><div className={s.factLine}><small>Total de reserva</small><strong>{fmtMoney(item.precio_total,item.moneda)}</strong></div><span>{paymentStateLabel(item)}</span>{!desk?<button type="button" onClick={()=>launch("folio")}>Consultar saldo y registrar pagos</button>:null}</div>
    <div className={s.factCard}><small>Origen</small><strong>{summary.source}</strong>{item.created_at?<small>Creada el {new Date(item.created_at).toLocaleDateString("es-AR")}</small>:null}</div>
    </>:null}
    {desk||summaryTab==="notes"?<div className={s.factCard}><small>Notas internas</small><p>{summary.notes}</p>{!desk?<button type="button" onClick={()=>launch("notes")}>Editar notas</button>:null}</div>:null}
   </section>:null}
   {desk?<div className={s.body}><ReservationsWorkspaceBase propertyId={propertyId} allowedViews={allowedViews} focusReservationId={pendingId} initialSection={route.section} initialAction={route.action} onFocusHandled={handled} embedded onCloseEmbedded={close} onNavigate={onNavigate}/></div>:null}
   <footer className={s.footer}>{!desk?<button type="button" className={s.primary} onClick={()=>launch()}>Abrir ficha de reserva</button>:null}<button type="button" onClick={openFull}>Ir a Reservas ↗</button></footer>
  </section>
 </div>
}
