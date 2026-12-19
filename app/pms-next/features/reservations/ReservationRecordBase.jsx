"use client"
import {chainParts} from "../planning/starterStay.mjs"
import CustomAnswers from "../reception/CustomAnswers"
import {StayRoute} from "../planning/StayChoices"
import {reservationOf} from "../../../../lib/propertyPaths.mjs"
import PackageBreakdown from"../rates/PackageBreakdown"
import{notifyPms}from"../../core/pmsFeedback.mjs"
import{SaveChanges,usePendingChanges,confirmDiscardAsync,confirmLeaveAsync}from"../../core/SaveChanges"

import{useEffect,useMemo,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{validPayment,paidTotal,netPayment}from"../../../pms-shared/core/paymentStatus.mjs"
import{reservationRoomingRows,reservationRoomingSummary}from"../planning/RoomingEditor"
import ReservationChannelLogo,{channelMeta}from"../planning/ReservationChannelLogo"
import ReservationChargePanel from"./ReservationChargePanel"
import ReservationFolioBilling from"./ReservationFolioBilling"
import{reservationAmounts,cancellationLines}from"./reservationTableModel.mjs"
import{commercialChargeAmount}from"./commercialChargeAmount.mjs"
import s from"./reservationRecord.module.css"
import v from"./reservationDesk.module.css"
import{roomArrivalState}from"./reservationRoomArrivalModel.mjs"
import PlanningPinnedSections from"./PlanningPinnedSections"

const fmtDate=value=>value?new Intl.DateTimeFormat("es-AR",{day:"2-digit",month:"short",year:"numeric"}).format(new Date(`${String(value).slice(0,10)}T12:00:00`)).replace(".",""):"—"
const fmtDateTime=value=>value?new Intl.DateTimeFormat("es-AR",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"}).format(new Date(value)).replace(".",""):"—"
const money=(value,currency="ARS")=>new Intl.NumberFormat("es-AR",{style:"currency",currency:currency||"ARS",maximumFractionDigits:2}).format(Number(value)||0)
const eventDay=value=>value?new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value)):""
const statusLabel=item=>item.no_show?"No-show":item.estado==="alojado"?"En hotel":item.estado==="finalizada"?"Finalizada":item.estado==="cancelada"?"Cancelada":item.estado==="tentativa"?"Tentativa":item.estado==="pendiente"?"Pendiente":"Confirmada"
const initials=name=>String(name||"H").trim().split(/\s+/).map(part=>part[0]).join("").slice(0,2).toUpperCase()
const RETURN_TARGETS=new Set(["tasks","requests","housekeeping","services","finance","dailycash","quotes","messages","audit","guests"])
const RETURN_KEY="hl:pms:return-reservation"

function EmptyCard({text,action,onAction}){return <div className={s.emptyCard}><span>{text}</span>{action&&onAction?<button type="button" onClick={onAction}>{action}</button>:null}</div>}
function RecordCard({title,action,onAction,headerExtra,children}){return <section className={s.card}><header><h3>{title}</h3>{headerExtra||action&&onAction?<>{headerExtra||<button type="button" onClick={onAction}>＋ {action}</button>}</>:null}</header>{children}</section>}

