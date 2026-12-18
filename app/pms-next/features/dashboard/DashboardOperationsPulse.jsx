"use client"

import {useCallback,useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import usePmsAutoRefresh from "../../core/usePmsAutoRefresh"
import PmsIcon from "../../components/shell/PmsIcons"
import {priorityPopoverPosition,receptionPriorities} from "./receptionView.mjs"
import u from "./dashboardDay.module.css"
import useUpcomingSpecialReviews from "../rates/useUpcomingSpecialReviews"

function money(value,currency="ARS"){
  try{
    return new Intl.NumberFormat("es-AR",{style:"currency",currency:currency||"ARS",minimumFractionDigits:0,maximumFractionDigits:2}).format(value)
  }catch{
    return (currency||"ARS")+" "+Number(value).toLocaleString("es-AR")
  }
}

function PriorityDetail({group,row,onSelect}){
  const channel=group.key==="over"||group.key==="mapping"
  const name=channel?row.ota_name||row.channel_code||"OTA":row.label||row.nombre_huesped||row.numero_reserva||"Huésped"
  const info=channel?row.ota_reservation_code:row.label?null:[
    row.roomNames?.length?"Hab. "+row.roomNames.join(", "):"Sin habitación",
    row.numero_reserva
  ].filter(Boolean).join(" · ")
  const balance=group.key==="balance"
  return <button type="button" className={u.detail} onClick={()=>onSelect(group,row)}>
    <span><b>{name}</b>{info&&<small>{info}</small>}</span>
    {balance&&<strong>{money(row.balance,row.moneda)}</strong>}
    <span aria-hidden="true" className={u.arrow}>›</span>
  </button>
}

function followPriorityButton(button,popup){
  const visual=window.visualViewport
  let frame=0
  const position=()=>{
    frame=0
    if(!popup.matches(":popover-open"))return
    const viewport=visual||{width:document.documentElement.clientWidth,height:document.documentElement.clientHeight}
    const rect=button.getBoundingClientRect()
    const x=viewport.offsetLeft||0,y=viewport.offsetTop||0
    if(!rect.width||rect.bottom<=y||rect.top>=y+viewport.height||rect.right<=x||rect.left>=x+viewport.width){
      popup.hidePopover()
      return
    }
    const box=priorityPopoverPosition(rect,popup.getBoundingClientRect().height,viewport)
    Object.assign(popup.style,{
      left:box.left+"px",top:box.top+"px",width:box.width+"px",
      maxHeight:box.maxHeight+"px",visibility:"visible"
    })
  }
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(position)}
  const resize=new ResizeObserver(schedule)
  const stop=()=>{
    cancelAnimationFrame(frame)
    frame=0
    resize.disconnect()
    window.removeEventListener("scroll",schedule,true)
    window.removeEventListener("resize",schedule)
    visual?.removeEventListener("scroll",schedule)
    visual?.removeEventListener("resize",schedule)
    popup.style.visibility="hidden"
  }
  const toggle=()=>{
    if(!popup.matches(":popover-open")){stop();return}
    position()
    if(!popup.matches(":popover-open"))return
    popup.querySelector("button")?.focus({preventScroll:true})
    resize.observe(button)
    resize.observe(popup)
    const section=button.closest("section")
    if(section)resize.observe(section)
    window.addEventListener("scroll",schedule,true)
    window.addEventListener("resize",schedule)
    visual?.addEventListener("scroll",schedule)
    visual?.addEventListener("resize",schedule)
  }
  popup.addEventListener("toggle",toggle)
  return ()=>{popup.removeEventListener("toggle",toggle);stop()}
}

function PriorityButton({groups,more=false,onSelect}){
  const id=useId(),panel=useRef(null),trigger=useRef(null)
  useLayoutEffect(()=>followPriorityButton(trigger.current,panel.current),[])
  const first=groups[0],count=groups.reduce((sum,group)=>sum+group.count,0)
  const title=more?(count===1?"Otro aviso":"Otros avisos"):first.title
  const select=(group,row)=>{
    panel.current?.hidePopover()
    onSelect(group,row)
  }
  return <div className={u.notice} data-tone={first.tone}>
    <button type="button" ref={trigger} className={u.trigger} popoverTarget={id} aria-haspopup="dialog">
      <b>{count}</b><span>{title}</span><span aria-hidden="true" className={u.arrow}>›</span>
    </button>
    <div id={id} ref={panel} popover="auto" role="dialog" aria-label={title+" de hoy"} className={u.pop}>
      <div className={u.popHead}>
        <PmsIcon name={more?"bell":first.icon} size={18}/>
        <strong>{title} · {count}</strong>
        <button type="button" popoverTarget={id} popoverTargetAction="hide" aria-label="Cerrar avisos">×</button>
      </div>
      <div className={u.list}>
        {groups.map(group=><div key={group.key} data-tone={group.tone}>
          {more&&<div className={u.groupTitle}>{group.title} · {group.count}</div>}
          {group.rows.map(row=><PriorityDetail key={row.id} group={group} row={row} onSelect={select}/>)}
        </div>)}
      </div>
    </div>
  </div>
}

