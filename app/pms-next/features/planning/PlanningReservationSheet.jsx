"use client"
import{useCallback,useEffect,useRef,useState}from"react"
import{confirmLeaveAsync}from"../../core/SaveChanges"
import ReservationsWorkspaceBase from"../reservations/ReservationsWorkspaceBase"
import s from"./planningReservationSheet.module.css"

export default function PlanningReservationSheet({item,propertyId,allowedViews,onClose,onNavigate,onOpenFull}){
 const[pendingId,setPendingId]=useState(Number(item.id));
 const[expanded,setExpanded]=useState(false);
 const root=useRef(null),closeButton=useRef(null);
 async function close(){if(await confirmLeaveAsync("reservations",()=>{}))onClose?.()}
 async function openFull(){if(await confirmLeaveAsync("reservations",()=>{}))onOpenFull?.()}
 const handled=useCallback(()=>setPendingId(null),[]);
 useEffect(()=>{const before=document.activeElement;const node=root.current;const parent=node?.parentElement;const siblings=parent?Array.from(parent.children).filter(el=>el!==node):[];const previous=siblings.map(el=>[el,el.inert]);siblings.forEach(el=>{el.inert=true});closeButton.current?.focus({preventScroll:true});return()=>{previous.forEach(([el,value])=>{el.inert=value});if(before instanceof HTMLElement&&before.isConnected)before.focus({preventScroll:true})}},[]);
 return <div className={s.layer} ref={root} data-planning-reservation-sheet><div className={s.scrim} aria-hidden="true"/><section className={`${s.sheet} ${expanded?s.expanded:""}`} role="dialog" aria-modal="true" aria-label="Ficha de reserva en Planning"><header className={s.header}><div className={s.context}><button data-pms-back ref={closeButton} type="button" onClick={close} aria-label="Cerrar ficha y volver al Planning">Volver al calendario</button><span className={s.divider}/><span className={s.guest}>Reserva {item.numero_reserva||item.id}</span></div><div className={s.tools}><button type="button" aria-pressed={expanded} onClick={()=>setExpanded(value=>!value)} title={expanded?"Volver al panel lateral":"Ampliar sin salir del Planning"}>{expanded?"Reducir panel":"Ampliar ficha"}</button><button type="button" onClick={openFull} title="Abrir en Reservas">Ficha completa ↗</button><button type="button" className={s.close} onClick={close} aria-label="Cerrar reserva" title="Cerrar reserva"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></div></header><div className={s.body}><ReservationsWorkspaceBase propertyId={propertyId} allowedViews={allowedViews} focusReservationId={pendingId} onFocusHandled={handled} embedded onCloseEmbedded={close} onNavigate={onNavigate}/></div></section></div>
}