function historyPresentation(event,fallbackCurrency="ARS",reservation=null){
  const payload=event?.payload||{},currency=payload.after_currency||payload.before_currency||payload.currency||fallbackCurrency||"ARS"
  if(event?.event_type==="account"&&payload.before_rate!=null&&payload.after_rate!=null){
    const beforeRate=Number(payload.before_rate)||0,afterRate=Number(payload.after_rate)||0,beforeTotal=Number(payload.before_total)||0,afterTotal=Number(payload.after_total)||0
    if(afterRate===beforeRate){
      const delta=Math.abs(afterTotal-beforeTotal),late=Math.max(0,Number(reservation?.late_checkout_importe)||0),early=Math.max(0,Number(reservation?.early_checkin_importe)||0),same=(a,b)=>Math.abs(a-b)<.02
      const service=late>0&&same(delta,late)?" · Late check-out":early>0&&same(delta,early)?" · Early check-in":""
      return{title:`Cambio de tarifa${service}`,detail:`Tarifa ${money(beforeRate,currency)} → ${money(afterRate,currency)} por noche · Total ${money(beforeTotal,currency)} → ${money(afterTotal,currency)}`}
    }
    const movement=afterRate>beforeRate?"Upgrade":"Downgrade"
    return{title:`${afterRate>beforeRate?"↑ ":"↓ "}${movement} de tarifa`,detail:`Tarifa ${money(beforeRate,currency)} → ${money(afterRate,currency)} por noche · Total ${money(beforeTotal,currency)} → ${money(afterTotal,currency)}`}
  }
  if(event?.event_type==="room"&&payload.before_room_id!=null&&payload.after_room_id!=null)return{title:"Cambio de habitación",detail:`Habitación ${payload.before_room_id} → ${payload.after_room_id}`}
  if(event?.event_type==="stay"&&(payload.before_start||payload.after_start)){const before=`${fmtDate(payload.before_start)} → ${fmtDate(payload.before_end)}`,after=`${fmtDate(payload.after_start)} → ${fmtDate(payload.after_end)}`;return{title:"Estadía modificada",detail:`${before} · ahora ${after}`}}
  return{title:event?.title||event?.event_type||"Movimiento de reserva",detail:event?.detail||"Cambio registrado en la reserva."}
}

function serviceLines(item,room,rooms=[]){
  const cancellation=cancellationLines(item)
  if(cancellation)return cancellation
  const lines=[],assigned=rooms.length?rooms:[room].filter(Boolean)
  const nights=Math.max(1,Number(item.noches)||Math.round((new Date(`${item.fecha_salida}T12:00:00`)-new Date(`${item.fecha_entrada}T12:00:00`))/86400000)||1)
  const stayAmount=Number(item.tarifa_noche||0)*nights||Number(item.subtotal||item.precio_sin_impuestos_nacionales||item.precio_total||0)
  if(assigned.length>1)lines.push({key:"stay",title:chainParts(item).length?"Alojamiento por tramos":`Alojamiento grupal · ${assigned.length} habitaciones`,meta:`${item.regimen||"Alojamiento"} · ${nights} noche${nights===1?"":"s"}`,detail:`${assigned.map(item=>item.nombre).join(", ")} · ${fmtDate(item.fecha_entrada)} al ${fmtDate(item.fecha_salida)}`,amount:stayAmount})
  else lines.push({key:"stay",title:`${room?.tipo||"Habitación"} ${room?.nombre||""}`.trim(),meta:`${item.regimen||"Alojamiento"} · ${nights} noche${nights===1?"":"s"}`,detail:`Estadía del ${fmtDate(item.fecha_entrada)} al ${fmtDate(item.fecha_salida)}`,amount:stayAmount})
  const services=Array.isArray(item.servicios)?item.servicios.filter(row=>!item.no_show||!row?.no_show_penalty):[]
  services.forEach((service,index)=>{const qty=Number(service?.cantidad||service?.qty||1)||1,unit=Number(service?.precio||service?.price||service?.importe||0),total=Number(service?.total||service?.precio_total||unit*qty),chargedNights=Number(service?.noches||0),metaParts=[];if(qty>1)metaParts.push(`${qty} unidades`);if(chargedNights>0)metaParts.push(`${chargedNights} noche${chargedNights===1?"":"s"}`);lines.push({key:`service-${service?.id||index}`,title:service?.nombre||service?.name||service?.descripcion||"Servicio",meta:metaParts.join(" · ")||"Servicio",detail:service?.detalle||service?.detail||"",amount:total,finalAmount:service?.total_final})})
  if(Number(item.cochera_total)>0)lines.push({key:"parking",title:"Cochera",meta:"Adicional de estadía",detail:"",amount:Number(item.cochera_total)})
  if(Number(item.mascotas_total)>0)lines.push({key:"pets",title:"Mascotas",meta:"Adicional de estadía",detail:"",amount:Number(item.mascotas_total)})
  if(Number(item.early_checkin_importe)>0)lines.push({key:"early",title:"Early check-in",meta:"Servicio adicional",detail:"",amount:Number(item.early_checkin_importe)})
  if(Number(item.late_checkout_importe)>0)lines.push({key:"late",title:"Late check-out",meta:"Servicio adicional",detail:"",amount:Number(item.late_checkout_importe)})
  if(Number(item.extra)>0)lines.push({key:"extra",title:item.extra_descripcion||"Extra",meta:"Cargo adicional",detail:"",amount:Number(item.extra)})
  const discountAmount=Math.max(0,Number(item.descuento_importe)||0)
  if(discountAmount>0){
    const type=String(item.descuento_tipo||"").toLowerCase(),value=Math.max(0,Number(item.descuento_valor)||0),isPercent=type==="percent"||type==="porcentaje"
    const reason=String(item.descuento_motivo||"").trim()||"Motivo no documentado"
    const origin=String(item.descuento_origen||"manual").toLowerCase(),originLabel=origin==="rule"?"Regla configurada":origin==="promotion"?"Promoción configurada":origin==="package"?"Paquete":origin==="channel"?"Canal":"Ingresado manualmente"
    lines.push({key:"discount",kind:"discount",title:isPercent&&value>0?`Descuento ${value}%`:"Descuento aplicado",meta:`${originLabel} · −${money(commercialChargeAmount({amount:discountAmount},item),item.moneda)}`,detail:reason,amount:-discountAmount})
  }
  return lines
}

