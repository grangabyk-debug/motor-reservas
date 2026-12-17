"use client"

import {useEffect,useLayoutEffect,useRef,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import {paidTotal} from "../../../pms-shared/core/paymentStatus.mjs"
import {roomArrivalState,roomSelection,needsArrivalConfirmation,arrivalStatusAllowsCheckin,checkinGate} from "./reservationRoomArrivalModel.mjs"
import {exportFinanceModel} from "./reservationExportFinance.mjs"
import styles from "./reservationCheckin.module.css"

const fmtDate=value=>{if(!value)return "—";const d=new Date(`${String(value).slice(0,10)}T12:00:00`);return Number.isNaN(d.getTime())?"—":new Intl.DateTimeFormat("es-AR",{day:"2-digit",month:"2-digit",year:"numeric"}).format(d)}
const statusLabel=value=>({alojado:"En hotel",finalizada:"Finalizada",cancelada:"Cancelada",tentativa:"Tentativa",pendiente:"Pendiente",confirmada:"Confirmada"}[value]||"Sin confirmar")
const todayKey=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`}
const money=(amount,currency)=>new Intl.NumberFormat("es-AR",{style:"currency",currency:currency||"ARS",maximumFractionDigits:2}).format(amount)
const roomLabel=room=>({libre:"Libre",limpia:"Limpia",inspeccionada:"Inspeccionada",sucia:"Sucia"}[String(room.estado||"").toLowerCase()]||"No disponible")
const isBlocked=room=>room.activa===false||!["libre","limpia","inspeccionada","sucia"].includes(String(room.estado||"").toLowerCase())

function StateIcon({tone}){
 return <svg className={styles.stateIcon} viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/>{tone==="ok"?<path d="m8 12 2.5 2.5L16.5 8.5"/>:tone==="block"?<path d="m9 9 6 6m0-6-6 6"/>:<path d="M12 7v6m0 4h.01"/>}</svg>
}

function Control({label,detail,tone,action,onAction,busy}){
 return <li className={styles.control} data-tone={tone}>
   <StateIcon tone={tone}/>
   <div className={styles.controlText}><strong>{label}</strong><span>{detail}</span></div>
   {action?<button type="button" className={styles.link} onClick={onAction} disabled={busy}>{action}<span aria-hidden="true"> ›</span></button>:<span className={styles.result}>{tone==="ok"?"Listo":tone==="block"?"Requerido":"Pendiente"}</span>}
 </li>
}

async function readFolio(item){
 // Advisory only, no folio creation/reconciliation and no mutations on opening.
 try{
  const [f,i,a]=await Promise.all([
   supabase.from("hotel_folios").select("id,reservation_id,currency,status").eq("property_id",item.property_id).eq("reservation_id",item.id).neq("status","void"),
   supabase.from("hotel_folio_items").select("reservation_id,folio_id,total,currency,status").eq("property_id",item.property_id).eq("reservation_id",item.id),
   supabase.from("hotel_folio_payment_allocations").select("reservation_id,folio_id,amount,currency").eq("property_id",item.property_id).eq("reservation_id",item.id),
  ])
  if(f.error||i.error||a.error||!f.data?.length)return null
  const ids=new Set(f.data.map(row=>String(row.id))),items=(i.data||[]).filter(row=>ids.has(String(row.folio_id))),allocations=(a.data||[]).filter(row=>ids.has(String(row.folio_id)))
  // An empty ledger is not proof that the stay is paid.
  if(!items.some(row=>row.status==="active")|| (i.data||[]).length>=1000 || (a.data||[]).length>=1000)return null
  const model=exportFinanceModel([item],{folios:f.data,items,allocations,deposits:[]})
  return [...(model.byId.get(String(item.id))?.folios||[])].map(([currency,cents])=>({currency,amount:cents/100}))
 }catch{return null}
}

export default function ReservationCheckinDialog({item,onClose,onConfirm,onHousekeeping,onConfirmReservation,onResolve,saving,error}){
 const[guests,setGuests]=useState([]),[payments,setPayments]=useState([]),[policy,setPolicy]=useState("allow"),[loading,setLoading]=useState(true),[loadError,setLoadError]=useState(""),[freshRooms,setFreshRooms]=useState(null),[confirmedDirty,setConfirmedDirty]=useState(false),[operationalDay,setOperationalDay]=useState(""),[selectedRooms,setSelectedRooms]=useState([]),[folio,setFolio]=useState(null),[folioLoading,setFolioLoading]=useState(true),[retry,setRetry]=useState(0)
 const dialog=useRef(null),heading=useRef(null)
 useLayoutEffect(()=>{
  const node=dialog.current
  if(!node)return
  node.showModal()
  heading.current?.focus({preventScroll:true})
  return()=>{if(node.open)node.close()}
 },[])
 const day=operationalDay||todayKey(),arrivalState=roomArrivalState(item,day),candidates=freshRooms??(item?.rooms?.length?item.rooms:[item?.room].filter(Boolean)),pendingRooms=candidates.filter(room=>arrivalState.pending.includes(String(room.id))),chosen=roomSelection(arrivalState,selectedRooms),assigned=pendingRooms.filter(room=>chosen.includes(Number(room.id))),dirty=assigned.filter(room=>String(room.estado||"").toLowerCase()==="sucia"),blocked=assigned.filter(isBlocked)

 useEffect(()=>{
  if(!item?.id||!item?.property_id){setLoading(false);setLoadError("No se pudo identificar la reserva.");return}
  let cancelled=false
  setLoading(true);setLoadError("");setFreshRooms(null);setConfirmedDirty(false);setOperationalDay("");setSelectedRooms([]);setFolio(null);setFolioLoading(true)
  const roomIds=item.habitaciones_ids?.length?item.habitaciones_ids:[item.habitacion_id].filter(Boolean)
  ;(async()=>{try{
   const[g,p,s,r,d]=await Promise.all([
    supabase.from("hotel_reservation_guests").select("id,role,full_name,document_number,document_front_path,document_back_path,checked_out_at").eq("property_id",item.property_id).eq("reservation_id",item.id),
    supabase.from("pagos").select("id,monto,refunded_amount,estado,moneda").eq("property_id",item.property_id).eq("reserva_id",item.id),
    supabase.from("property_settings").select("settings").eq("property_id",item.property_id).maybeSingle(),
    roomIds.length?supabase.from("habitaciones").select("id,nombre,estado,activa").eq("property_id",item.property_id).in("id",roomIds):Promise.resolve({data:[]}),
    supabase.rpc("hl_operational_date",{p_property_id:item.property_id}),
   ])
   if(d.error)throw d.error;if(g.error)throw g.error;if(p.error)throw p.error;if(s.error)throw s.error;if(r.error)throw r.error;if(cancelled)return
   const actualDay=item.tipo_estadia==="day_use"?todayKey():String(d.data||"")
   if(!/^\d{4}-\d{2}-\d{2}$/.test(actualDay))throw Error("No se pudo determinar el día operativo.")
   setFreshRooms(r.data||[]);setOperationalDay(actualDay);setSelectedRooms(roomArrivalState(item,actualDay).eligible);setGuests(g.data||[]);setPayments(p.data||[]);setPolicy(s.data?.settings?.preferences?.checkin_dirty_room_policy||"allow")
  }catch(err){if(!cancelled)setLoadError(err?.message||"No se pudo completar el control previo.")}
  finally{if(!cancelled)setLoading(false)}})()
  readFolio(item).then(value=>{if(!cancelled){setFolio(value);setFolioLoading(false)}})
  return()=>{cancelled=true}
 },[item?.id,item?.property_id,retry])

 if(!item)return null
 const {future,past,dirtyBlocked,canConfirm}=checkinGate({item,operationalDay:operationalDay||day,chosen,assigned,blocked,dirty,policy,confirmedDirty,loadError:loadError||(!operationalDay?"Día operativo no comprobado":""),loading})
 const needsConfirmation=needsArrivalConfirmation(item),allowedStatus=arrivalStatusAllowsCheckin(item),activeGuests=guests.filter(g=>!g.checked_out_at),hasContact=Boolean(String(item.email_huesped||"").trim()||String(item.telefono_huesped||"").trim()),hasDocument=Boolean(item.dni_huesped||activeGuests.some(g=>g.document_number||g.document_front_path||g.document_back_path)),guestTarget=Math.max(1,Number(item.cantidad_huespedes)||1),guestReady=activeGuests.length>=guestTarget
 const paid=paidTotal(payments.filter(p=>String(p.moneda||item.moneda||"ARS")===String(item.moneda||"ARS"))),hasGuarantee=paid>0||Boolean(item.garantia_tipo||item.garantia_ultimos4)
 const outstanding=folio?.some(row=>row.amount>.01),financeDetail=folioLoading?"Consultando cuenta…":folio?.length?folio.map(row=>row.amount>.01?`Pendiente ${money(row.amount,row.currency)}`:row.amount<-.01?`A favor ${money(-row.amount,row.currency)}`:`Sin saldo (${row.currency})`).join(" · ")+(!hasGuarantee?" · Sin prepago o garantía":""):"Saldo no verificado"+(!hasGuarantee?" · Sin prepago o garantía":"")
 const missingRoom=item.planning_pending_rooms?.length||!assigned.length||assigned.length!==chosen.length||blocked.length
 const resolve=(target)=>onResolve?.(target)
 const checks=[
  {label:"Estado de la reserva",detail:needsConfirmation?"Confirmá la reserva para poder ingresar.":allowedStatus?"Admite check-in.":"El estado actual no permite el ingreso.",tone:allowedStatus?"ok":"block",action:needsConfirmation&&onConfirmReservation?"Confirmar reserva":null,onAction:onConfirmReservation},
  {label:"Fecha de llegada",detail:future?`Llegada prevista para el ${fmtDate(item.fecha_entrada)}.`:past?"La estadía quedó fuera de fecha.":"Fecha habilitada para el ingreso.",tone:future||past?"block":"ok",action:(future||past)&&onResolve?"Editar estadía":null,onAction:()=>resolve("stay")},
  {label:"Datos de contacto",detail:hasContact?"Correo o teléfono registrado.":"Falta correo o teléfono.",tone:hasContact?"ok":"warn",action:!hasContact&&onResolve?"Completar":null,onAction:()=>resolve("details")},
  {label:"Identificación",detail:hasDocument?"Documento o identificación registrada.":"Falta registrar el documento.",tone:hasDocument?"ok":"warn",action:!hasDocument&&onResolve?"Completar":null,onAction:()=>resolve("details")},
  {label:"Pasajeros",detail:`${activeGuests.length} de ${guestTarget} pasajeros registrados.`,tone:guestReady?"ok":"warn"},
  {label:"Asignación de habitación",detail:item.planning_pending_rooms?.length?"Hay habitaciones pendientes de asignar en Planning.":!chosen.length?"Seleccioná una habitación habilitada para ingresar.":missingRoom?blocked.length?`Revisar ${blocked.map(r=>r.nombre).join(", ")}.`:"Falta validar la asignación.":`${assigned.length} habitación${assigned.length===1?"":"es"} asignada${assigned.length===1?"":"s"}.`,tone:missingRoom?"block":"ok",action:missingRoom&&onResolve?"Revisar":null,onAction:()=>resolve("stay")},
  {label:"Limpieza",detail:dirty.length?`${dirty.map(r=>r.nombre).join(", ")} · ${dirtyBlocked?"Ingreso bloqueado por política del hotel":policy==="manager_only"?"Requiere autorización de un supervisor":"Requiere confirmación excepcional"}.`:"Sin alertas de limpieza en la selección.",tone:dirtyBlocked?"block":dirty.length?"warn":"ok",action:(dirty.length||blocked.length)&&onHousekeeping?"Housekeeping":null,onAction:onHousekeeping},
  {label:"Saldo y garantía",detail:financeDetail,tone:!folioLoading&&folio?.length&&!outstanding&&hasGuarantee?"ok":"warn",action:onResolve?"Ver folio":null,onAction:()=>resolve("folio")},
 ]
 const blockers=checks.filter(c=>c.tone==="block").length,warnings=checks.filter(c=>c.tone==="warn").length
 const busy=saving||loading||Boolean(loadError)
 return <dialog ref={dialog} className={styles.dialog} aria-labelledby="reservation-checkin-title" onCancel={e=>{e.preventDefault();if(!saving)onClose()}}>
  <header className={styles.header}>
   <div className={styles.heading}><div className={styles.headerIcon} aria-hidden="true"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5M4 12h11m-4-4 4 4-4 4"/></svg></div><div><h2 ref={heading} tabIndex={-1} id="reservation-checkin-title">Registrar check-in</h2><p>{item.nombre_huesped||"Huésped"} <span aria-hidden="true">·</span> {item.numero_reserva||item.id}</p></div></div>
   <button type="button" className={styles.close} aria-label="Cerrar check-in" title="Cerrar" onClick={onClose} disabled={saving}>×</button>
  </header>
  <div className={styles.body} aria-busy={loading}>
   <div className={styles.summary}>
    <div><span className={styles.meta}>Estadía</span><strong>{fmtDate(item.fecha_entrada)} <span className={styles.dateArrow}>→</span> {fmtDate(item.fecha_salida)}</strong><span className={styles.meta}>{guestTarget} huésped{guestTarget===1?"":"es"} · {assigned.length?assigned.map(r=>r.nombre).join(", "):"Sin selección de habitación"}</span></div>
    <div className={styles.transition}><span className={styles.meta}>Estado de la reserva</span><div><span className={styles.status}>{statusLabel(item.estado)}</span><span aria-hidden="true" className={styles.dateArrow}>→</span><span className={styles.nextStatus}>En hotel</span></div></div>
   </div>
   {loading?<div role="status" className={styles.loading}><span className={styles.spinner}/> Verificando la reserva y las habitaciones…</div>:loadError?<div className={styles.error} role="alert"><strong>No pudimos verificar la reserva.</strong><span>{loadError}</span><button type="button" className={styles.link} disabled={saving} onClick={()=>setRetry(v=>v+1)}>Reintentar</button></div>:<>
   {pendingRooms.length>1&&<fieldset className={styles.rooms}><legend>Habitaciones que ingresan <span>{chosen.length} seleccionada{chosen.length===1?"":"s"}</span></legend><div className={styles.roomActions}><button className={styles.link} type="button" disabled={busy} onClick={()=>{setSelectedRooms(arrivalState.eligible);setConfirmedDirty(false)}}>Seleccionar habilitadas</button><button className={styles.link} type="button" disabled={busy} onClick={()=>{setSelectedRooms([]);setConfirmedDirty(false)}}>Limpiar selección</button></div>{pendingRooms.map(room=>{const id=String(room.id),eligible=arrivalState.eligible.includes(id);return <label key={id} className={styles.roomRow}><input type="checkbox" checked={selectedRooms.includes(id)} disabled={busy||!eligible} onChange={e=>{setSelectedRooms(prev=>e.target.checked?[...prev,id]:prev.filter(x=>x!==id));setConfirmedDirty(false)}}/><strong>{room.nombre}</strong><span>{eligible?roomLabel(room):"No habilitada para esta fecha"}</span></label>})}<span className={styles.meta}>Solo ingresan las habitaciones seleccionadas.</span></fieldset>}
   <div className={styles.sectionHead}><h3>Control de ingreso</h3><span className={styles.count} data-tone={blockers?"block":warnings?"warn":"ok"}>{blockers?`${blockers} por resolver`:warnings?`${warnings} aviso${warnings===1?"":"s"}`:"Todo listo"}</span></div>
   <ul className={styles.controls}>{checks.map(check=><Control key={check.label} {...check} busy={busy}/>)}</ul>
   {dirty.length>0&&!dirtyBlocked&&<div className={styles.dirtyWarning} role="alert"><strong>Ingreso con habitación sucia</strong><p>La habitación continuará sucia hasta que Housekeeping la limpie. El ingreso excepcional quedará registrado.</p><label><input type="checkbox" checked={confirmedDirty} onChange={e=>setConfirmedDirty(e.target.checked)} disabled={saving}/> Confirmo que deseo registrar el ingreso igualmente.</label></div>}
   </>}
   {error&&<div className={styles.error} role="alert">{error}</div>}
  </div>
  <footer className={styles.footer}>
   <div className={styles.footerMessage} aria-live="polite">{loading?"Verificando controles…":loadError?"Reintentá la verificación.":blockers?"Resolvé los controles requeridos.":dirty.length&&!confirmedDirty?"Confirmá el ingreso excepcional.":warnings?"Los avisos no impiden el check-in.":"Todo listo para registrar el ingreso."}</div>
   <div className={styles.buttons}><button type="button" className={styles.secondary} onClick={onClose} disabled={saving}>Cancelar</button><button type="button" className={styles.primary} onClick={()=>onConfirm(confirmedDirty,chosen)} disabled={saving||loading||!canConfirm}>{saving?"Registrando…":dirty.length?"Confirmar ingreso excepcional":"Confirmar check-in"}</button></div>
  </footer>
 </dialog>
}
