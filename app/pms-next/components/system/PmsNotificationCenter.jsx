"use client"
import { notificationIndexes } from "../../../../lib/notificationIndexes.mjs"
import{useCallback,useEffect,useMemo,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import s from"./pms-notification-center.module.css"
import{publicNotificationAllowed}from"../../core/publicLaunchMenu.mjs"
import{loadReadRows,normalizeReadIds,balanceReadKey,notifyReadError}from"./notificationReadState"
import{normalizeSound,setSoundPreference,playNotificationSound}from"./notificationSound"
import Icon from "./PmsNoticeIcon"
import NotificationSettings from"./NotificationSettings"
import {arrivalNotice,dayWindow} from "./shiftAlerts.mjs"
import{isBookingNew,buildReservationAlerts}from"./notificationReservationAlerts"
import{useNotificationDelivery}from"./useNotificationDelivery"
import{buildWithdrawalAlerts}from"./withdrawalNotifications.mjs"
import WithdrawalNoticeDetail from"./WithdrawalNoticeDetail"
import{auditNotifications}from"./nightAuditDigest.mjs"

const FILTERS=[["all","Todas"],["shift","Turno"],["reservations","Reservas"],["withdrawal","Solicitudes"],["ota","OTAs"],["operation","Operación"],["payments","Cobros"],["system","Sistema"]]
const matches=(item,filter)=>filter==="shift"?!!item.category:item.kind===filter
const PRIORITY_LABEL={critical:"Urgente",high:"Importante",normal:"Pendiente",info:"Info"}
const PRIORITY_RANK={critical:0,high:1,normal:2,info:3}
const CLOSED_STATES=new Set(["cancelada","cancelled","canceled","finalizada","no_show","fusionada"])
const PAID_STATES=new Set(["confirmado","confirmed","pagado","paid"])
const VOID_PAYMENT_STATES=new Set(["anulado","cancelado","reembolsado","refunded","void"])


function isoToday(timeZone){try{return new Intl.DateTimeFormat("en-CA",{timeZone:timeZone||Intl.DateTimeFormat().resolvedOptions().timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())}catch{return new Date().toISOString().slice(0,10)}}
function shortDate(value){const p=String(value||"").split("-");return p.length===3?`${p[2]}/${p[1]}`:String(value||"")}
function money(value,currency="ARS"){try{return new Intl.NumberFormat("es-AR",{style:"currency",currency:currency||"ARS",maximumFractionDigits:0}).format(Number(value)||0)}catch{return`${currency||"ARS"} ${Number(value)||0}`}}
function roomIds(reservation){return[...new Set([reservation?.habitacion_id,...(Array.isArray(reservation?.habitaciones_ids)?reservation.habitaciones_ids:[])].filter(Boolean).map(String))]}
function roomName(rooms,id){return rooms.find(room=>String(room.id)===String(id))?.nombre||"Sin habitación"}
function otaDetail(notification){const meta=notification?.metadata&&typeof notification.metadata==="object"?notification.metadata:{},stay=meta.arrival_date&&meta.departure_date?`${shortDate(meta.arrival_date)} → ${shortDate(meta.departure_date)}`:"",room=[meta.room_type,meta.room_name?`Hab. ${meta.room_name}`:""].filter(Boolean).join(" · "),reservation=meta.reservation_number?`Reserva ${meta.reservation_number}`:"";return[notification.provider_name||meta.provider||"OTA",meta.guest_name,stay,room,reservation].filter(Boolean).join(" · ")||notification.detail||"Actualización recibida"}
function otaPriority(notification){const meta=notification?.metadata&&typeof notification.metadata==="object"?notification.metadata:{};if(meta.severity==="critical"||meta.requires_action)return"critical";const type=String(notification?.event_type||"").toLowerCase();if(type==="booking_new")return"critical";if(type==="booking_cancelled")return"high";return"normal"}
function legacyReadKey(propertyId,userId){return`hl:pms-notification-reads:${propertyId||"none"}:${userId||"anonymous"}`}
function getLegacyReadIds(propertyId,userId){try{return new Set(JSON.parse(window.localStorage.getItem(legacyReadKey(propertyId,userId))||"[]").map(String))}catch{return new Set()}}
function sortItems(items){return items.sort((a,b)=>Number(Boolean(a.read))-Number(Boolean(b.read))||(PRIORITY_RANK[a.priority]??9)-(PRIORITY_RANK[b.priority]??9)||String(b.createdAt||"").localeCompare(String(a.createdAt||"")))}

function buildItems({ota=[],reads=[],derivedReads=new Set(),newReservations=[],reservations=[],payments=[],rooms=[],maintenance=[],operationalEvents=[],timeZone}){
  const today=isoToday(timeZone),readIds=new Set((reads||[]).map(row=>String(row.notification_id))),items=[]
  const direct=buildReservationAlerts(newReservations,ota,derivedReads,readIds);items.push(...direct.items)
  ;(ota||[]).filter(row=>!direct.covered.has(String(row.id))&&(!row.reservation_id||!["booking_new","booking_cancelled","booking_canceled"].includes(row.event_type))).forEach(row=>items.push({id:`ota-${row.id}`,kind:"ota",target:row.reservation_id?"reservation":"channelmanager",reservationAlert:isBookingNew(row),priority:otaPriority(row),icon:"ota",title:row.title||"Actualización OTA",detail:otaDetail(row),reservationId:row.reservation_id||null,notificationId:row.id,createdAt:row.created_at,read:readIds.has(String(row.id))}))
  const paidByReservation=new Map()
  ;(payments||[]).forEach(payment=>{const state=String(payment.estado||"").toLowerCase();if(VOID_PAYMENT_STATES.has(state))return;if(state&&!PAID_STATES.has(state))return;const key=String(payment.reserva_id||"");paidByReservation.set(key,(paidByReservation.get(key)||0)+Number(payment.monto||0))})
  ;(reservations||[]).forEach(reservation=>{const state=String(reservation.estado||"").toLowerCase();if(CLOSED_STATES.has(state)||reservation.no_show||reservation.merged_into_id||!["confirmada","alojado","pendiente"].includes(state))return;const ids=roomIds(reservation),guest=reservation.nombre_huesped||reservation.numero_reserva||"Huésped";if(String(reservation.fecha_entrada||"")===today&&state!=="alojado"){const notice=state==="confirmada"?arrivalNotice(reservation,today,rooms,reservations,derivedReads):null;if(notice)items.push(notice);if(notice?.category!=="ready"){const id=`checkin-${reservation.id}-${today}`;items.push({id,kind:"operation",priority:"high",icon:"in",title:"Check-in pendiente",detail:`${guest} · ${roomName(rooms,ids[0])}`,reservationId:reservation.id,target:"reservation",createdAt:reservation.created_at||`${today}T00:00:00`,read:derivedReads.has(id)})}}if(String(reservation.fecha_salida||"")===today&&state==="alojado"){const id=`checkout-${reservation.id}-${today}`;items.push({id,kind:"operation",priority:"high",icon:"out",title:"Salida pendiente",detail:`${guest} · ${roomName(rooms,ids[0])}`,reservationId:reservation.id,target:"reservation",createdAt:reservation.created_at||`${today}T00:00:00`,read:derivedReads.has(id)})}const due=Math.max(0,Number(reservation.precio_total||0)-(paidByReservation.get(String(reservation.id))||0));if(due>.01&&(state==="alojado"||String(reservation.fecha_entrada||"")===today||String(reservation.fecha_salida||"")===today)){const critical=state==="alojado"&&String(reservation.fecha_salida||"")===today,id=balanceReadKey(reservation.id,today,critical);items.push({id,kind:"payments",priority:state==="alojado"&&String(reservation.fecha_salida||"")===today?"critical":"normal",icon:"payment",title:"Saldo pendiente",detail:`${guest} · ${money(due,reservation.moneda||"ARS")}`,reservationId:reservation.id,target:"reservation",createdAt:reservation.created_at||`${today}T00:00:00`,read:derivedReads.has(id)||(critical&&derivedReads.has(`balance-${reservation.id}-${today}`))})}})
  ;(maintenance||[]).filter(ticket=>!["done","resolved","verified","closed","cancelled","canceled","completed"].includes(String(ticket.status||"").toLowerCase())&&["urgent","critical","high"].includes(String(ticket.priority||"").toLowerCase())).slice(0,30).forEach(ticket=>{const id=`maintenance-${ticket.id}`;items.push({id,kind:"operation",priority:["urgent","critical"].includes(String(ticket.priority||"").toLowerCase())?"critical":"high",icon:"maintenance",title:ticket.title||"Mantenimiento prioritario",detail:`${roomName(rooms,ticket.room_id)}${ticket.description?` · ${ticket.description}`:""}`,reservationId:ticket.reservation_id||null,target:"maintenance",createdAt:ticket.created_at,read:derivedReads.has(id)})})
  ;(operationalEvents||[]).filter(event=>event.event_type==="olivia_reminder").slice(0,20).forEach(event=>{const meta=event.metadata&&typeof event.metadata==="object"?event.metadata:{},area=String(meta.assigned_area||""),id=`system-${event.id}`;items.push({id,kind:"system",priority:"normal",icon:"system",title:meta.title||"Recordatorio operativo",detail:meta.detail||`${area?`${area} · `:""}Requiere atención`,target:area==="housekeeping"?"housekeeping":area==="maintenance"?"maintenance":"audit",createdAt:event.created_at,read:derivedReads.has(id)})})
  return sortItems(items)
}

export default function PmsNotificationCenter({onInbox,messageUnread=0,supportUnread=0,onSupport,open,onOpen,onClose,propertyId,onNavigate,onCountChange,timeZone,allowedViews=[]}){
  const[filter,setFilter]=useState("all"),[items,setItems]=useState([]),[userId,setUserId]=useState(""),[sound,setSound]=useState(()=>normalizeSound()),[soundReady,setSoundReady]=useState(false),[loadedProperty,setLoadedProperty]=useState(null),[soundSaving,setSoundSaving]=useState(false),[realtimeStatus,setRealtimeStatus]=useState("connecting"),[soundTest,setSoundTest]=useState(""),[settingsOpen,setSettingsOpen]=useState(false)
  const[withdrawalId,setWithdrawalId]=useState(null),[withdrawalError,setWithdrawalError]=useState(false);
  const withdrawalCache=useRef({propertyId:null,rows:[]}),refreshRef=useRef(null),refreshRevision=useRef(0),markingRef=useRef(false)
  useEffect(()=>{setLoadedProperty(null);setItems([]);setWithdrawalId(null);setWithdrawalError(false);onCountChange?.(0);refreshRevision.current++},[propertyId,onCountChange])
  useEffect(()=>{let active=true;setSoundReady(false);setSound(normalizeSound());setSoundPreference(propertyId,{enabled:false});if(userId&&propertyId)(async()=>{const pref=await supabase.from("hotel_user_preferences").select("value").eq("property_id",propertyId).eq("user_id",userId).eq("preference_key","ota_sound_enabled").maybeSingle();if(active){const value=normalizeSound(pref.error?{enabled:false}:pref.data?.value);setSound(value);setSoundPreference(propertyId,value);setSoundReady(true)}})().catch(()=>{});return()=>{active=false}},[propertyId,userId])
  const snapshot=useRef(null)
  const refresh=useCallback(async(changed)=>{const revision=++refreshRevision.current;if(!propertyId){setItems([]);onCountChange?.(0);return}const{data:auth,error:authError}=await supabase.auth.getUser(),uid=auth?.user?.id||"";if(authError||!uid||revision!==refreshRevision.current)return;setUserId(uid);
    const scope=JSON.stringify([propertyId,uid,allowedViews])
    const previous=snapshot.current?.scope===scope?snapshot.current.results:null
    const since=new Date(Date.now()-dayWindow).toISOString()
    const queries=[
      ()=>loadReadRows(()=>supabase.from("hotel_operational_notifications").select("id,reservation_id,event_type,title,detail,provider_name,metadata,created_at").eq("property_id",propertyId).order("id")),
      ()=>uid?loadReadRows(()=>supabase.from("hotel_notification_reads").select("notification_id").eq("user_id",uid).order("notification_id")):Promise.resolve({data:[],error:null}),
      ()=>loadReadRows(()=>supabase.from("reservas").select("id,habitacion_id,habitaciones_ids,habitaciones_detalle,room_checkout_dates,planning_pending_rooms,merged_into_id,nombre_huesped,numero_reserva,fecha_entrada,fecha_salida,estado,no_show,precio_total,moneda,created_at").eq("property_id",propertyId).or(`fecha_entrada.eq.${isoToday(timeZone)},fecha_salida.eq.${isoToday(timeZone)},estado.eq.alojado`).order("id")),
      ()=>supabase.from("pagos").select("id,reserva_id,monto,estado,moneda").eq("property_id",propertyId).limit(1200),
      ()=>loadReadRows(()=>supabase.from("habitaciones").select("id,nombre,tipo,estado,activa").eq("property_id",propertyId).eq("activa",true).order("id")),
      ()=>allowedViews.includes("maintenance")?supabase.from("hotel_maintenance_tickets").select("id,room_id,reservation_id,title,description,priority,status,created_at").eq("property_id",propertyId).in("priority",["urgent","high"]).order("created_at",{ascending:false}).limit(300):Promise.resolve({data:[],error:null}),
      ()=>allowedViews.includes("directbooking")?loadReadRows(()=>supabase.from("hotel_withdrawal_requests").select("id,property_id,reservation_id,request_code,consumer_name,consumer_email,reservation_code,detail,status,created_at").eq("property_id",propertyId).order("id")):Promise.resolve({data:[],error:null}),
      ()=>uid?loadReadRows(()=>supabase.from("hotel_derived_notification_reads").select("item_id").eq("property_id",propertyId).eq("user_id",uid).order("item_id")):Promise.resolve({data:[],error:null}),
      ()=>loadReadRows(()=>supabase.from("reservas").select("id,nombre_huesped,numero_reserva,canal_reserva,fecha_entrada,fecha_salida,estado,created_at,cancelled_at,no_show,merged_into_id").eq("property_id",propertyId).or(`created_at.gte.${since},cancelled_at.gte.${since}`).order("id")),
      ()=>allowedViews.includes("finance")?supabase.rpc("hl_night_audit_digest",{p_property_id:propertyId}):Promise.resolve({data:null,error:null})
    ]
    const dirty=changed && notificationIndexes(changed)
    const results=await Promise.all(queries.map((read,index)=>
      previous && dirty && !dirty.has(index) && !previous[index]?.error ? previous[index] : read()
    ))
    if(results.some((result,index)=>index!==5&&index!==6&&index!==9&&result.error)||revision!==refreshRevision.current)return;snapshot.current={scope,results};const legacy=getLegacyReadIds(propertyId,uid),derived=normalizeReadIds([...(results[7].data||[]).map(row=>String(row.item_id)),...legacy]),withdrawalRows=results[6].error?(withdrawalCache.current.propertyId===propertyId?withdrawalCache.current.rows:[]):results[6].data||[],next=sortItems([...buildItems({ota:results[0].data||[],reads:results[1].data||[],derivedReads:derived,newReservations:results[8].data||[],reservations:results[2].data||[],payments:results[3].data||[],rooms:results[4].data||[],maintenance:results[5].error?[]:results[5].data||[],operationalEvents:[],timeZone}),...buildWithdrawalAlerts(withdrawalRows,derived,propertyId),...auditNotifications(results[9].error||results[9].data?.property_id!==propertyId?null:results[9].data,derived)]).filter(item=>publicNotificationAllowed(item,allowedViews));withdrawalCache.current={propertyId,rows:withdrawalRows};setWithdrawalError(Boolean(results[6].error));setItems(next);setLoadedProperty(propertyId);onCountChange?.(next.filter(item=>!item.read).length);if(uid&&legacy.size){const rows=[...legacy].map(item_id=>({property_id:propertyId,user_id:uid,item_id,read_at:new Date().toISOString()})),saved=await supabase.from("hotel_derived_notification_reads").upsert(rows,{onConflict:"property_id,user_id,item_id",ignoreDuplicates:true});if(!saved.error)try{window.localStorage.removeItem(legacyReadKey(propertyId,uid))}catch{}}},[propertyId,onCountChange,timeZone,allowedViews])
  useEffect(()=>{
    let active=true,timer=null,busy=false,all=false
    const tables=new Set()
    async function flush(){
      timer=null
      if(!active||busy)return
      const changed=all?null:[...tables]
      tables.clear();all=false;busy=true
      try{await refresh(changed)}catch{snapshot.current=null}
      finally{busy=false;if(active&&(all||tables.size))schedule()}
    }
    function schedule(){if(timer===null&&!busy)timer=setTimeout(flush,80)}
    async function enqueue(table){
      if(typeof table==="string")tables.add(table)
      else all=true
      schedule()
    }
    snapshot.current=null
    refreshRef.current=enqueue
    enqueue()
    const visible=()=>{if(document.visibilityState==="visible")enqueue()}
    const interval=setInterval(enqueue,30000)
    window.addEventListener("hl:pms-data-updated",enqueue)
    window.addEventListener("focus",enqueue)
    document.addEventListener("visibilitychange",visible)
    return()=>{
      active=false;refreshRevision.current++;refreshRef.current=null
      clearTimeout(timer);clearInterval(interval)
      window.removeEventListener("hl:pms-data-updated",enqueue)
      window.removeEventListener("focus",enqueue)
      document.removeEventListener("visibilitychange",visible)
    }
  },[refresh])
  useEffect(()=>{if(open)refreshRef.current?.()},[open])
  useEffect(()=>{if(!propertyId){setRealtimeStatus("idle");return}setRealtimeStatus("connecting");const channel=supabase.channel(`pms-next-notifications-${propertyId}`),sources=["hotel_operational_notifications","reservas","pagos","habitaciones","hotel_maintenance_tickets","hotel_operational_events","hotel_withdrawal_requests"];sources.forEach(table=>channel.on("postgres_changes",{event:"*",schema:"public",table,filter:`property_id=eq.${propertyId}`},()=>refreshRef.current?.(table)));channel.subscribe(status=>{if(status==="SUBSCRIBED"){setRealtimeStatus("connected");refreshRef.current?.().catch?.(()=>{})}else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT")setRealtimeStatus("error");else if(status==="CLOSED")setRealtimeStatus("closed")});return()=>{supabase.removeChannel(channel)}},[propertyId])
  async function ensureUser(){if(userId)return userId;const{data:auth}=await supabase.auth.getUser(),uid=auth?.user?.id||"";if(uid)setUserId(uid);return uid}
  function applyReadState(ids){refreshRevision.current++;setItems(current=>{const next=current.map(item=>ids.has(item.id)?{...item,read:true}:item);onCountChange?.(next.filter(item=>!item.read).length);return next})}
  async function markItemRead(item){if(item.read)return;const uid=await ensureUser();if(!uid)return;if(item.notificationId){const{error}=await supabase.from("hotel_notification_reads").upsert({notification_id:item.notificationId,user_id:uid},{onConflict:"notification_id,user_id",ignoreDuplicates:true});if(error)throw error}else{const{error}=await supabase.from("hotel_derived_notification_reads").upsert({property_id:propertyId,user_id:uid,item_id:item.id,read_at:new Date().toISOString()},{onConflict:"property_id,user_id,item_id",ignoreDuplicates:true});if(error)throw error}applyReadState(new Set([item.id]))}
  async function act(item){try{await markItemRead(item)}catch{notifyReadError()};if(item.kind==="withdrawal"){setSettingsOpen(false);setWithdrawalId(item.id);onOpen?.();return}onClose?.();if(item.target&&item.target!=="reservation")onNavigate?.(item.target,{restoreScroll:false,financeTab:item.financeTab});else if(item.reservationId)onNavigate?.("reservations",{reservationId:Number(item.reservationId),restoreScroll:false})}
  async function updateSound(patch){if(soundSaving)return;const next=normalizeSound({...sound,...patch});setSoundSaving(true);try{const uid=await ensureUser();if(!uid||!propertyId)throw Error("Sesión no disponible");const{error}=await supabase.from("hotel_user_preferences").upsert({property_id:propertyId,user_id:uid,preference_key:"ota_sound_enabled",value:next,updated_at:new Date().toISOString()},{onConflict:"property_id,user_id,preference_key"});if(error)throw error;setSound(next);setSoundPreference(propertyId,next)}catch{window.dispatchEvent(new CustomEvent("hl:pms-toast",{detail:{tone:"warning",title:"No se guardó el sonido",message:"Volvé a intentar."}}))}finally{setSoundSaving(false)}}
  async function testSound(){setSoundTest("testing");const played=await playNotificationSound(propertyId,{preview:true,tone:sound.tone,kind:"urgent"});setSoundTest(played?"ok":"blocked");window.setTimeout(()=>setSoundTest(""),2600)}
  async function markAllRead(){if(markingRef.current)return;markingRef.current=true;try{const uid=await ensureUser();if(!uid||!propertyId)throw Error("Sesión no disponible");const unread=items.filter(item=>!item.read),otaRows=unread.filter(item=>item.notificationId).map(item=>({notification_id:item.notificationId,user_id:uid})),derivedRows=unread.filter(item=>!item.notificationId).map(item=>({property_id:propertyId,user_id:uid,item_id:item.id,read_at:new Date().toISOString()}));if(otaRows.length){const{error}=await supabase.from("hotel_notification_reads").upsert(otaRows,{onConflict:"notification_id,user_id",ignoreDuplicates:true});if(error)throw error;applyReadState(new Set(unread.filter(item=>item.notificationId).map(item=>item.id)))}if(derivedRows.length){const{error}=await supabase.from("hotel_derived_notification_reads").upsert(derivedRows,{onConflict:"property_id,user_id,item_id",ignoreDuplicates:true});if(error)throw error;applyReadState(new Set(unread.filter(item=>!item.notificationId).map(item=>item.id)))}}catch{notifyReadError()}finally{markingRef.current=false;refreshRef.current?.().catch?.(()=>{})}}
  useNotificationDelivery({propertyId,userId,items,loaded:loadedProperty===propertyId,sound,ready:soundReady,onAction:act})
  const communications=[
    ...(messageUnread>0&&allowedViews.includes("messages")?[{label:"Mensajes de huéspedes",count:messageUnread,go:onInbox}]:[]),
    ...(supportUnread>0&&allowedViews.includes("support")?[{label:"Respuestas de soporte",count:supportUnread,go:onSupport}]:[])
  ]
  const visible=useMemo(()=>filter==="all"?items:items.filter(item=>matches(item,filter)),[items,filter]),unread=items.filter(item=>!item.read),urgent=unread.filter(item=>item.priority==="critical").length
  useEffect(()=>{if(!open){setSettingsOpen(false);setWithdrawalId(null);setFilter("all")}},[open]);
  useEffect(()=>{if(!open||!settingsOpen)return;const onKey=event=>{if(event.key==="Escape"){event.preventDefault();setSettingsOpen(false)}};document.addEventListener("keydown",onKey);return()=>document.removeEventListener("keydown",onKey)},[open,settingsOpen]);
  const withdrawalItem=items.find(item=>item.id===withdrawalId&&item.kind==="withdrawal");
  if(!open)return null
  const realtimeLabel=realtimeStatus==="connected"?"En vivo":realtimeStatus==="connecting"?"Conectando…":"Actualización periódica"
  return <div className={s.shade} onMouseDown={event=>event.target===event.currentTarget&&onClose?.()}><aside className={s.panel} role="dialog" aria-modal="true" aria-label="Centro de notificaciones"><header className={s.header}><div><small>CENTRO OPERATIVO</small><h2>Notificaciones</h2><p aria-live="polite">{unread.length||communications.length?`${unread.length+communications.reduce((n,c)=>n+c.count,0)} sin leer${urgent?` · ${urgent} urgente${urgent===1?"":"s"}`:""}`:"Todo al día"}</p></div><div className={s.headerActions}><button type="button" className={settingsOpen?s.selectedGear:""} onClick={()=>{setWithdrawalId(null);setSettingsOpen(value=>!value)}} aria-label="Configuración de notificaciones" aria-expanded={settingsOpen} title="Configuración de notificaciones"><Icon name="gear" size={19}/></button><button type="button" onClick={onClose} aria-label="Cerrar"><Icon name="close" size={18}/></button></div></header>{settingsOpen?<NotificationSettings pid={propertyId} uid={userId} {...{sound,soundReady,soundSaving,soundTest,realtimeStatus,realtimeLabel,updateSound,testSound,Icon}} onBack={()=>setSettingsOpen(false)}/>:withdrawalItem?<WithdrawalNoticeDetail item={withdrawalItem} onBack={()=>setWithdrawalId(null)} onReservation={allowedViews.includes("reservations")?id=>{onClose?.();onNavigate?.("reservations",{reservationId:Number(id),restoreScroll:false})}:null}/>:<><nav className={s.filters} aria-label="Filtrar avisos">{[...FILTERS,...(communications.length||filter==="communications"?[["communications","Mensajes"]]:[])].filter(([id])=>["all",filter,"communications"].includes(id)||items.some(item=>matches(item,id))).map(([id,label])=>{const count=id==="all"||id==="communications"?(id==="all"?unread.length:0)+communications.reduce((n,c)=>n+c.count,0):unread.filter(item=>matches(item,id)).length;return <button type="button" key={id} aria-pressed={filter===id} className={filter===id?s.active:""} onClick={()=>setFilter(id)}><span>{label}</span>{count>0&&<b>{count}</b>}</button>})}</nav><div className={s.list}>{(filter==="all"||filter==="communications")&&communications.map(c=><button key={c.label} type="button" className={`${s.item} ${s.unread}`} onClick={c.go}><span className={s.icon}>{c.count}</span><span className={s.copy}><b>{c.label}</b><small>Ver en la bandeja de origen</small></span><Icon name="chevron"/></button>)}{withdrawalError&&<p role="alert">No se pudieron consultar las solicitudes de arrepentimiento. Se reintentará automáticamente.</p>}{visible.length?visible.map(item=><button type="button" key={item.id} className={`${s.item} ${s[item.priority]||""} ${item.read?s.read:s.unread}`} onClick={()=>act(item)} aria-label={`${item.read?"Leída":"Sin leer"}: ${item.title}. ${item.detail}`}><span className={s.icon}><Icon name={item.icon} size={20}/></span><span className={s.copy}><span><b>{item.title}</b>{!item.read&&<i className={s.unreadDot}>NUEVA</i>}<em>{PRIORITY_LABEL[item.priority]||"Pendiente"}</em></span><small>{item.detail}</small></span><span className={s.arrow}><Icon name="chevron" size={18}/></span></button>):communications.length&&(filter==="all"||filter==="communications")?null:<div className={s.empty}><span><Icon name="check" size={20}/></span><b>Sin notificaciones</b></div>}</div><footer className={s.footer}><button type="button" className={s.markAll} onClick={markAllRead} disabled={!unread.length}><Icon name="check" size={16}/>Marcar avisos leídos</button></footer></>}</aside></div>
}
