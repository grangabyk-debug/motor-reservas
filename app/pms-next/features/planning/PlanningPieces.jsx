"use client"

import{useRef,useState}from"react"
import{planningBarSignals}from"./planningCalendarPresentation.mjs"
import{resizeCheckout,planningCanMove}from"./planningMovementModel.mjs"
import{PLANNING_SHORTCUTS}from"./planningShortcutModel.mjs"
import s from"./planning.module.css"
import settingsStyles from"./planningSettings.module.css"
import c from"./planningCanvas.module.css"
import modern from"./planningCalendarPresentation.module.css"
import GridIcon from"./PlanningGridIcons"
import l from"./planningLifecycle.module.css"
import p from"./planningPayment.module.css"
import ReservationChannelLogo,{channelMeta}from"./ReservationChannelLogo"
import{planningStage,planningStageLabel}from"./planningLifecycle"
import{paymentState}from"./planningPayment"

const DAY=86400000
const pad=value=>String(value).padStart(2,"0")
const fromKey=value=>{const[y,m,d]=String(value).split("-").map(Number);return new Date(y,m-1,d,12)}
const keyFromDate=date=>`${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`
const addDays=(value,amount)=>keyFromDate(new Date(fromKey(value).getTime()+amount*DAY))
const diffDays=(a,b)=>Math.round((fromKey(b)-fromKey(a))/DAY)
const money=(value,currency="ARS")=>new Intl.NumberFormat("es-AR",{style:"currency",currency:currency||"ARS",maximumFractionDigits:0}).format(Number(value)||0)
const isDayUse=item=>["day_use","dayuse","day-use"].includes(String(item.tipo_estadia||"").toLowerCase())
const roomCount=item=>new Set([...(item?._reservation_room_ids||[]),item.habitacion_id,...(item.habitaciones_ids||[])].filter(Boolean).map(Number)).size
const movementDetail=item=>{if(item?._room_detail&&Number(item._room_detail?.habitacion_id)===Number(item?.habitacion_id))return item._room_detail;return(Array.isArray(item?.habitaciones_detalle)?item.habitaciones_detalle:[]).find(detail=>Number(detail?.habitacion_id)===Number(item?.habitacion_id))||{}}

