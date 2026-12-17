"use client"

import{useEffect,useMemo,useRef,useState}from"react"
import{matchesThread,canRead}from"./inboxFilters.mjs"
import AgentDesk from "./AgentDesk"
import {StartDesk,GuestPanel} from "./InboxDesk"
import useInboxData from"./useInboxData"
import GuestPortalComposer from"./GuestPortalComposer"
import LateCheckoutDecision from"./LateCheckoutDecision"
import s from"./messages.module.css"

const initials=name=>String(name||"H").trim().split(/\s+/).map(x=>x[0]).join("").slice(0,2).toUpperCase()
const time=value=>value?new Intl.DateTimeFormat("es-AR",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"}).format(new Date(value)):"—"
const date=value=>value?new Intl.DateTimeFormat("es-AR",{day:"2-digit",month:"short"}).format(new Date(`${String(value).slice(0,10)}T12:00:00`)):"—"
const money=(value,currency="ARS")=>new Intl.NumberFormat("es-AR",{style:"currency",currency:currency||"ARS",maximumFractionDigits:0}).format(Number(value)||0)
const normalize=value=>String(value||"").trim().toLowerCase()
const channelLabel=value=>value==="guest_portal"?"Portal del huésped":value||"Canal"
const cleanGuestMessage=value=>String(value||"Mensaje sin texto").replace(/^(solicitud|mensaje) del huésped\s*:\s*/i,"").trim()||"Mensaje sin texto"

function reservationTone(status){const value=normalize(status);if(value.includes("cancel")||value.includes("no_show")||value.includes("no show"))return"red";if(value.includes("pend")||value.includes("tent"))return"yellow";if(value)return"green";return"neutral"}
function roomTone(status){const value=normalize(status);if(value.includes("fuera")||value.includes("bloq")||value.includes("manten"))return"red";if(value.includes("sucia")||value.includes("limpieza")||value.includes("pend"))return"yellow";if(value.includes("lista")||value.includes("limpia")||value.includes("dispon"))return"green";return"neutral"}
function ContextCard({label,value,detail,tone="neutral"}){return <article className={s.contextCard} data-tone={tone}><small>{label}</small><b>{value||"—"}</b>{detail&&<span>{detail}</span>}</article>}

function OperationalContext({context,loading,onNavigate,allowedViews=[],propertyId,onRefresh}){
  const allowed=useMemo(()=>new Set(allowedViews),[allowedViews])
  if(loading&&!context)return <div className={s.contextPanel}><div className={s.contextLoading}>Conectando conversación con la operación del hotel…</div></div>
  if(!context?.linked)return <div className={s.contextPanel}><div className={s.contextEmpty}><b>Sin vínculo operativo todavía</b><span>Se vincula automáticamente sólo con coincidencias exactas de email o teléfono. No se adivina por nombre.</span></div></div>
  const reservation=context.reservation,guest=context.guest,rooms=context.rooms||[],payments=context.payments||{},housekeeping=context.housekeeping||[],maintenance=context.maintenance||[],guestRequests=context.guest_requests||[]
  const lateRequest=guestRequests.find(item=>item.kind==="late_checkout"&&!['resolved','cancelled'].includes(item.status))||null
  const roomNames=rooms.map(room=>room.name).filter(Boolean).join(", ")||"Sin habitación"
  const firstRoom=rooms[0]
  return <div className={s.contextPanel}>
    <div className={s.contextTop}><div><small>CONTEXTO OPERATIVO</small><b>{reservation?`Reserva ${reservation.number||reservation.id}`:"Huésped reconocido"}</b></div><span className={s.linkBadge}>● Vinculado</span></div>
    <div className={s.contextGrid}>
      <ContextCard label="Huésped" value={guest?.name||reservation?.guest_name||"Huésped"} detail={[guest?.language,guest?.vip_level].filter(Boolean).join(" · ")}/>
      <ContextCard label="Estadía" value={reservation?`${date(reservation.arrival)} → ${date(reservation.departure)}`:"Sin reserva"} detail={reservation?.status||""} tone={reservationTone(reservation?.status)}/>
      <ContextCard label={rooms.length>1?"Habitaciones":"Habitación"} value={roomNames} detail={rooms.length>1?`${rooms.length} habitaciones`:firstRoom?.status||firstRoom?.type||""} tone={rooms.length===1?roomTone(firstRoom?.status):"neutral"}/>
      <ContextCard label="Saldo" value={money(payments.pending,payments.currency)} detail={`${money(payments.paid,payments.currency)} cobrado de ${money(payments.total,payments.currency)}`} tone={Number(payments.pending||0)>.009?"yellow":"green"}/>
      <ContextCard label="Peticiones" value={guestRequests.length?`${guestRequests.length} pendiente${guestRequests.length===1?"":"s"}`:"Sin pendientes"} detail={guestRequests[0]?.title||"Sin solicitudes abiertas"} tone={guestRequests.length?"yellow":"green"}/>
      <ContextCard label="Housekeeping" value={housekeeping.length?`${housekeeping.length} pendiente${housekeeping.length===1?"":"s"}`:"Sin pendientes"} detail={housekeeping[0]?.task_type||"Habitación al día"} tone={housekeeping.length?"yellow":"green"}/>
      <ContextCard label="Mantenimiento" value={maintenance.length?`${maintenance.length} incidencia${maintenance.length===1?"":"s"}`:"Sin incidencias"} detail={maintenance[0]?.title||"Sin problemas abiertos"} tone={maintenance.length?"red":"green"}/>
    </div>
    {lateRequest?<LateCheckoutDecision propertyId={propertyId} request={lateRequest} onChanged={onRefresh}/>:null}
    {reservation&&allowed.has("reservations")?<div className={s.contextActions}><button type="button" onClick={()=>onNavigate?.("reservations",{reservationId:Number(reservation.id),restoreScroll:false})}>Ver reserva</button></div>:null}
  </div>
}

function GuestMessageBubble({message,selected,context}){
  const guestName=selected?.contact_name||context?.guest?.name||context?.reservation?.guest_name||"Huésped"
  const rooms=(context?.rooms||[]).map(room=>room.name).filter(Boolean)
  const roomLabel=rooms.length?`Hab. ${rooms.join(", ")}`:"Portal del huésped"
  return <div className={s.bubble} style={{padding:"0",overflow:"hidden",borderColor:"color-mix(in srgb,var(--accent) 24%,var(--line))",background:"color-mix(in srgb,var(--accent) 3%,var(--panelSolid))"}}>
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:"10px",padding:"9px 12px 8px",borderBottom:"1px solid color-mix(in srgb,var(--accent) 14%,var(--line))",background:"color-mix(in srgb,var(--accent) 6%,var(--panelSolid))"}}>
      <div style={{display:"flex",alignItems:"center",gap:"8px",minWidth:0}}>
        <span style={{width:"24px",height:"24px",borderRadius:"50%",display:"grid",placeItems:"center",flex:"0 0 auto",background:"linear-gradient(145deg,var(--accent),var(--accent2))",color:"#fff",fontSize:"10px",fontWeight:900}}>{initials(guestName)}</span>
        <b style={{fontSize:"12.5px",color:"var(--accent)",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{guestName}</b>
      </div>
      <span style={{flex:"0 0 auto",padding:"4px 8px",borderRadius:"999px",border:"1px solid color-mix(in srgb,var(--accent) 20%,var(--line))",background:"color-mix(in srgb,var(--panelSolid) 86%,transparent)",color:"var(--muted)",fontSize:"10.5px",fontWeight:800}}>{roomLabel}</span>
    </div>
    <div style={{padding:"10px 12px 11px"}}>
      <div style={{fontSize:"14px",lineHeight:1.5,color:"var(--text)"}}>{cleanGuestMessage(message.text)}</div>
      <time style={{display:"block",marginTop:"6px",color:"var(--muted)",fontSize:"11px"}}>{time(message.occurred_at)}</time>
    </div>
  </div>
}

export default function MessagesWorkspace({focus,modules={},role,active=true,propertyId,onNavigate,allowedViews=[]}){
  const[filter,setFilter]=useState("open"),[channelFilter,setChannelFilter]=useState("all"),[query,setQuery]=useState(""),[selectedId,setSelectedId]=useState(""),[toast,setToast]=useState(""),[saving,setSaving]=useState(false)
  const manage=modules.ai&&["owner","admin","manager"].includes(role)
  const [starting,setStarting]=useState(false),[review,setReview]=useState(null)
  async function openDeskThread(id,entry=null){
    await data.load()
    setFilter("all");setChannelFilter("all");setQuery("");setReview(entry);setSelectedId(id);setStarting(false)
  }
  const data=useInboxData(propertyId,active,selectedId)
  const handled=useRef(null)
  useEffect(()=>{
    if(!active||!focus||focus.propertyId!==propertyId||handled.current===focus.nonce)return
    handled.current=focus.nonce
    setStarting(false);setReview(null);setFilter("unread");setSelectedId("");setChannelFilter("all");setQuery("")
  },[active,focus,propertyId])
  const log=useRef(null),panel=useRef(null)
  const[wide,setWide]=useState(false)
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>setWide(entry.contentRect.width>=800))
    observer.observe(panel.current)
    return()=>observer.disconnect()
  },[])
  const[foreground,setForeground]=useState(true)
  useEffect(()=>{
    const update=()=>setForeground(!document.hidden)
    update()
    document.addEventListener("visibilitychange",update)
    return()=>document.removeEventListener("visibilitychange",update)
  },[])
  const channels=useMemo(()=>Array.from(new Set(data.conversations.map(c=>c.channel))).filter(Boolean),[data.conversations])
  const visible=data.conversations.filter(thread=>matchesThread(thread,filter,channelFilter,query))
  const selected=data.conversations.find(thread=>thread.id===selectedId)
  const messages=data.messages,last=messages.at(-1)
  const context=selected?data.contexts[selected.id]:null
  const resolving=selected?Boolean(data.contextLoading[selected.id]):false

  useEffect(()=>{
    if(!active||!foreground||!selected?.id)return
    const refresh=()=>data.loadContext(selected.id)
    refresh()
    const timer=window.setInterval(refresh,60000)
    return()=>window.clearInterval(timer)
  },[active,foreground,selected?.id,selected?.last_message_at,data.loadContext])
  useEffect(()=>{
    if(!active||!foreground||!data.ready||!canRead(selected,last))return
    data.markRead(selected.id,selected.last_message_at,selected.unread_count).catch(()=>data.setError("No se pudo marcar como leído."))
  },[active,foreground,data.ready,selected?.id,selected?.last_message_at,selected?.unread_count,last?.id,data.markRead])
  useEffect(()=>{if(active&&log.current)log.current.scrollTop=log.current.scrollHeight},[active,selected?.id,last?.id])
  useEffect(()=>{if(!active||data.loading||typeof window==="undefined")return;const url=new URL(window.location.href),requested=url.searchParams.get("conversation");if(!requested)return;url.searchParams.delete("conversation");window.history.replaceState(window.history.state||{},"",url);const thread=data.conversations.find(item=>item.id===requested);if(!thread)return;setFilter("all");setChannelFilter("all");setQuery("");setStarting(false);setReview(null);setSelectedId(thread.id)},[active,data.loading,data.conversations])

  function notify(text){setToast(text);window.setTimeout(()=>setToast(""),2200)}
  function changeMailbox(id){setFilter(id);setSelectedId("")}
  function changeChannel(channel){setChannelFilter(channel);setSelectedId("")}
  async function changeStatus(status,label){if(!selected)return;setSaving(true);data.setError("");try{await data.setConversationStatus(selected.id,status);setSelectedId("");notify(label)}catch(err){data.setError(err?.message||"No se pudo actualizar la conversación.")}finally{setSaving(false)}}
  async function refreshSelected(){if(!selected?.id)return;await Promise.all([data.load({silent:true}),data.loadContext(selected.id)])}

  return <section className={s.page}>
    <section className={s.threads}>
      <header className={s.threadHead}><h2>Mensajes</h2><button type="button" className={s.iconButton} aria-label="Actualizar mensajes" onClick={()=>data.load()}>↻</button></header>
      <button className={s.primary} onClick={()=>{setSelectedId("");setReview(null);setStarting(true)}}>{allowedViews.includes("reservations")?"＋ Iniciar conversación":"Próximos mensajes"}</button>
      {manage&&<button className={s.action} style={{marginLeft:12}} onClick={()=>{setSelectedId("");setReview(null);setStarting("agent")}}>✦ OlivIA · Canales y flujos</button>}
      <label className={s.threadSearch}>⌕<input value={query} onChange={e=>{setQuery(e.target.value);setSelectedId("")}} placeholder="Buscar conversación"/></label>
      <div className={s.filters}>
        <select aria-label="Bandeja" value={filter} onChange={e=>changeMailbox(e.target.value)}>
          {[["open","Abiertas"],["unread","Sin leer"],["archived","Archivo"],["trash","Papelera"],["all","Todas"]].map(([key,label])=><option key={key} value={key}>{label} ({data.conversations.filter(t=>matchesThread(t,key,channelFilter,query)).length})</option>)}
        </select>
        <select aria-label="Canal" value={channelFilter} onChange={e=>changeChannel(e.target.value)}><option value="all">Todos los canales</option>{channels.map(c=><option key={c} value={c}>{channelLabel(c)}</option>)}</select>
      </div>
      {data.error&&!selected&&<p role="alert" className={s.notice}>{data.error}</p>}
      <div className={s.threadList}>{visible.map(thread=><button type="button" key={thread.id} className={`${s.thread} ${selectedId===thread.id?s.threadActive:""}`} onClick={()=>{setStarting(false);setReview(null);setSelectedId(thread.id)}}><span className={s.avatar}>{initials(thread.contact_name||thread.channel)}</span><span><b>{thread.contact_name||thread.contact_phone||thread.contact_email||"Contacto"}</b><small>{thread.last_message_text||"Sin mensajes"}</small></span><time>{time(thread.last_message_at)}</time>{thread.unread_count>0&&<em>{thread.unread_count}</em>}</button>)}</div>
      {data.loading&&<div className={s.emptyConversation}>Cargando mensajes…</div>}{!data.loading&&!visible.length&&<div className={s.emptyConversation}>No hay conversaciones en esta bandeja.</div>}
    </section>
    <section ref={panel} className={`${s.conversation} ${starting||selectedId&&selected?s.conversationOpen:""}`}>
      {data.error&&<div className={`${s.setupBanner} ${s.errorBanner}`}><small>{data.error}</small></div>}
      {starting==="agent"&&manage?<AgentDesk modules={modules} propertyId={propertyId} onClose={()=>setStarting(false)}/>:starting?<StartDesk canStart={allowedViews.includes("reservations")} propertyId={propertyId} onOpen={openDeskThread} onClose={()=>setStarting(false)}/>:selected?<>
        <header className={s.conversationHead}><div className={s.conversationIdentity}><button type="button" className={`${s.iconButton} ${s.mobileBack}`} aria-label="Volver a conversaciones" onClick={()=>setSelectedId("")}>←</button><span className={s.avatar}>{initials(selected.contact_name||selected.channel)}</span><span><b>{selected.contact_name||selected.contact_phone||selected.contact_email||"Contacto"}</b><small>{channelLabel(selected.channel)} · {selected.contact_phone||selected.contact_email||channelLabel(selected.channel)}</small></span></div><div className={s.conversationActions}>{selected.status!=="open"&&<button type="button" className={s.action} disabled={saving} onClick={()=>changeStatus("open","Conversación reabierta")}>Reabrir</button>}{selected.status==="open"&&<button type="button" className={s.iconButton} title="Archivar" aria-label="Archivar conversación" disabled={saving} onClick={()=>changeStatus("archived","Conversación archivada")}>▱</button>}{selected.status!=="trash"&&<button title="Papelera" type="button" className={s.iconButton} aria-label="Mover conversación a papelera" disabled={saving} onClick={()=>changeStatus("trash","Conversación movida a papelera")}>⌫</button>}</div></header>
        <details open={wide} className={s.details} key={selected.id}><summary>Huésped y reserva</summary><GuestPanel propertyId={propertyId} thread={selected} context={context} canMaintain={allowedViews.includes("maintenance")} onNavigate={onNavigate}><OperationalContext context={context} loading={resolving} onNavigate={onNavigate} allowedViews={allowedViews} propertyId={propertyId} onRefresh={refreshSelected}/></GuestPanel></details>
        <div className={s.messages} ref={log} role="log" aria-label="Historial">{data.more&&<button className={s.action} type="button" onClick={data.older}>Ver mensajes anteriores</button>}{messages.map(message=>message.direction==="outbound"?<div key={message.id} className={`${s.bubble} ${s.mine}`}>{message.text||"Mensaje sin texto"}<time>{time(message.occurred_at)}</time></div>:selected.channel==="guest_portal"?<GuestMessageBubble key={message.id} message={message} selected={selected} context={context}/>:<div key={message.id} className={s.bubble}>{message.text||"Mensaje sin texto"}<time>{time(message.occurred_at)}</time></div>)}{!messages.length&&<div className={s.emptyConversation}>{data.ready?"Todavía no hay mensajes.":"Cargando conversación…"}</div>}</div>
        {selected.status!=="open"?<div className={s.composerPending}>Reabrí la conversación para continuar.</div>:selected.channel==="guest_portal"?<GuestPortalComposer agentMessage={modules.ai?(last?.direction==="inbound"?last.id:last?.payload?.in_reply_to):null} key={selected.id} initialDraft={review?.conversation_id===selected.id?review.body:""} guestName={selected.contact_name}  propertyId={propertyId} conversationId={selected.id} reservationId={allowedViews.includes("reservations")&&context?.linked?context.reservation?.id:null} onSent={()=>{setReview(null);return refreshSelected()}}/>:<div className={s.composerPending}>Solo lectura · Respondé desde el canal de origen.</div>}
      </>:<div className={s.emptyConversation}><div><b>Elegí una conversación</b>Al abrirla vas a ver también su contexto operativo.</div></div>}
    </section>
    {toast&&<div className={s.toast}>{toast}</div>}
  </section>
}
