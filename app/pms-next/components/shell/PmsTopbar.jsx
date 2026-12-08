"use client"

import{useEffect,useLayoutEffect,useMemo,useRef,useState}from"react"
import{createPortal}from"react-dom"
import{tooltipPosition}from"./tooltipPosition.mjs"
import s from"../../pms-next.module.css"
import os from"../../pms-hotel-os.module.css"
import interactions from"../../pms-hotel-interactions.module.css"
import dashboardOs from"../../features/dashboard/dashboardCommandCenter.module.css"
import density from"../../features/dashboard/dashboardDensity.module.css"
import c from"./pmsTopbarControls.module.css"
import glass from"./pmsGlassShell.module.css"
import PmsIcon from"./PmsIcons"

export default function PmsTopbar({title,info,theme,onToggleTheme,onNewReservation,onNewQuote,onOpenSearch,onOpenActivity,onOpenNotifications,notificationCount=0,onOpenSupport,onTitleClick,timeZone,platformAdmin=false}){
  const[now,setNow]=useState(()=>new Date())
  const[tip,setTip]=useState(null)
  const showTip=event=>{
    const button=event.target.closest?.("button[data-tooltip]")
    if(!button||!event.currentTarget.contains(button)||window.matchMedia("(max-width:900px)").matches){setTip(null);return}
    setTip({anchor:button,label:button.dataset.tooltip})
  }
  const hideTip=()=>setTip(null)
  const leaveTip=event=>{const from=event.target.closest?.("button[data-tooltip]"),to=event.relatedTarget?.closest?.("button[data-tooltip]");if(from&&from!==to)hideTip()}
  useEffect(()=>{
    if(!tip)return
    const hide=()=>setTip(null),key=event=>{if(event.key==="Escape")hide()}
    window.addEventListener("scroll",hide,true)
    window.addEventListener("resize",hide)
    window.addEventListener("blur",hide)
    window.addEventListener("keydown",key)
    return()=>{window.removeEventListener("scroll",hide,true);window.removeEventListener("resize",hide);window.removeEventListener("blur",hide);window.removeEventListener("keydown",key)}
  },[tip])

  useEffect(()=>{const timer=setInterval(()=>setNow(new Date()),30000);return()=>clearInterval(timer)},[])
  const clock=useMemo(()=>{const zone=timeZone||Intl.DateTimeFormat().resolvedOptions().timeZone;try{return{date:new Intl.DateTimeFormat("es-AR",{weekday:"short",day:"2-digit",month:"short",timeZone:zone}).format(now),time:new Intl.DateTimeFormat("es-AR",{hour:"2-digit",minute:"2-digit",hour12:false,timeZone:zone}).format(now)}}catch{return{date:new Intl.DateTimeFormat("es-AR",{weekday:"short",day:"2-digit",month:"short"}).format(now),time:new Intl.DateTimeFormat("es-AR",{hour:"2-digit",minute:"2-digit",hour12:false}).format(now)}}},[now,timeZone])
  const alertHandler=onOpenNotifications||onOpenActivity,alertLabel=onOpenNotifications?"Notificaciones":"Actividad del hotel"
  const alertTooltip=notificationCount>0?`${notificationCount} notificación${notificationCount===1?"":"es"} sin leer`:alertLabel
  const openAlerts=()=>{if(onOpenNotifications)onOpenNotifications();else alertHandler?.()}

  return <header className={`${s.topbar} ${glass.topbarGlass} ${os.shellHook} ${interactions.hook} ${dashboardOs.hook} ${density.hook}`}>
    <div className={s.topbarTitle}>
      <small>HABITACIÓN LLENA</small>
      <span style={{display:"flex",alignItems:"center",gap:6}}>{onTitleClick?<button type="button" onClick={onTitleClick} aria-label={`Volver a ${title}`} title={`Volver a ${title}`} style={{border:0,padding:0,background:"transparent",color:"inherit",font:"inherit",fontWeight:900,cursor:"pointer",textAlign:"left"}}>{title}</button>:<b>{title}</b>}{info?<button type="button" aria-label={`Información sobre ${title}`} title={info} className={glass.toolGlass} style={{width:18,height:18,padding:0,border:"1px solid var(--lineStrong)",borderRadius:"50%",background:"color-mix(in srgb,var(--panelSolid) 60%,transparent)",color:"var(--muted)",lineHeight:1,cursor:"help",display:"grid",placeItems:"center"}}><PmsIcon name="info" size={12}/></button>:null}</span>
    </div>
    <button className={`${s.globalSearch} ${glass.searchGlass}`} type="button" onClick={onOpenSearch}><span style={{display:"grid",placeItems:"center"}}><PmsIcon name="search" size={15}/></span><span>Buscar huésped, reserva o habitación…</span><kbd>Ctrl K</kbd></button>
    <div className={s.topbarActions}>
      <time title={timeZone||"Zona horaria del dispositivo"} style={{display:"grid",textAlign:"right",lineHeight:1.08,minWidth:76}}><b>{clock.time}</b><small style={{opacity:.6,textTransform:"capitalize"}}>{clock.date}</small></time>
      <div className={c.hotelToolGroup} aria-label="Acciones rápidas del hotel" onMouseOver={showTip} onMouseOut={leaveTip} onMouseLeave={hideTip} onFocus={showTip} onBlur={hideTip} onClickCapture={hideTip}>
        <button className={`${s.iconButton} ${c.hotelTool} ${glass.toolGlass}`} data-kind="theme" data-tooltip={theme==="dark"?"Modo día":"Modo noche"} type="button" onClick={onToggleTheme} aria-label={theme==="dark"?"Activar modo día":"Activar modo noche"}><PmsIcon name={theme==="dark"?"sun":"moon"}/></button>
        {platformAdmin&&<a href="/pms-admin" className={`${s.iconButton} ${c.hotelTool} ${glass.toolGlass}`} data-tooltip="Administración central" aria-label="Administración central" title="Administración central"><PmsIcon name="settings"/></a>}{onOpenSupport&&<button className={`${s.iconButton} ${c.hotelTool} ${glass.toolGlass}`} data-kind="support" data-tooltip="Ayuda y soporte" type="button" onClick={onOpenSupport} aria-label="Abrir ayuda y soporte" style={{color:"#20a18f"}}><PmsIcon name="help"/></button>}
        {alertHandler&&<button className={`${s.iconButton} ${c.hotelTool} ${glass.toolGlass} ${notificationCount>0?c.alerting:""}`} data-kind="activity" data-tooltip={alertTooltip} type="button" onClick={openAlerts} aria-label={alertLabel} aria-haspopup="dialog" style={{color:notificationCount>0?"#d94149":"#596f9d",position:"relative"}}><PmsIcon name="bell"/>{notificationCount>0?<span className={c.notificationBadge}>{notificationCount>99?"99+":notificationCount}</span>:null}</button>}
        {onNewQuote&&<button className={`${s.iconButton} ${c.hotelTool} ${glass.toolGlass}`} data-kind="quote" data-tooltip="Presupuesto" type="button" onClick={onNewQuote} aria-label="Crear presupuesto" style={{color:"#d79a31"}}><PmsIcon name="quote"/></button>}
      </div>
      {onNewReservation&&<button className={s.primaryButton} type="button" onClick={onNewReservation} data-new-reservation="true" style={{display:"inline-flex",alignItems:"center",gap:7}}><PmsIcon name="plus" size={14}/>Nueva reserva</button>}
    </div>
    {tip&&tip.anchor.isConnected&&createPortal(<TopbarTooltip anchor={tip.anchor} label={tip.anchor.dataset.tooltip||tip.label}/>,document.body)}
  </header>
}

function TopbarTooltip({anchor,label}){
  const ref=useRef(null),[position,setPosition]=useState(null)
  useLayoutEffect(()=>{
    const el=ref.current
    if(!el||!anchor.isConnected)return
    const r=el.getBoundingClientRect()
    setPosition(tooltipPosition(anchor.getBoundingClientRect(),r,window.innerWidth,window.innerHeight))
  },[anchor,label])
  return <div ref={ref} className={c.portalTooltip} role="tooltip" style={position?{left:position.left,top:position.top}:{visibility:"hidden",left:0,top:0}}>{label}</div>
}