export function ReservationBlock({item,days,selected,onSelect,onDragStart,onResizeStart,settings,onPreview}){
  const[resizeEnd,setResizeEnd]=useState(null),[resizing,setResizing]=useState(false),resizeValue=useRef(null)
  const first=days[0],dayUse=isDayUse(item),noShow=Boolean(item.no_show),effectiveEnd=resizeEnd||item.fecha_salida,entryOffset=diffDays(first,item.fecha_entrada),rooms=roomCount(item),group=rooms>1,channel=channelMeta(item.canal_reserva)
  const lock=movementDetail(item),roomScoped=Boolean(item._room_segment),detailPax=Math.max(0,Number(lock?.huespedes)||0),pax=Math.max(1,roomScoped&&detailPax>0?detailPax:Number(item.cantidad_huespedes)||1),movementLocked=Boolean(lock?.movement_locked),lockReason=String(lock?.movement_lock_reason||"").trim()
  const signals=planningBarSignals(item,lock)
  const early=roomScoped?Boolean(lock?.early_checkin_requested||lock?.early_checkin_time||Number(lock?.early_checkin_net)>0):Boolean(item.early_checkin)||Number(item.early_checkin_importe)>0
  const late=roomScoped?Boolean(lock?.late_checkout_requested||lock?.late_checkout_time||item?.room_checkout_dates?.[`late:${item.habitacion_id}`]):(Boolean(item.late_checkout)||Number(item.late_checkout_importe)>0)&&item._room_checkout_segment!=="checked_out"
  const rawStart=noShow?entryOffset+.5:dayUse?entryOffset+.08:entryOffset+(early?0:.5)
  const rawEnd=noShow?rawStart+.28:dayUse?entryOffset+.92:diffDays(first,effectiveEnd)+(late?1:.5)
  const start=Math.max(0,rawStart),end=Math.min(days.length,rawEnd)
  if(end<=0||start>=days.length||end<=start)return null
  const span=Math.max(noShow?0.28:0.5,end-start),nights=Math.max(1,diffDays(item.fecha_entrada,effectiveEnd)),kind=planningStage(item),stageLabel=planningStageLabel(item),payment=paymentState(item)
  const showPreview=event=>{if(!resizing)onPreview?.(item,event.currentTarget)}
  const lockLabel=(signals.hasNote?" · Con notas":"")+(signals.split?" · Estadía dividida":"")+(movementLocked?` · Movimiento de habitación bloqueado${lockReason?`: ${lockReason}`:""}`:"")
  const stayLabel=(noShow?`${item.nombre_huesped}, No Show, estadía original ${item.fecha_entrada} a ${item.fecha_salida}`:dayUse?`${item.nombre_huesped}, ${pax} pasajeros, ${channel.label}, ${stageLabel}, ${payment.label}, day use`:group?`${item.nombre_huesped}, ${pax} pasajeros en esta habitación, ${channel.label}, ${stageLabel}, ${payment.label}, ${signals.units>1?signals.units+" habitaciones":"una habitación por tramo"}, ${nights} noches${early?", Early check-in":""}${late?", Late check-out":""}`:`${item.nombre_huesped}, ${pax} pasajeros, ${channel.label}, ${stageLabel}, ${payment.label}, ${nights} noches`)+lockLabel
  function startResize(event){
    if(group||!planningCanMove(item)||dayUse||item.fecha_salida>addDays(days.at(-1),1))return
    event.preventDefault();event.stopPropagation();onPreview?.(null)
    const handle=event.currentTarget,stay=handle.parentElement,row=stay?.parentElement,rowRect=row?.getBoundingClientRect?.()
    if(!rowRect)return
    const cssWidth=typeof window!=="undefined"?parseFloat(getComputedStyle(row).getPropertyValue("--day-width")):0,dayWidth=Number.isFinite(cssWidth)&&cssWidth>0?cssWidth:rowRect.width/days.length
    const previousDraggable=stay?.draggable
    if(stay)stay.draggable=false
    try{handle.setPointerCapture?.(event.pointerId)}catch{}
    setResizing(true);resizeValue.current=item.fecha_salida
    const originX=event.clientX;
    const move=pointerEvent=>{const next=resizeCheckout(item.fecha_salida,item.fecha_entrada,pointerEvent.clientX-originX,dayWidth,addDays(days.at(-1),1));resizeValue.current=next;setResizeEnd(next)}
    const cleanup=()=>{
      window.removeEventListener("pointermove",move);window.removeEventListener("pointerup",finish);window.removeEventListener("pointercancel",cancel);window.removeEventListener("blur",cancel)
      if(stay)stay.draggable=Boolean(previousDraggable)
      try{if(handle.hasPointerCapture?.(event.pointerId))handle.releasePointerCapture?.(event.pointerId)}catch{}
    }
    const finish=pointerEvent=>{
      move(pointerEvent);cleanup()
      const next=resizeValue.current;setResizeEnd(null);setResizing(false);resizeValue.current=null
      if(next&&next!==item.fecha_salida)onResizeStart?.(item,next)
    }
    const cancel=()=>{cleanup();setResizeEnd(null);setResizing(false);resizeValue.current=null}
    window.addEventListener("pointermove",move,{passive:true});window.addEventListener("pointerup",finish);window.addEventListener("pointercancel",cancel);window.addEventListener("blur",cancel,{once:true})
  }
  return <div data-planning-segment={String(item.id)+":"+String(item.habitacion_id)} data-planning-stage={kind} data-open-start={rawStart<0} data-open-end={rawEnd>days.length} data-planning-selected={selected?"true":undefined} data-planning-noshow={noShow?"true":undefined} data-planning-resizing={resizing?"true":undefined} data-planning-search={item._planningSearchMatch===true?"match":item._planningSearchMatch===false?"dimmed":undefined} draggable={!resizing&&planningCanMove(item)} role="button" tabIndex="0" aria-label={stayLabel} title={(noShow?`No Show · estadía original ${item.fecha_entrada} → ${item.fecha_salida} · ${money(item.precio_total,item.moneda)}`:`${channel.label} · ${pax} pax${group?" en esta habitación":""} · ${stageLabel} · ${payment.label}${early?" · Early check-in":""}${late?" · Late check-out":""}`)+lockLabel} className={`${c.stay} ${l.stageBar} ${l[kind]} ${selected?c.selected:""}`} style={{left:`calc(${start} * var(--day-width) + 2px)`,width:`calc(${span} * var(--day-width) - 4px)`,minWidth:noShow?9:undefined,top:noShow?1:undefined,height:noShow?12:undefined,padding:noShow?"0 2px":undefined,borderRadius:noShow?4:undefined,transition:resizing?"none":undefined,zIndex:noShow?10:undefined,}} onMouseEnter={showPreview} onMouseLeave={()=>onPreview?.(null)} onFocus={showPreview} onBlur={()=>onPreview?.(null)} onClick={()=>{if(resizing)return;onPreview?.(null);onSelect(item)}} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();onPreview?.(null);onSelect(item)}}} onDragStart={event=>{if(resizing||!planningCanMove(item)){event.preventDefault();return}onPreview?.(null);onDragStart(event,item)}}>
    <span className={c.stayContent} data-planning-stay-content>
     {noShow?<span className={modern.noShowLabel}>NS</span>:<>
      {movementLocked?<span className={modern.fixedLabel} title={lockReason||"Habitación fija"}><GridIcon name="lock" size={12}/></span>:null}
      {signals.split?<span className={modern.splitMark} title="Estadía dividida"><GridIcon name="split" size={13}/></span>:null}
      {signals.units>1?<span className={modern.groupMark} title={signals.units+" habitaciones"}><GridIcon name="team" size={13}/></span>:null}
      <span className={c.stayText} data-planning-guest-name><b>{item.nombre_huesped}</b>{settings.showId&&item.numero_reserva?<small>{item.numero_reserva}</small>:null}</span>
      {settings.showSources?<span className={modern.channel}>{item.canal_reserva&&channel.key!=="other"?<ReservationChannelLogo value={item.canal_reserva}/>:<GridIcon name="booking" size={12}/>}</span>:null}
      {signals.units>1?<span className={modern.barMeta}>{signals.units} hab.</span>:null}
      {settings.showPrice?<span className={modern.barMeta}>{money(item.precio_total,item.moneda)}</span>:null}
     </>}
    </span>
    <span className={`${p.paymentStripe} ${p[payment.key]}`} data-planning-payment aria-hidden="true"/>
    {signals.hasNote?<span className={modern.noteMark} aria-hidden="true" title="Con notas"><GridIcon name="note" size={10}/></span>:null}
    {!group&&planningCanMove(item)&&!dayUse&&item.fecha_salida<=addDays(days.at(-1),1)?<span className={c.resizeHandle} data-planning-resize-handle title={resizing?`${nights} noche${nights===1?"":"s"}`:"Cambiar fecha de salida"} aria-label="Cambiar fecha de salida: arrastrá para alargar o acortar" onPointerDown={startResize} onMouseDown={event=>event.stopPropagation()} onClick={event=>event.stopPropagation()}>↔</span>:null}
  </div>
}