export default function ReservationRecord({item,room,rooms=[],payments=[],propertyId,onBack,onNavigate,onPrimaryAction,onNoShow,onCancel,onEdit,saving,allowedViews=[],attachments,operationalActions,canShowCancel=false,embedded=false,initialSection,onPendingCheckin,checkinSection}){
  const[events,setEvents]=useState([]),[conversation,setConversation]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(""),[section,setSection]=useState("overview"),[noteDraft,setNoteDraft]=useState(item.notas||""),[noteSaving,setNoteSaving]=useState(false),[chargeOpen,setChargeOpen]=useState(false),[,setChargeRevision]=useState(0),[historyDate,setHistoryDate]=useState(""),[historyOpen,setHistoryOpen]=useState(true)
  const canOpenMessages=allowedViews.includes("messages")
  const[savedNote,setSavedNote]=useState(item.notas||"");const noteDirty=noteDraft.trim()!==savedNote.trim();usePendingChanges("reservations",noteDirty);
  useEffect(()=>{setSavedNote(item.notas||"");const link=new URLSearchParams(window.location.search);setSection(embedded&&["overview","rooms","folio","guest","notes","documents","activity"].includes(initialSection)?initialSection:reservationOf(new URL(window.location.href))===String(item.id)&&link.get("reservationTab")==="folio"?"folio":"overview");setConversation(null);setNoteDraft(item.notas||"");setChargeOpen(false);setHistoryDate("");setHistoryOpen(true)},[item.id])
  useEffect(()=>{let cancelled=false;async function load(){if(!item?.id||!propertyId)return;setLoading(true);setError("");try{const conversationRequest=canOpenMessages?supabase.rpc("hl_get_reservation_conversation",{p_property_id:propertyId,p_reservation_id:Number(item.id)}):Promise.resolve({data:null,error:null});const timelineRequest=supabase.rpc("hl_get_reservation_operational_timeline",{p_property_id:propertyId,p_reservation_id:Number(item.id),p_limit:500});const[eventsRes,conversationRes]=await Promise.all([timelineRequest,conversationRequest]);if(eventsRes.error)throw eventsRes.error;if(!cancelled){const nextEvents=Array.isArray(eventsRes.data)?eventsRes.data:[];setEvents(nextEvents);setConversation(conversationRes?.error?null:conversationRes?.data||null);setHistoryDate(nextEvents.length?eventDay(nextEvents[0].created_at):"")}}catch(err){if(!cancelled)setError(err?.message||"No se pudo cargar el timeline operativo de la reserva.")}finally{if(!cancelled)setLoading(false)}}load();return()=>{cancelled=true}},[item?.id,propertyId,canOpenMessages])

  const itemPayments=useMemo(()=>payments.filter(payment=>Number(payment.reserva_id)===Number(item.id)&&validPayment(payment)),[payments,item.id])
  const paid=useMemo(()=>paidTotal(itemPayments),[itemPayments])
  const historyEvents=useMemo(()=>historyDate?events.filter(event=>eventDay(event.created_at)===historyDate):[],[events,historyDate])
  const account=reservationAmounts(item,paid)
  const assigned=rooms.length?rooms:[room].filter(Boolean),articles=serviceLines(item,room,assigned),total=Number(item.precio_total)||0,balance=Math.max(0,account.balance),nights=Math.max(1,Number(item.noches)||Math.round((new Date(`${item.fecha_salida}T12:00:00`)-new Date(`${item.fecha_entrada}T12:00:00`))/86400000)||1)
  const taxEnabled=Boolean(item.impuestos_desglosados),vatRate=taxEnabled?Math.max(0,Number(item.iva_porcentaje)||0):0,vatAmount=taxEnabled?Math.max(0,Number(item.iva_importe)||0):0,netAmount=taxEnabled?Math.max(0,Number(item.precio_sin_impuestos_nacionales)||Math.max(0,total-vatAmount)):total
  const addonGross=value=>{const net=Math.max(0,Number(value)||0);return taxEnabled?Math.round(net*(1+vatRate/100)*100)/100:net}
  const chargesTotal=articles.reduce((sum,line)=>sum+Number(line.amount||0),0),pricingMismatch=Math.abs(chargesTotal-netAmount)>.5
  const parts=chainParts(item),pending=item.no_show||["cancelada","finalizada","fusionada"].includes(item.estado)?[]:item.planning_pending_rooms||[]
  const roomSummary=pending.length?pending.map(p=>p.category).join(", ")+" · Por asignar":parts.length?parts.map(p=>p.nombre).join(" → "):assigned.length>1?`${assigned.length} habitaciones · ${assigned.map(item=>item.nombre).join(", ")}`:room?.nombre?`Habitación ${room.nombre}`:"Sin habitación"
  const roomingRows=reservationRoomingRows(item,assigned),roomingSummary=reservationRoomingSummary(item,assigned),channel=channelMeta(item.canal_reserva)

  function navigateFromRecord(target,options){
    if(typeof window!=="undefined"&&RETURN_TARGETS.has(target))try{window.sessionStorage.setItem(RETURN_KEY,JSON.stringify({id:Number(item.id),name:item.nombre_huesped||"",code:item.numero_reserva||item.id}))}catch{}
    onNavigate?.(target,options)
  }
  function openConversation(){if(!conversation?.id)return;if(typeof window!=="undefined"){const url=new URL(window.location.href);url.searchParams.set("conversation",String(conversation.id));window.history.replaceState(window.history.state||{},"",url)}navigateFromRecord("messages",{restoreScroll:false})}
  function openGuestRequest(event){if(!event?.entity_id)return;if(typeof window!=="undefined"){const url=new URL(window.location.href);url.searchParams.set("guest_request",String(event.entity_id));url.searchParams.delete("request_reservation");window.history.replaceState(window.history.state||{},"",url);window.dispatchEvent(new CustomEvent("hl:guest-request-focus",{detail:{id:String(event.entity_id)}}))}navigateFromRecord("requests",{restoreScroll:false})}
  async function saveInternalNote(){if(noteSaving||!noteDirty)return;setNoteSaving(true);setError("");try{const value=noteDraft.trim();const{data:written,error:updateError}=await supabase.from("reservas").update({notas:value||null}).eq("id",item.id).eq("property_id",propertyId).select("notas").single();if(updateError||!written||(written.notas||"")!==value)throw updateError||Error("No se confirmó el guardado de la nota.");setSavedNote(value);setNoteDraft(value);notifyPms("Nota guardada")}catch(err){notifyPms(err?.message||"No se pudo guardar la nota interna.",{tone:"error"});setError(err?.message||"No se pudo guardar la nota interna.")}finally{setNoteSaving(false)}}

  const tabs=[["overview","Resumen"],["rooms","Habitaciones"],["folio","Folio"],["guest","Huésped"],["notes","Notas y operación"],["documents","Documentos"],["activity","Actividad"]]
  const arrivalState=roomArrivalState(item,new Date().toLocaleDateString("en-CA"))
  const primaryAllowed=!pending.length&&!saving&&!item.no_show&&!["finalizada","cancelada"].includes(item.estado)
  async function go(next){if(next===section||noteSaving)return;if(!await confirmLeaveAsync("reservations",()=>setNoteDraft(savedNote)))return;setSection(next)}
  useEffect(()=>{if(checkinSection?.reservationId===item.id&&checkinSection.section==="folio")void go("folio")},[checkinSection,item.id])
  return <div className={v.desk} data-reservation-desk>
    {!embedded&&<button type="button" className={v.back} data-pms-back onClick={async()=>{if(!noteSaving&&await confirmLeaveAsync("reservations",()=>{}))onBack?.()}}>← Reservas</button>}
    <div className={v.layout}><aside className={v.context} aria-label="Datos de la estadía"><header className={v.header}><div><small>Reserva {item.numero_reserva||item.id}</small><h2>{item.nombre_huesped}</h2><p>{roomSummary} · {channel.label}</p></div><div className={v.headerActions}><span className={v.state}>{statusLabel(item)}</span><button type="button" className={v.primary} disabled={!primaryAllowed} onClick={onPrimaryAction}>{item.estado==="alojado"?"Check-out":"Check-in"}</button>{arrivalState.partial&&onPendingCheckin&&<button type="button" disabled={saving} onClick={onPendingCheckin}>Ingresar pendientes ({arrivalState.pending.length})</button>}</div></header>
    <div className={v.stay}><div><small>Entrada</small><b>{fmtDate(item.fecha_entrada)}</b></div><div><small>Salida</small><b>{fmtDate(item.fecha_salida)}</b></div><div><small>Noches</small><b>{nights}</b></div><div><small>Huéspedes</small><b>{item.cantidad_huespedes||1}</b></div><div className={v.stayAmount}><small>{item.no_show?"Penalidad por ausencia":"Total de reserva"}</small><b>{item.no_show&&!account.total?"Sin cargo":money(account.total,item.moneda)}</b></div><div className={v.stayAmount}><small>{account.payment==="credit"?"Saldo a favor":"Saldo de reserva"}</small><b>{money(account.payment==="credit"?-account.balance:balance,item.moneda)}</b></div></div><div className={v.contextActions}><button type="button" disabled={saving} onClick={onEdit}>Editar reserva</button><button type="button" onClick={()=>go("folio")}>Ver folio</button></div></aside>
    <div className={v.workspace}>
    {embedded&&<PlanningPinnedSections propertyId={propertyId} tabs={tabs} section={section} onGo={go} disabled={noteSaving}/>}
    <nav className={v.tabs} aria-label="Secciones de la reserva" data-hl-tabs="section">{tabs.map(([key,label])=><button type="button" key={key} aria-pressed={section===key} onClick={()=>go(key)}>{label}</button>)}</nav>
    {error&&<p role="alert" className={v.error}>{error}</p>}
    <div className={v.body}>
    {section==="overview"&&<section className={v.panel}><h3>Estadía y acciones</h3><StayRoute {...{parts,pending}} onPlanning={allowedViews.includes("planning")&&onNavigate?()=>navigateFromRecord("planning"):null}/>{operationalActions}<CustomAnswers pid={propertyId} scope="reservation" record={item.id}/><dl className={v.details}><div><dt>Estado</dt><dd>{statusLabel(item)}</dd></div>{item.no_show&&<div><dt>Importe original</dt><dd>{money(total,item.moneda)}</dd></div>}<div><dt>Origen</dt><dd>{channel.label}</dd></div><div><dt>Habitaciones</dt><dd>{roomSummary}</dd></div><div><dt>Armado de camas</dt><dd>{roomingSummary}</dd></div><div><dt>Régimen</dt><dd>{item.regimen||"Alojamiento"}</dd></div><div><dt>Fecha de creación</dt><dd>{fmtDate(item.created_at)}</dd></div></dl><div className={v.actions}><button type="button" onClick={()=>onNavigate?.("planning")}>Ver en Planning</button></div><div className={v.actions}><button type="button" disabled={saving||["alojado","finalizada","cancelada"].includes(item.estado)} onClick={onNoShow}>{item.no_show?"Reabrir no-show":"Marcar no-show"}</button>{canShowCancel&&<button type="button" disabled={saving} className={v.danger} onClick={onCancel}>Cancelar reserva</button>}</div></section>}
    {section==="rooms"&&<section className={v.panel}><div style={{marginTop:12}}><RecordCard title="Rooming / habitaciones">{roomingRows.length?<div className={s.compactList}>{roomingRows.map(row=>{const parts=[];if(row.matrimonial)parts.push(`${row.matrimonial} matrimonial${row.matrimonial===1?"":"es"}`);if(row.individual)parts.push(`${row.individual} individual${row.individual===1?"":"es"}`);const changed=row.soldAs!==row.physicalCategory;return <div key={row.key}><span><b>Hab. {row.name} · vendida como {row.soldAs}</b><small>Asignada: {row.physicalCategory}{changed?" · categoría física distinta":""} · {row.guests} huésped{row.guests===1?"":"es"} · {parts.length?parts.join(" + "):"Rooming sin configurar"}</small></span><strong>{money(row.rate,item.moneda)}<small style={{display:"block",fontWeight:600,color:"var(--muted)"}}>/ noche</small></strong></div>})}</div>:<EmptyCard text="Esta reserva no tiene Rooming por habitación."/>}</RecordCard></div>
<div className={v.actions}><button type="button" disabled={saving} onClick={onEdit}>Editar habitaciones de la reserva</button></div></section>}
    {section==="folio"&&<section className={v.panel+" "+v.folioPanel} aria-label="Cuenta del huésped">{pricingMismatch&&<p role="alert" className={v.error}>Los cargos no coinciden con la base de la reserva. Revisá el precio y los descuentos antes de ajustar la cuenta.</p>}<PackageBreakdown item={item}/><ReservationFolioBilling key={propertyId+":"+item.id} reservation={item} rooms={assigned} propertyId={propertyId} onNavigate={navigateFromRecord} onCharge={folio=>setChargeOpen(folio.id)} canRegisterPayment={allowedViews.includes("dailycash")}/><details className={v.priceDetail}><summary>{item.no_show?"Detalle del precio original":item.estado==="cancelada"?"Detalle de la cancelación":"Detalle del precio pactado"}</summary><dl>{articles.map(line=><div key={line.key}><dt>{line.title}</dt><dd>{money(commercialChargeAmount(line,item),item.moneda)}</dd></div>)}{taxEnabled&&<><div><dt>Base sin impuestos nacionales</dt><dd>{money(netAmount,item.moneda)}</dd></div><div><dt>IVA {vatRate}%</dt><dd>{money(vatAmount,item.moneda)}</dd></div></>}<div><dt>{item.no_show?"Importe original":"Total de reserva"}</dt><dd>{money(total,item.moneda)}</dd></div></dl></details></section>}
    {section==="guest"&&<section className={v.panel}><h3>Datos del titular</h3><dl className={v.details}><div><dt>Nombre</dt><dd>{item.nombre_huesped||"—"}</dd></div><div><dt>Correo</dt><dd>{item.email_huesped||"—"}</dd></div><div><dt>Teléfono</dt><dd>{item.telefono_huesped||"—"}</dd></div><div><dt>País</dt><dd>{item.pais_huesped||"—"}</dd></div><div><dt>Documento</dt><dd>{item.dni_huesped||"—"}</dd></div><div><dt>Llegada estimada</dt><dd>{item.hora_llegada_estimada||"Sin especificar"}</dd></div>{item.provincia_estado_huesped&&<div><dt>Provincia / región</dt><dd>{item.provincia_estado_huesped}</dd></div>}{item.direccion_huesped&&<div><dt>Domicilio</dt><dd>{item.direccion_huesped}</dd></div>}</dl>{(item.habitaciones_detalle||[]).some(d=>d.menores!=null)&&<><h3>Distribución registrada</h3><dl className={v.details}>{(item.habitaciones_detalle||[]).filter(d=>d.menores!=null).map((d,i)=><div key={d.habitacion_id||i}><dt>{d.nombre||"Habitación"}</dt><dd>{Number(d.adultos)||0} adulto(s) · {Number(d.menores)||0} menor(es)</dd></div>)}</dl></>}<div className={v.actions}><button type="button" disabled={saving} onClick={()=>onEdit("details")}>Editar datos</button>{canOpenMessages&&conversation?.id&&<button type="button" onClick={openConversation}>Abrir conversación</button>}</div></section>}
    {section==="notes"&&<section className={v.panel}><h3>Notas y coordinación</h3><div style={{display:"grid",gap:7,width:"100%"}}><strong style={{fontSize:10.5}}>Notas internas</strong><textarea value={noteDraft} onChange={event=>{setNoteDraft(event.target.value);void 0}} placeholder="Escribí información importante para el equipo…" rows="5" style={{width:"100%",minHeight:92,boxSizing:"border-box",resize:"vertical",border:"1px solid var(--line)",borderRadius:9,padding:"9px 10px",background:"color-mix(in srgb,var(--panelSolid) 88%,transparent)",color:"var(--text)",font:"inherit",fontSize:10.5,lineHeight:1.45,outline:"none",verticalAlign:"top"}}/><div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8}}><small style={{margin:0}}>Visible para el equipo del hotel</small><SaveChanges dirty={noteDirty} busy={noteSaving} onClick={saveInternalNote} style={{marginTop:0}} label="Guardar nota"/></div></div><div className={v.actions}>{allowedViews.includes("tasks")&&<button type="button" onClick={()=>navigateFromRecord("tasks")}>Tareas</button>}{allowedViews.includes("requests")&&<button type="button" onClick={()=>navigateFromRecord("requests")}>Peticiones</button>}{allowedViews.includes("housekeeping")&&<button type="button" onClick={()=>navigateFromRecord("housekeeping")}>Housekeeping</button>}</div></section>}
    {section==="documents"&&<section className={v.panel}><h3>Documentos y archivos</h3>{attachments}<p>Los comprobantes financieros y las facturas se gestionan desde Folio.</p><button type="button" onClick={()=>go("folio")}>Ver folios y comprobantes</button></section>}
    {section==="activity"&&<section className={v.panel}><RecordCard title="Timeline operativo" headerExtra={<div style={{display:"flex",alignItems:"center",gap:6}}><div className={s.historyFilter}><span>Fecha</span><input type="date" value={historyDate} onChange={event=>setHistoryDate(event.target.value)} aria-label="Filtrar timeline por fecha"/></div><button type="button" onClick={()=>setHistoryOpen(value=>!value)} aria-expanded={historyOpen} aria-label={historyOpen?"Ocultar timeline":"Mostrar timeline"} title={historyOpen?"Ocultar timeline":"Mostrar timeline"}>{historyOpen?"▴":"▾"}</button></div>}>{historyOpen?(loading?<EmptyCard text="Cargando timeline…"/>:!events.length?<EmptyCard text="Todavía no hay eventos operativos registrados para esta reserva."/>:historyEvents.length?<div style={{maxHeight:230,overflow:"auto"}}><div className={s.compactList}>{historyEvents.map(event=>{const view=historyPresentation(event,item.moneda,item);return <div key={event.id}><span><b>{view.title}</b><small>{view.detail}{event.actor_name?` · ${event.actor_name}`:" · Sistema"}</small></span><span style={{display:"grid",justifyItems:"end",gap:4}}><strong>{fmtDateTime(event.created_at)}</strong>{event.source==="guest_request"&&allowedViews.includes("requests")?<button type="button" onClick={()=>openGuestRequest(event)} style={{border:"1px solid var(--line)",borderRadius:7,background:"var(--panelSolid)",color:"var(--accent)",padding:"4px 7px",font:"inherit",fontSize:9,fontWeight:850,cursor:"pointer"}}>Abrir petición</button>:null}</span></div>})}</div></div>:<EmptyCard text="No hay eventos operativos registrados en esa fecha."/>):<EmptyCard text="Timeline contraído."/>}</RecordCard></section>}
    </div>
    </div>
    </div>
    {chargeOpen?<ReservationChargePanel reservation={item} propertyId={propertyId} initialFolioId={chargeOpen} onClose={()=>setChargeOpen(false)} onOpenCatalog={allowedViews.includes("services")?()=>{setChargeOpen(false);navigateFromRecord("services",{restoreScroll:false})}:undefined} onSaved={({event})=>{if(event){setEvents(current=>[event,...current]);setHistoryDate(eventDay(event.created_at))}setChargeRevision(value=>value+1)}}/>:null}

  </div>
}
