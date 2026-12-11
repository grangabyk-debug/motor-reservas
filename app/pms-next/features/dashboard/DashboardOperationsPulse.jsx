"use client"

import{useCallback,useEffect,useMemo,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import usePmsAutoRefresh from"../../core/usePmsAutoRefresh"
import PmsIcon from"../../components/shell/PmsIcons"
import HealthCenterPanel from"../operations/HealthCenterPanel"
import u from"./dashboardUnified.module.css"

const CLOSED_REVISION=new Set(["cancelled","canceled","cancelada","anulada"])
const ACTIONABLE_CHANNEL=new Set(["overbooked","partial","unassigned"])
const norm=value=>String(value||"").trim().toLowerCase()
const money=(value,currency="ARS")=>{try{return new Intl.NumberFormat("es-AR",{style:"currency",currency:currency||"ARS",maximumFractionDigits:0}).format(Number(value)||0)}catch{return`${currency||"ARS"} ${Math.round(Number(value)||0)}`}}
const guestName=item=>item?.nombre_huesped||item?.numero_reserva||"Huésped"
const roomLabel=item=>item?.roomNames?.length?item.roomNames.join(", "):"Sin habitación"
const toneRank=tone=>tone==="red"?0:tone==="yellow"?1:tone==="blue"?2:3
function Status({tone,label}){return <span className={u.operationStatus} data-tone={tone}><i/><b>{label}</b></span>}

export default function DashboardOperationsPulse({propertyId,data,onNavigate,allowedViews=[]}){
  const[hub,setHub]=useState(null),[channelStates,setChannelStates]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState("")
  const[freshIds,setFreshIds]=useState(()=>new Set()),[updatedNow,setUpdatedNow]=useState(false),[contextInsight,setContextInsight]=useState(null)
  const previousSignalsRef=useRef(null),insightSignatureRef=useRef(""),startupQuietUntilRef=useRef(0)
  const allowed=useMemo(()=>new Set(allowedViews),[allowedViews]),can=id=>!allowed.size||allowed.has(id)

  const channelEnabled=allowed.has("channelmanager")
  const load=useCallback(async()=>{
    if(!propertyId||!channelEnabled){setHub(null);setChannelStates([]);setError("");setLoading(false);return}
    setLoading(true);setError("")
    try{
      const[hubRes,stateRes]=await Promise.all([
        supabase.from("hotel_channel_hubs").select("id,status,last_sync_at,last_error,updated_at").eq("property_id",propertyId).eq("provider","channex").maybeSingle(),
        supabase.from("hotel_channel_booking_state").select("id,reservation_id,ota_reservation_code,channel_code,ota_name,assignment_status,overbooked,conflict_state,last_revision_status,updated_at").eq("property_id",propertyId).in("assignment_status",["overbooked","partial","unassigned"]).order("updated_at",{ascending:false}).limit(40),
      ])
      if(hubRes.error)throw hubRes.error
      if(stateRes.error)throw stateRes.error
      setHub(hubRes.data||null);setChannelStates(stateRes.data||[])
    }catch(err){setError(err?.message||"No pudimos comprobar las integraciones.")}
    finally{setLoading(false)}
  },[propertyId,channelEnabled])

  useEffect(()=>{startupQuietUntilRef.current=Date.now()+8000;insightSignatureRef.current="";setContextInsight(null)},[propertyId])
  useEffect(()=>{load()},[load])
  usePmsAutoRefresh(channelEnabled?propertyId:null,load,["hotel_channel_hubs","hotel_channel_booking_state"])

  const current=data?.operationsByOffset?.[0]||{arrivals:[],departures:[]},m=data?.metrics||{}
  const realOverbookings=useMemo(()=>channelStates.filter(row=>ACTIONABLE_CHANNEL.has(norm(row.assignment_status))&&norm(row.conflict_state)!=="mapping_required"&&!CLOSED_REVISION.has(norm(row.last_revision_status))&&(row.overbooked===true||norm(row.assignment_status)==="overbooked")),[channelStates])
  const mappingIssues=useMemo(()=>channelStates.filter(row=>norm(row.conflict_state)==="mapping_required"&&!CLOSED_REVISION.has(norm(row.last_revision_status))),[channelStates])

  const signals=useMemo(()=>{
    const list=[]
    if(channelEnabled)realOverbookings.forEach(row=>list.push({id:`over-${row.id}`,tone:"red",icon:"calendar",title:"Overbooking OTA",detail:`${row.ota_name||row.channel_code||"OTA"}${row.ota_reservation_code?` · ${row.ota_reservation_code}`:""}`,target:"planning"}))
    current.departures.filter(item=>Number(item.balance)>0).forEach(item=>list.push({id:`balance-${item.id}`,tone:"red",icon:"cash",title:"Salida con saldo",detail:`${guestName(item)} · ${money(item.balance,item.moneda)}`,target:"reservations",reservationId:item.id}))
    current.arrivals.filter(item=>item.roomMaintenance).forEach(item=>list.push({id:`maint-${item.id}`,tone:"red",icon:"wrench",title:"Llegada con mantenimiento",detail:`${guestName(item)} · ${roomLabel(item)}`,target:"reservations",reservationId:item.id}))
    current.arrivals.filter(item=>item.roomDirty&&!item.roomMaintenance).forEach(item=>list.push({id:`dirty-${item.id}`,tone:"yellow",icon:"clean",title:"Habitación pendiente",detail:`${guestName(item)} · ${roomLabel(item)}`,target:"housekeeping"}))
    current.arrivals.filter(item=>!item.roomNames?.length).forEach(item=>list.push({id:`room-${item.id}`,tone:"yellow",icon:"booking",title:"Llegada sin habitación",detail:guestName(item),target:"planning"}))
    if(channelEnabled&&mappingIssues.length)list.push({id:"mapping",tone:"yellow",icon:"link",title:"Mapeo de canal",detail:`${mappingIssues.length} pendiente${mappingIssues.length===1?"":"s"} de revisar`,target:"channelmanager"})
    if(data?.maintenanceError&&allowed.has("maintenance"))list.push({id:"maintenance-read",tone:"yellow",icon:"wrench",title:"Mantenimiento sin lectura",detail:"No se pudo consultar el módulo. La recepción sigue operativa.",target:"maintenance"})
    if(Number(m.urgent)>0)list.push({id:"urgent",tone:"red",icon:"wrench",title:"Mantenimiento urgente",detail:`${m.urgent} orden${m.urgent===1?"":"es"} prioritaria${m.urgent===1?"":"s"}`,target:"maintenance"})
    return list.sort((a,b)=>toneRank(a.tone)-toneRank(b.tone)).slice(0,3)
  },[realOverbookings,mappingIssues,current,m.urgent,channelEnabled,data?.maintenanceError,allowed])

  const signalSignature=signals.map(item=>`${item.id}:${item.tone}`).join("|")
  const critical=signals.filter(item=>item.tone==="red").length,warning=signals.filter(item=>item.tone==="yellow").length
  const tone=critical?"red":warning?"yellow":"green"
  const headline=critical?`${critical} prioridad${critical===1?"":"es"} crítica${critical===1?"":"s"}`:warning?`${warning} pendiente${warning===1?"":"s"}`:"Todo bajo control"
  const hubState=error?{tone:"red",label:"Sin lectura"}:!hub?{tone:"gray",label:"Sin preparar"}:hub.last_error||norm(hub.status)==="error"?{tone:"red",label:"Revisar sync"}:norm(hub.status)==="active"?{tone:"green",label:"Sync activo"}:norm(hub.status)==="paused"?{tone:"yellow",label:"Sync pausado"}:{tone:"yellow",label:"Preparado"}
  const pmsState=data?.error?{tone:"red",label:"Revisar"}:data?.loading?{tone:"yellow",label:"Actualizando"}:{tone:"green",label:updatedNow?"Actualizado ahora":"Sincronizado"}
  const navigate=item=>{if(!item?.target||!can(item.target))return;if(item.reservationId&&item.target==="reservations")onNavigate?.("reservations",{reservationId:item.reservationId});else onNavigate?.(item.target)}
  const openHealthCenter=()=>{if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent("hl:open-health-center"))}

  useEffect(()=>{
    if(loading)return
    const previous=previousSignalsRef.current
    const timers=[]
    if(previous){
      const previousIds=new Set(previous.map(item=>item.id))
      const added=signals.filter(item=>!previousIds.has(item.id)).map(item=>item.id)
      if(added.length){setFreshIds(new Set(added));timers.push(window.setTimeout(()=>setFreshIds(new Set()),1900))}
    }
    previousSignalsRef.current=signals.map(item=>({...item}))
    setUpdatedNow(true);timers.push(window.setTimeout(()=>setUpdatedNow(false),1900))
    return()=>timers.forEach(timer=>window.clearTimeout(timer))
  },[loading,signalSignature])

  useEffect(()=>{
    if(!signals.length||typeof window==="undefined")return
    if(insightSignatureRef.current===signalSignature)return
    const firstInsight=!insightSignatureRef.current
    insightSignatureRef.current=signalSignature
    if(firstInsight||Date.now()<startupQuietUntilRef.current)return
    const first=signals[0]
    const timer=window.setTimeout(()=>{
      const message=critical?`Veo ${critical} prioridad${critical===1?"":"es"} crítica${critical===1?"":"s"}. Yo empezaría por ${first.title.toLowerCase()}.`:`Hay ${warning} pendiente${warning===1?"":"s"}. Conviene revisar primero ${first.title.toLowerCase()}.`
      setContextInsight({signature:signalSignature,message,item:first})
    },800)
    return()=>window.clearTimeout(timer)
  },[signalSignature,critical,warning,signals])
  useEffect(()=>{if(!contextInsight)return;const timer=window.setTimeout(()=>setContextInsight(null),5200);return()=>window.clearTimeout(timer)},[contextInsight?.signature])

  const firstAction=signals.find(item=>can(item.target))
  return <>
    <article className={u.operationCard} data-tone={tone} data-live-state={loading?"loading":"ready"}>
      <header className={u.operationHead}>
        <div><Status tone={tone} label="OPERACIÓN AHORA"/><strong>{headline}</strong></div>
        {firstAction?<button type="button" onClick={()=>navigate(firstAction)}>Resolver primero</button>:<button type="button" onClick={openHealthCenter}>Ver estado</button>}
      </header>
      <div className={u.operationSignals}>
        {data?.loading?<div className={u.operationLoading}><i/><span>Revisando señales…</span></div>:signals.length?signals.map(item=><button type="button" key={item.id} data-tone={item.tone} data-fresh={freshIds.has(item.id)?"true":undefined} style={{position:"relative",boxShadow:"none"}} onClick={()=>navigate(item)} disabled={!can(item.target)}>{item.tone==="red"?<i aria-hidden="true" style={{position:"absolute",left:-12,top:6,bottom:6,width:3,borderRadius:"0 3px 3px 0",background:"#ef5b64",boxShadow:"0 0 12px rgba(239,91,100,.18)",pointerEvents:"none"}}/>:null}<span><PmsIcon name={item.icon} size={15}/></span><div><b>{item.title}</b><small>{item.detail}</small></div><em><PmsIcon name="chevronRight" size={13}/></em></button>):<div className={u.operationClear}><span><PmsIcon name="check" size={14}/></span><div><b>Sin excepciones críticas</b><small>No vemos nada urgente en la operación actual.</small></div></div>}
      </div>
      <footer className={u.operationFoot}>
        {channelEnabled?<span><i data-tone={hubState.tone}/><b>Channel Manager</b><small>{hubState.label}</small></span>:null}
        <span><i data-tone={pmsState.tone}/><b>Datos PMS</b><small>{pmsState.label}</small></span>
        <button type="button" onClick={openHealthCenter} style={{gridColumn:"1 / -1",minHeight:34,padding:"0 11px",display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,border:0,borderTop:"1px solid color-mix(in srgb,var(--line) 72%,transparent)",background:"color-mix(in srgb,var(--panelSolid) 35%,transparent)",color:"var(--muted)",font:"800 10.5px inherit",cursor:"pointer"}}><span>Estado del sistema</span><PmsIcon name="chevronRight" size={13}/></button>
      </footer>
    </article>
    {contextInsight?<aside data-olivia-context-insight="true" role="status"><span data-olivia-context-avatar aria-hidden="true"/><div><b>OlivIA detectó algo</b><small>{contextInsight.message}</small>{can(contextInsight.item.target)?<button type="button" onClick={()=>{navigate(contextInsight.item);setContextInsight(null)}}>Ver ahora</button>:null}</div><button type="button" aria-label="Cerrar sugerencia de OlivIA" onClick={()=>setContextInsight(null)}><PmsIcon name="close" size={13}/></button></aside>:null}
    <HealthCenterPanel propertyId={propertyId} onNavigate={onNavigate} allowedViews={allowedViews}/>
  </>
}
