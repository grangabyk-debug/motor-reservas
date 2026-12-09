"use client"
import{useCallback,useEffect,useRef,useState}from"react"
import ReservationsWorkspaceBase from"../reservations/ReservationsWorkspaceBase"
import s from"./planningReservationSheet.module.css"

export default function PlanningReservationSheet({item,propertyId,allowedViews,onClose,onNavigate,onOpenFull}){
 const[pendingId,setPendingId]=useState(Number(item.id)),[expanded,setExpanded]=useState(false);
 const root=useRef(null),closeButton=useRef(null);
 const handled=useCallback(()=>setPendingId(null),[]);
 useEffect(()=>{const before=document.activeElement;const node=root.current;const parent=node?.parentElement;const siblings=parent?Array.from(parent.children).filter(el=>el!==node):[];const previous=siblings.map(el=>[el,el.inert]);siblings.forEach(el=>{el.inert=true});closeButton.current?.focus({preventScroll:true});return()=>{previous.forEach(([el,value])=>{el.inert=value});if(before instanceof HTMLElement&&before.isConnected)before.focus({preventScroll:true})}},[]);
 return <div className={s.layer} ref={root} data-planning-reservation-sheet><div className={s.scrim} aria-hidden="true"/><section className={s.sheet} data-expanded={expanded?"true":"false"} role="dialog" aria-label="Ficha de reserva en Planning"><header className={s.header}><div className={s.context}><button data-pms-back ref={closeButton} type="button" onClick={onClose} aria-label="Cerrar ficha y volver al Planning">← Planning</button><span className={s.divider}/><span className={s.guest}>Reserva {item.numero_reserva||item.id}</span></div><div className={s.tools}><button type="button" onClick={()=>setExpanded(v=>!v)} aria-pressed={expanded}>{expanded?"Reducir":"Ampliar"}</button><button type="button" onClick={onOpenFull}>Ficha completa ↗</button><button type="button" onClick={onClose} aria-label="Cerrar reserva" title="Cerrar reserva">×</button></div></header><div className={s.body}><ReservationsWorkspaceBase propertyId={propertyId} allowedViews={allowedViews} focusReservationId={pendingId} onFocusHandled={handled} embedded onCloseEmbedded={onClose} onNavigate={onNavigate}/></div></section></div>
}
