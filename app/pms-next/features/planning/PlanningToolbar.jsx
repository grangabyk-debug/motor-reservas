"use client"
import{useEffect,useRef,useState}from"react"
import{PlanningSettingsMenu}from"./PlanningPieces"
import PlanningQuickActions from"./PlanningQuickActions"
import{planningShortcut}from"./planningShortcutModel.mjs"
import{ZOOM_MIN,ZOOM_MAX,ZOOM_DEFAULT,normalizeZoom,nextPlanningZoom,zoomPercent}from"./planningZoom.mjs"
import GridIcon from"./PlanningGridIcons"
import{dateRangeHeading}from"./planningCalendarPresentation.mjs"
import bar from"./planningNavigation.module.css"
import PmsIcon from"../../components/shell/PmsIcons"
import s from"./planning.module.css"

export default function PlanningToolbar({days,grouped,groupsCollapsed,onToggleGroups,anchor,setAnchor,today,visibleLabel,addDays,query,setQuery,roomQuery,setRoomQuery,typeFilter,setTypeFilter,channelFilter,setChannelFilter,statusFilter,setStatusFilter,roomTypes,channels,settings,zoomLocked=false,changeSetting,settingsOpen,setSettingsOpen,setPreview,onRefresh,onGroups,onNewReservation,onTentativeReservation,onQuickBlock,quickActionsDisabled,hasRange}){
  const[searchOpen,setSearchOpen]=useState(false),[period,setPeriod]=useState(null)
  const searchButton=useRef(null),searchBox=useRef(null)
  const toolbarRef=useRef(null),filterButtonRef=useRef(null),searchRef=useRef(null)
  const interval=settings.rangeDays===52?7:settings.rangeDays
  const heading=period?.days===days?period.heading:dateRangeHeading(days[0],days.at(-1))
  useEffect(()=>{
   const host=toolbarRef.current?.closest("[data-planning-workspace]")
   if(!host)return
   let frame=0
   function read(){
    frame=0
    const grid=host.querySelector("[data-planning-zoom-grid]")
    if(!grid||!grid.clientWidth)return
    const style=getComputedStyle(grid),dayWidth=parseFloat(style.getPropertyValue("--day-width")),roomWidth=parseFloat(style.getPropertyValue("--room-width"))
    if(!dayWidth||!roomWidth)return
    const first=Math.max(0,Math.floor((grid.scrollLeft+1)/dayWidth)),last=Math.min(days.length-1,Math.floor((grid.scrollLeft+grid.clientWidth-roomWidth-2)/dayWidth))
    const next=dateRangeHeading(days[first],days[last])
    if(next)setPeriod(prev=>prev?.days===days&&prev.heading===next?prev:{days,heading:next})
   }
   function schedule(){if(!frame)frame=requestAnimationFrame(read)}
   const observer=new ResizeObserver(schedule)
   observer.observe(host)
   const mutations=new MutationObserver(schedule)
   mutations.observe(host,{childList:true})
   host.addEventListener("scroll",schedule,true);schedule()
   return()=>{observer.disconnect();mutations.disconnect();cancelAnimationFrame(frame);host.removeEventListener("scroll",schedule,true)}
  },[days,settings.zoom,settings.expanded])
  useEffect(()=>{if(!searchOpen)return
   searchRef.current?.focus()
   const dismiss=e=>{if(!searchBox.current?.contains(e.target))setSearchOpen(false)}
   document.addEventListener("pointerdown",dismiss)
   return()=>document.removeEventListener("pointerdown",dismiss)
  },[searchOpen])
  function go(value){const grid=toolbarRef.current?.closest("[data-planning-workspace]")?.querySelector("[data-planning-zoom-grid]");if(grid)grid.scrollLeft=0;setAnchor(value)}
  const zoom=normalizeZoom(settings.zoom);
  const activeFilterCount=[Boolean(roomQuery.trim()),typeFilter!=="all",channelFilter!=="all",statusFilter!=="all"].filter(Boolean).length
  function clearFilters(){setRoomQuery("");setTypeFilter("all");setChannelFilter("all");setStatusFilter("all")}
  function closeFilters(restoreFocus=false){changeSetting("showFilters",false);if(restoreFocus)filterButtonRef.current?.focus({preventScroll:true})}
  useEffect(()=>{if(!settings.showFilters&&!settingsOpen)return;const outside=e=>{if(!toolbarRef.current?.contains(e.target)){changeSetting("showFilters",false);setSettingsOpen(false)}},key=e=>{if(e.key==="Escape"){changeSetting("showFilters",false);setSettingsOpen(false);if(settings.showFilters)filterButtonRef.current?.focus({preventScroll:true})}};document.addEventListener("pointerdown",outside);document.addEventListener("keydown",key);return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",key)}},[settings.showFilters,settingsOpen]);
  useEffect(()=>{if(!settings.keyboardShortcuts)return;function handleShortcut(event){const target=event.target,editable=Boolean(target?.closest?.("input,textarea,select,[contenteditable]:not([contenteditable=false])")),modal=Array.from(document.querySelectorAll('[aria-modal="true"]')).some(node=>node.getClientRects().length>0);const key=planningShortcut(event,{enabled:settings.keyboardShortcuts,busy:quickActionsDisabled||zoomLocked||hasRange||settingsOpen||settings.showFilters||modal,editable});if(!key)return;event.preventDefault();if(key==="f"){setSearchOpen(true);searchRef.current?.focus()}else if(key==="h")go(today);else if(key==="o")changeSetting("showOccupancy",!settings.showOccupancy);else if(key==="a")changeSetting("showAvailability",!settings.showAvailability)}document.addEventListener("keydown",handleShortcut);return()=>document.removeEventListener("keydown",handleShortcut)},[settings.keyboardShortcuts,settings.showFilters,settings.showOccupancy,settings.showAvailability,quickActionsDisabled,zoomLocked,hasRange,settingsOpen,setAnchor,today,changeSetting])
  return <div ref={toolbarRef} className={bar.navigation} data-planning-toolbar>
   <div className={bar.dates}>
    <div className={bar.views}>
     {grouped?<button type="button" title={groupsCollapsed?"Desplegar categorías":"Plegar categorías"} aria-label={groupsCollapsed?"Desplegar todas las agrupaciones":"Plegar todas las agrupaciones"} aria-expanded={!groupsCollapsed} disabled={quickActionsDisabled||!onToggleGroups} onClick={onToggleGroups}><GridIcon name="bed" size={18}/></button>:null}
     {onGroups?<button type="button" onClick={onGroups} disabled={quickActionsDisabled} aria-label="Grupos y cupos" title="Grupos y cupos"><GridIcon name="team" size={18}/></button>:null}
    </div>
    <button type="button" className={bar.step} aria-label="Período anterior" disabled={zoomLocked} onClick={()=>go(addDays(anchor,-interval))}><GridIcon name="previous"/></button>
    <label className={bar.picker} title={visibleLabel}>
     <GridIcon name="calendar"/><span>{heading}</span><GridIcon name="down" size={13}/>
     <input type="date" aria-label="Ir a una fecha del Planning" value={anchor} onClick={event=>{try{event.currentTarget.showPicker?.()}catch{}}} onChange={event=>go(event.target.value||today)} disabled={zoomLocked}/>
    </label>
    <button type="button" className={bar.step} aria-label="Período siguiente" disabled={zoomLocked} onClick={()=>go(addDays(anchor,interval))}><GridIcon name="next"/></button>
    <select className={bar.period} aria-label="Período visible" title={"Período cargado · "+visibleLabel} value={settings.rangeDays} onChange={event=>changeSetting("rangeDays",Number(event.target.value))} disabled={zoomLocked}>{[4,7,14,21,28,52].map(n=><option key={n} value={n}>{n%7===0?n/7+" sem.":n+" días"}</option>)}</select>
    <button className={bar.today} type="button" disabled={zoomLocked} onClick={()=>go(today)}>Hoy</button>
   </div>
   <div className={bar.actions}>
    <button type="button" className={bar.compact} aria-label="Vista compacta" title={settings.compactRows?"Cambiar a vista estándar":"Cambiar a vista compacta"} aria-pressed={settings.compactRows} onClick={()=>{setPreview(null);changeSetting("compactRows",!settings.compactRows)}} disabled={zoomLocked||hasRange||settingsOpen||settings.showFilters}><GridIcon name="compact" size={15}/><span>Compacta</span></button>
    <div className={bar.zoom} role="group" aria-label="Zoom del Planning" title="Rueda para ampliar o reducir · Mayús + rueda para desplazarse">
     <button type="button" aria-label="Alejar Planning" title="Alejar · Ver más fechas" disabled={zoomLocked||zoom<=ZOOM_MIN} onClick={()=>changeSetting("zoom",value=>nextPlanningZoom(value,-1))}><GridIcon name="minus" size={16}/></button>
     <button type="button" aria-label="Restablecer zoom al 100%" title="Restablecer zoom al 100%" disabled={zoomLocked||zoom===ZOOM_DEFAULT} onClick={()=>changeSetting("zoom",ZOOM_DEFAULT)}>{zoomPercent(zoom)}%</button>
     <button type="button" aria-label="Acercar Planning" title="Acercar · Ampliar las fechas" disabled={zoomLocked||zoom>=ZOOM_MAX} onClick={()=>changeSetting("zoom",value=>nextPlanningZoom(value,1))}><GridIcon name="plus" size={16}/></button>
    </div>
    <PlanningQuickActions disabled={quickActionsDisabled||settingsOpen||settings.showFilters} hasRange={hasRange} onNew={onNewReservation} onTentative={onTentativeReservation} onBlock={onQuickBlock}/>
    <div className={bar.search} ref={searchBox}>
     <button type="button" ref={searchButton} aria-label="Buscar una reserva" title="Buscar huésped o número de reserva" aria-expanded={searchOpen} data-active={Boolean(query.trim())} onClick={()=>{changeSetting("showFilters",false);setSettingsOpen(false);setSearchOpen(v=>!v)}}><GridIcon name="search"/></button>
     {searchOpen?<div className={bar.searchInput}><GridIcon name="search"/><input type="search" ref={searchRef} value={query} onChange={event=>setQuery(event.target.value)} aria-label="Huésped o número de reserva" placeholder="Huésped o Nº de reserva" onKeyDown={e=>{if(e.key==="Escape"||e.key==="Enter"){e.preventDefault();setSearchOpen(false);searchButton.current?.focus()}}}/><button type="button" onClick={()=>{setQuery("");setSearchOpen(false);searchButton.current?.focus()}} title="Limpiar búsqueda" aria-label="Limpiar búsqueda"><GridIcon name="close"/></button></div>:null}
    </div>
    <button ref={filterButtonRef} type="button" data-active={Boolean(activeFilterCount)} title="Filtros" onClick={()=>changeSetting("showFilters",!settings.showFilters)} aria-label={activeFilterCount?"Filtros del Planning ("+activeFilterCount+" activos)":"Filtros del Planning"} aria-expanded={settings.showFilters} aria-controls="planning-filter-panel"><PmsIcon name="sliders"/>{activeFilterCount>0?<b className={bar.count}>{activeFilterCount}</b>:null}</button>
    <button type="button" onClick={onRefresh} title="Actualizar ocupación y reservas" aria-label="Actualizar Planning"><PmsIcon name="refresh"/></button>
    <div className={s.settingsWrap}>
     <button type="button" onClick={()=>{changeSetting("showFilters",false);setPreview(null);setSettingsOpen(value=>!value)}} title="Configurar vista" aria-label="Configurar vista del Planning" aria-expanded={settingsOpen}><PmsIcon name="settings"/></button>
     {settingsOpen?<PlanningSettingsMenu settings={settings} onChange={changeSetting} onClose={()=>setSettingsOpen(false)}/>:null}
    </div>
   </div>
   {settings.showFilters?<div id="planning-filter-panel" className={s.filters} role="region" aria-label="Filtros del Planning"><div className={s.filterHeading}><div><b>Filtrar Planning</b><small>Mostrá solo las habitaciones y reservas que necesitás.</small></div><button type="button" aria-label="Cerrar filtros" onClick={()=>closeFilters(true)}>×</button></div><div className={s.filterFields}><label><span>Habitación</span><input value={roomQuery} onChange={event=>setRoomQuery(event.target.value)} placeholder="Nombre o número"/></label><label><span>Tipo</span><select value={typeFilter} onChange={event=>setTypeFilter(event.target.value)}><option value="all">Todos los tipos</option>{roomTypes.map(type=><option key={type}>{type}</option>)}</select></label><label><span>Canal</span><select value={channelFilter} onChange={event=>setChannelFilter(event.target.value)}><option value="all">Todos los canales</option>{channels.map(channel=><option key={channel}>{channel}</option>)}</select></label><label><span>Estado en Planning</span><select value={statusFilter} onChange={event=>setStatusFilter(event.target.value)}><option value="all">Todos</option><option value="preventa">Preventa</option><option value="venta">Venta</option><option value="checkin">Check-in</option><option value="inhouse">In-house</option><option value="checkout">Check-out</option><option value="postventa">Postventa</option></select></label></div><div className={s.filterFooter}><span>{activeFilterCount?`${activeFilterCount} filtro${activeFilterCount===1?"":"s"} activo${activeFilterCount===1?"":"s"}`:"Sin filtros activos"}</span><button type="button" disabled={!activeFilterCount} onClick={clearFilters}>Limpiar</button><button type="button" className={s.filterDone} onClick={()=>closeFilters(true)}>Listo</button></div></div>:null}</div>
}

export const zoomTest=typeof window!=="undefined" && window.location.hostname==="motor-reservas-app-git-staging-gag7.vercel.app" && new URL(performance.getEntriesByType("navigation")[0]?.name||window.location.href).searchParams.get("planningTest")==="zoom"

// Staging-only browser regression. No writes to user preferences or hotel data.
export function PlanningZoomCheck(){
 const [summary,setSummary]=useState("Verificando zoom…")
 const report=useRef(null)
 useEffect(()=>{
  const host=report.current.closest("[data-planning-workspace]")
  const grid=host.querySelector("[data-planning-zoom-grid]")
  if(!grid)return
  const [minus,reset,plus]=host.querySelectorAll('[aria-label="Zoom del Planning"] button')
  const date=grid.querySelector("[data-planning-date-cell]"),cell=grid.querySelector("[data-planning-cell]")
  const width=node=>node?.getBoundingClientRect().width.toFixed(1)||"?"
  const testHit=button=>{
   const r=button.getBoundingClientRect()
   return !button.disabled&&button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
  }
  const wheel=(delta,mode=0)=>{
   const box=grid.getBoundingClientRect()
   const clientX=box.left+grid.clientWidth*.62,clientY=box.top+grid.clientHeight*.5
   const target=document.elementFromPoint(clientX,clientY)
   if(!target||!grid.contains(target))return "fuera"
   const ev=new WheelEvent("wheel",{clientX,clientY,deltaY:delta,deltaMode:mode,bubbles:true,cancelable:true})
   return target.dispatchEvent(ev)?"sin capturar":"capturada"
  }
  const rows=[],cases=[
   ["Inicio",()=>"botones "+[minus,plus].map(testHit).join("/")],
   ["Acercar",()=>plus.click()],["Alejar",()=>minus.click()],["Alejar",()=>minus.click()],
   ["Restablecer",()=>reset.click()],["Rueda ↑",()=>wheel(-100)],["Rueda ↓",()=>wheel(100)],
   ["Rueda ↑ línea",()=>wheel(-1,1)],["Rueda ↓ línea",()=>wheel(1,1)],
   ["Restablecer",()=>reset.click()],["Doble +",()=>{plus.click();plus.click()}],["Reinicio",()=>reset.click()],["Rueda ↓",()=>wheel(100)],["Rueda ↓",()=>wheel(100)]
  ]
  let timer,cancelled=false
  const run=()=>{
   if(cancelled||!grid.isConnected||!cases.length)return
   const [label,execute]=cases.shift(),info=execute()
   timer=setTimeout(()=>{
    if(cancelled)return
    rows.push([label,reset.textContent,width(date),width(cell),grid.querySelectorAll('[data-planning-date-cell]').length,info].join("  "))
    setSummary(rows.join("\n"))
    run()
   },240)
  }
  timer=setTimeout(run,900)
  return()=>{cancelled=true;clearTimeout(timer)}
 },[])
 return <output ref={report} style={{position:"fixed",bottom:12,left:15,zIndex:1000,whiteSpace:"pre",pointerEvents:"none",font:"13px/1.45 monospace",padding:12,background:"#152940",color:"white",borderRadius:8}}>{"Prueba · % · fecha (px) · celda (px) · días\n"+summary}</output>
}