export function PlanningSettingsMenu({settings,onChange,onClose}){
  const[tab,setTab]=useState("display")
  const tabs=[["display","Información"],["appearance","Apariencia"],["behavior","Comportamiento"]]
  return <div className={s.settingsMenu} role="region" aria-label="Configuración del Planning"><div className={s.settingsTitle}><b>Configuración del Planning</b><button type="button" aria-label="Cerrar configuración" onClick={onClose}>×</button></div><div className={settingsStyles.settingsTabs} role="group" aria-label="Secciones de configuración">{tabs.map(([id,label])=><button type="button" key={id} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}</div>
  {tab==="display"?<><Toggle label="Mostrar disponibilidad" value={settings.showAvailability} onChange={value=>onChange("showAvailability",value)}/><Toggle label="Ocupación en disponibilidad" value={settings.showOccupancy} onChange={value=>onChange("showOccupancy",value)}/><Toggle label="Resumen diario" value={settings.showDayStats} onChange={value=>onChange("showDayStats",value)}/><Toggle label="Tarifas por categoría" value={settings.showDailyRates} onChange={value=>onChange("showDailyRates",value)}/><Toggle label="Íconos de origen" value={settings.showSources} onChange={value=>onChange("showSources",value)}/><Toggle label="Precio de reserva" value={settings.showPrice} onChange={value=>onChange("showPrice",value)}/><Toggle label="Mostrar ID de reserva" value={settings.showId} onChange={value=>onChange("showId",value)}/></>:tab==="appearance"?<><label className={s.zoomLabel}><span>Zoom</span><input type="range" min="28" max="80" step="0.1" value={settings.zoom} onChange={event=>onChange("zoom",Number(event.target.value))}/></label><Toggle label="Vista compacta" value={settings.compactRows} onChange={value=>onChange("compactRows",value)}/><Toggle label="Vista expandida" value={settings.expanded} onChange={value=>onChange("expanded",value)}/><Toggle label="Sombrear fines de semana" value={settings.shadeWeekends} onChange={value=>onChange("shadeWeekends",value)}/></>:<><Toggle label="Bloquear movimientos diagonales" value={settings.blockDiagonal} onChange={value=>onChange("blockDiagonal",value)}/><Toggle label="Atajos de teclado" value={settings.keyboardShortcuts} onChange={value=>onChange("keyboardShortcuts",value)}/>{settings.keyboardShortcuts?<div style={{padding:"8px 5px",fontSize:11,color:"var(--muted)"}}><p>En cualquier lugar del Planning, fuera de campos de edición y diálogos:</p>{PLANNING_SHORTCUTS.map(([key,label])=><div key={key} style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto",alignItems:"start",gap:6,padding:"4px 0"}}><span style={{overflowWrap:"anywhere"}}>{label}</span><kbd style={{whiteSpace:"nowrap"}}>Alt + Shift + {key.toUpperCase()}</kbd></div>)}</div>:null}</>}</div>
}
function Toggle({label,value,onChange}){return <label className={s.settingRow}><span>{label}</span><input type="checkbox" checked={Boolean(value)} onChange={event=>onChange(event.target.checked)}/><i/></label>}
