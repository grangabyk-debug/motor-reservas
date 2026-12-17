"use client"

import{useMemo,useState,useRef,useEffect}from"react"
import{HOUSEKEEPING_NAV,MANAGEMENT_NAV,OPERATIONS_NAV,PRIMARY_NAV,RECEPTION_NAV}from"../../core/navigation"
import PmsIcon from"./PmsIcons"
import SessionMenu from"./SessionMenu"
import{publicMenuGroups,menuDestination,PUBLIC_LAUNCH_ALIASES}from"../../core/publicLaunchMenu.mjs"
import glass from"./pmsGlassShell.module.css"

const COLORS={dashboard:"#5b6cf3",planning:"#2797ff",reservations:"#8a63e8",quotes:"#d79a31",guests:"#ed6b8f",messages:"#20ad7a",tasks:"#ea7a37",requests:"#e65d68",housekeeping:"#21a8a0",maintenance:"#e09533",inventory:"#597fda",services:"#b268dc",dailycash:"#2a9b64",receptionreports:"#7c68d8",rates:"#4b9c72",finance:"#2a9b64",onboarding:"#6181dc",website:"#5d8ee7",growth:"#45a16f",reports:"#7c68d8",audit:"#596f9d",staff:"#dd718f",integrations:"#557ed1",settings:"#7a8497",support:"#20a18f"}
const ALL=[...PRIMARY_NAV,...RECEPTION_NAV,...HOUSEKEEPING_NAV,...OPERATIONS_NAV,...MANAGEMENT_NAV]
const DOCK_IDS=["dashboard","planning","reservations","guests"]

function NavButton({item,active,onClick,compact=false}){
  return <button type="button" className={`${compact?glass.mobileSheetItem:glass.mobileDockItem} ${active?glass.mobileDockActive:""}`} style={{"--mobile-icon":COLORS[item.id]||"var(--accent)"}} onClick={onClick} aria-current={active?"page":undefined}><span className={glass.mobileIcon}><PmsIcon name={item.icon} size={compact?17:18}/></span><span>{item.label}</span></button>
}

export default function PmsMobileNav({onSearch,view,onView,allowedViews=[],platformAdmin=false,onSignOut,user}){
  const[open,setOpen]=useState(false),allowed=useMemo(()=>new Set(allowedViews),[allowedViews])
  const menu=useMemo(()=>publicMenuGroups(allowedViews).flatMap(g=>g.items),[allowedViews])
  const dock=menu.filter(item=>DOCK_IDS.includes(item.id))
  const extras=menu.filter(item=>!DOCK_IDS.includes(item.id))
  const parent=PUBLIC_LAUNCH_ALIASES[view]||view
  const moreActive=!DOCK_IDS.includes(parent),toggle=useRef(null),search=useRef(null)
  useEffect(()=>{
    if(!open)return
    search.current?.focus()
    function escape(e){if(e.key==="Escape"&&!document.querySelector('[aria-label="Sesión"]')){setOpen(false);toggle.current?.focus()}}
    window.addEventListener("keydown",escape)
    return()=>window.removeEventListener("keydown",escape)
  },[open])
  function go(id){setOpen(false);const target=menuDestination(id,allowedViews);if(target)onView?.(target)}
  if(!dock.length&&!onSignOut)return null
  return <>
    {open?<><button type="button" className={glass.mobileSheetBackdrop} aria-label="Cerrar menú" onClick={()=>setOpen(false)}/><section className={glass.mobileSheet} aria-label="Más secciones"><header><div><small>HABITACIÓN LLENA</small><b>Más secciones</b></div><button type="button" onClick={()=>{setOpen(false);toggle.current?.focus()}} aria-label="Cerrar">×</button></header><button ref={search} type="button" className={glass.mobileSearch} onClick={()=>{toggle.current?.focus();setOpen(false);onSearch?.()}}>Buscar en el PMS</button>{platformAdmin&&<a href="/pms-admin" className={`${glass.platformReturn} ${glass.platformReturnMobile}`} aria-label="Volver a administración central"><span aria-hidden="true">←</span><span>Volver a administración central</span></a>}<div className={glass.mobileSheetGrid}>{extras.map(item=><NavButton key={item.id} item={item} active={(PUBLIC_LAUNCH_ALIASES[view]||view)===item.id} compact onClick={()=>go(item.id)}/>)}</div><div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,marginTop:12,padding:"10px 4px",borderTop:"1px solid var(--line)"}}><small style={{minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{user?.email||"Mi cuenta"}</small><SessionMenu onSignOut={onSignOut} mobile/></div></section></>:null}
    <nav className={glass.mobileDock} aria-label="Navegación principal móvil">{dock.map(item=><NavButton key={item.id} item={item} active={parent===item.id} onClick={()=>go(item.id)}/>)}{(extras.length||platformAdmin||onSignOut)?<button ref={toggle} type="button" className={`${glass.mobileDockItem} ${moreActive?glass.mobileDockActive:""}`} style={{"--mobile-icon":"#7a8497"}} onClick={()=>setOpen(value=>!value)} aria-expanded={open}><span className={glass.mobileIcon}><PmsIcon name="sliders" size={18}/></span><span>Más</span></button>:null}</nav>
  </>
}