export default function DashboardOperationsPulse({propertyId,data,onNavigate,onOpenReservation,allowedViews=[],active=true,canManageRates=false}){
  const can=id=>allowedViews.includes(id),channelEnabled=can("channelmanager")
  const tariffReviews=useUpcomingSpecialReviews(propertyId,active&&can("rates")&&canManageRates),nextTariff=tariffReviews?.[0]
  const [channelStates,setChannelStates]=useState([]),[channelError,setChannelError]=useState(false)
  const [loading,setLoading]=useState(channelEnabled),revision=useRef(0)
  const load=useCallback(async()=>{
    if(!propertyId||!channelEnabled)return
    const request=++revision.current
    setLoading(true)
    try{
      const result=await supabase.from("hotel_channel_booking_state")
        .select("id,ota_reservation_code,channel_code,ota_name,assignment_status,overbooked,conflict_state,last_revision_status,updated_at")
        .eq("property_id",propertyId).in("assignment_status",["overbooked","partial","unassigned"])
        .order("updated_at",{ascending:false}).limit(40)
      if(request!==revision.current)return
      if(result.error)throw result.error
      setChannelStates(result.data||[])
      setChannelError(false)
    }catch{
      if(request===revision.current)setChannelError(true)
    }finally{
      if(request===revision.current)setLoading(false)
    }
  },[propertyId,channelEnabled])
  useEffect(()=>{
    if(channelEnabled)load()
    else{setChannelStates([]);setChannelError(false);setLoading(false)}
    return ()=>{revision.current++}
  },[load,channelEnabled])
  usePmsAutoRefresh(propertyId,load,["hotel_channel_booking_state"])

  const groups=useMemo(()=>receptionPriorities(data,channelStates,allowedViews),[data,channelStates,allowedViews])
  const select=(group,row)=>{
    if(!can(group.target))return
    if(group.target==="reservations"){
      if(onOpenReservation)return onOpenReservation(row,group.key==="balance"?"folio":"rooms")
      return onNavigate?.("reservations",{reservationId:row.id})
    }
    onNavigate?.(group.target)
  }
  const m=data.metrics||{},busy=loading||data.refreshing||!data.hasData
  const stale=Boolean(data.error||channelError)
  const live=stale?"Sin actualizar":busy?"Actualizando":"En vivo"
  const summary=()=>window.dispatchEvent(new CustomEvent("hl:starter-ai",{detail:{propertyId,mode:"summary"}}))
  const collected=!data.hasData?"—":m.collectedByCurrency?.length?m.collectedByCurrency.map(({currency,amount})=>currency+" "+Number(amount).toLocaleString("es-AR",{maximumFractionDigits:2})).join(" · "):"Sin cobros"
  const clean=data.hasData?m.ready+(m.ready===1?" lista · ":" listas · ")+m.dirty+(m.dirty===1?" sucia":" sucias"):"—"
  return <section className={u.today} aria-label="Prioridades de hoy">
    <div className={u.operationHead}>
      <strong title={live}><i data-tone={stale?"red":busy?"yellow":"green"} aria-label={live} role="img"/>Hoy</strong>
      {can("reservations")?<button type="button" title="Resumen con OlivIA" aria-label="Resumen con OlivIA" onClick={summary}><span aria-hidden="true">✦</span> OlivIA</button>:
        can("tasks")?<button type="button" onClick={()=>onNavigate?.("tasks")}>Ver tareas</button>:null}
    </div>
    {stale&&<div role="status" className={u.warning}>{data.error?"Datos sin actualizar":"Canales sin actualizar"}</div>}
    {data.hasData&&groups.length>0?<div className={u.signals}>
      {groups.slice(0,2).map(group=><PriorityButton key={group.key} groups={[group]} onSelect={select}/>)}
      {groups.length>2&&<PriorityButton key="more" groups={groups.slice(2)} more onSelect={select}/>}
    </div>:!stale&&<div className={u.clear} role="status">{busy?"Actualizando…":"✓ Todo al día"}</div>}
    {can("housekeeping")&&<button type="button" className={u.metric} title={"Limpieza · "+clean} aria-label={"Limpieza · "+clean} onClick={()=>onNavigate?.("housekeeping")}>
      <PmsIcon name="clean" size={15}/><span>{clean}</span><span aria-hidden="true" className={u.arrow}>›</span>
    </button>}
    {can("finance")&&<button type="button" className={u.metric} title={"Cobros de hoy · "+collected} aria-label={"Cobros de hoy · "+collected} onClick={()=>onNavigate?.("finance")}>
      <PmsIcon name="cash" size={15}/><span>{collected}</span><span aria-hidden="true" className={u.arrow}>›</span>
    </button>}
    {nextTariff&&data.hasData&&<button type="button" className={u.specialRateNotice} onClick={()=>onNavigate?.("rates",{ratesSpecial:true,restoreScroll:false})} title={nextTariff.name+" · "+(nextTariff.review.missing?"Hay tarifas faltantes":"Revisión pendiente")} aria-label={"Revisar tarifas de "+nextTariff.name}>
      <span aria-hidden="true" className={u.specialRateIcon}>✦</span><span><b>{nextTariff.name}</b><small>{nextTariff.review.missing?"Faltan tarifas":"Revisar tarifas"}{nextTariff.daysUntil?" · "+nextTariff.daysUntil+" d":""}{tariffReviews.length>1?" · +"+(tariffReviews.length-1):""}</small></span><span aria-hidden="true" className={u.arrow}>›</span>
    </button>}
  </section>
}
