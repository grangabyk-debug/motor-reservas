"use client"

import{useEffect,useLayoutEffect,useMemo,useRef,useState}from"react"
import{createPortal}from"react-dom"
import{tooltipPosition}from"./tooltipPosition.mjs"
import s from"../../pms-next.module.css"
import c from"./pmsTopbarControls.module.css"
import glass from"./pmsGlassShell.module.css"
import PmsIcon from"./PmsIcons"

export default function PmsTopbar({title,info,theme,onToggleTheme,onNewReservation,onNewQuote,onOpenSearch,onOpenActivity,onOpenNotifications,notificationCount=0,supportUnread=0,onOpenSupport,timeZone,onOpenOlivia}){
  const[now,setNow]=useState(()=>new Date())
  const[tip,setTip]=useState(null),[infoAnchor,setInfoAnchor]=useState(null)
  useEffect(()=>{setInfoAnchor(null)},[title,info])
  useEffect(()=>{if(!infoAnchor)return;const close=()=>setInfoAnchor(null),outside=event=>{if(!infoAnchor.contains(event.target))close()},key=event=>{if(event.key==="Escape")close()};document.addEventListener("pointerdown",outside);window.addEventListener("keydown",key);window.addEventListener("resize",close);window.addEventListener("scroll",close,true);return()=>{document.removeEventListener("pointerdown",outside);window.removeEventListener("keydown",key);window.removeEventListener("resize",close);window.removeEventListener("scroll",close,true)}},[infoAnchor])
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


  useEffect(()=>{
    let timer
    const sync=()=>{
      clearTimeout(timer)
      if(document.hidden)return
      const current=new Date()
      setNow(current)
      timer=setTimeout(sync,60000-current.getSeconds()*1000-current.getMilliseconds()+30)
    }
    sync()
    document.addEventListener("visibilitychange",sync)
    return()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",sync)}
  },[])
  const clock=useMemo(()=>{const zone=timeZone||Intl.DateTimeFormat().resolvedOptions().timeZone;try{return{date:new Intl.DateTimeFormat("es-AR",{weekday:"short",day:"2-digit",month:"short",timeZone:zone}).format(now),time:new Intl.DateTimeFormat("es-AR",{hour:"2-digit",minute:"2-digit",hour12:false,timeZone:zone}).format(now)}}catch{return{date:new Intl.DateTimeFormat("es-AR",{weekday:"short",day:"2-digit",month:"short"}).format(now),time:new Intl.DateTimeFormat("es-AR",{hour:"2-digit",minute:"2-digit",hour12:false}).format(now)}}},[now,timeZone])
  const alertHandler=onOpenNotifications||onOpenActivity,alertLabel=onOpenNotifications?"Notificaciones":"Actividad del hotel"
  const alertTooltip=notificationCount>0?`${notificationCount} notificación${notificationCount===1?"":"es"} sin leer`:alertLabel
  const openAlerts=()=>{if(onOpenNotifications)onOpenNotifications();else alertHandler?.()}

  return <header className={`${s.topbar} ${glass.topbarGlass}`}>
    <div className={s.topbarTitle}>
      <small>HABITACIÓN LLENA</small>
      <span style={{display:"flex",alignItems:"center",gap:6}}><b>{title}</b>{info?<button type="button" aria-label={`Información sobre ${title}`} aria-expanded={Boolean(infoAnchor)} aria-describedby={infoAnchor?"hl-section-info":undefined} title={info} onClick={event=>{const anchor=event.currentTarget;setInfoAnchor(current=>current?null:anchor)}} className={glass.toolGlass} style={{width:18,height:18,padding:0,border:"1px solid var(--lineStrong)",borderRadius:"50%",background:"color-mix(in srgb,var(--panelSolid) 60%,transparent)",color:"var(--muted)",fontSize:10,fontWeight:900,lineHeight:1,cursor:"help"}}>i</button>:null}</span>
    </div>
    <button className={`${s.globalSearch} ${glass.searchGlass}`} type="button" onClick={onOpenSearch} aria-haspopup="dialog" aria-keyshortcuts="Control+k Meta+k"><span><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg></span><span>Buscar en el PMS…</span><kbd>Ctrl K</kbd></button>
    <div className={s.topbarActions}>
      <time title={timeZone||"Zona horaria del dispositivo"} style={{display:"grid",textAlign:"right",lineHeight:1.08,minWidth:76}}><b>{clock.time}</b><small style={{opacity:.6,textTransform:"capitalize"}}>{clock.date}</small></time>
      <div className={c.hotelToolGroup} aria-label="Acciones rápidas del hotel" onMouseOver={showTip} onMouseOut={leaveTip} onMouseLeave={hideTip} onFocus={showTip} onBlur={hideTip} onClickCapture={hideTip}>
        <button className={`${s.iconButton} ${c.hotelTool} ${glass.toolGlass}`} data-kind="theme" data-tooltip={theme==="dark"?"Modo día":"Modo noche"} type="button" onClick={onToggleTheme} aria-label={theme==="dark"?"Activar modo día":"Activar modo noche"}><PmsIcon name={theme==="dark"?"sun":"moon"}/></button>
        {onOpenOlivia&&<button className={`${s.iconButton} ${c.hotelTool} ${glass.toolGlass}`} data-kind="olivia" data-tooltip="OlivIA · Asistente hotelera" type="button" onClick={onOpenOlivia} aria-label="Abrir OlivIA" style={{color:"var(--accent)"}}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-6 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/><path d="M7 9h10M7 13h6"/></svg></button>}{onOpenSupport&&<button className={`${s.iconButton} ${c.hotelTool} ${glass.toolGlass}`} data-kind="support" data-tooltip={supportUnread?`${supportUnread} respuestas de soporte sin leer`:"Ayuda y soporte"} type="button" onClick={onOpenSupport} aria-label={supportUnread?`Ayuda y soporte · ${supportUnread} respuestas sin leer`:"Abrir ayuda y soporte"} style={{fontWeight:900,fontSize:14,color:supportUnread?"#d94149":"#20a18f",position:"relative"}}>?{supportUnread>0&&<span className={c.notificationBadge}>{supportUnread>99?"99+":supportUnread}</span>}</button>}
        {alertHandler&&<button className={`${s.iconButton} ${c.hotelTool} ${glass.toolGlass} ${notificationCount>0?c.alerting:""}`} data-kind="activity" data-tooltip={alertTooltip} type="button" onClick={openAlerts} aria-label={alertLabel} aria-haspopup="dialog" style={{color:notificationCount>0?"#d94149":"#596f9d",position:"relative"}}><PmsIcon name="bell"/>{notificationCount>0?<span className={c.notificationBadge}>{notificationCount>99?"99+":notificationCount}</span>:null}</button>}
        {onNewQuote&&<button className={`${s.iconButton} ${c.hotelTool} ${glass.toolGlass}`} data-kind="quote" data-tooltip="Presupuesto" type="button" onClick={onNewQuote} aria-label="Crear presupuesto" style={{color:"#d79a31"}}><PmsIcon name="quote"/></button>}
      </div>
      {onNewReservation&&<button className={`${s.primaryButton} ${c.newReservation}`} type="button" onClick={onNewReservation} aria-label="Nueva reserva" title="Nueva reserva"><span className={c.reservationPlus} aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg></span><span className={c.reservationLabel}>Nueva reserva</span></button>}
    </div>
    {infoAnchor?.isConnected&&createPortal(<TopbarTooltip anchor={infoAnchor} label={info} sectionInfo/>,document.body)}
    {tip&&tip.anchor.isConnected&&createPortal(<TopbarTooltip anchor={tip.anchor} label={tip.anchor.dataset.tooltip||tip.label}/>,document.body)}
  </header>
}

function TopbarTooltip({anchor,label,sectionInfo=false}){
  const ref=useRef(null),[position,setPosition]=useState(null)
  useLayoutEffect(()=>{
    const el=ref.current
    if(!el||!anchor.isConnected)return
    const r=el.getBoundingClientRect()
    setPosition(tooltipPosition(anchor.getBoundingClientRect(),r,window.innerWidth,window.innerHeight))
  },[anchor,label])
  return <div ref={ref} className={c.portalTooltip} role="tooltip" id={sectionInfo?"hl-section-info":undefined} style={{...(position?{left:position.left,top:position.top}:{visibility:"hidden",left:0,top:0}),...(sectionInfo?{maxWidth:"min(320px, calc(100vw - 16px))",whiteSpace:"normal",fontSize:12,lineHeight:1.45,fontWeight:500,padding:"10px 12px"}:{})}}>{label}</div>
}
