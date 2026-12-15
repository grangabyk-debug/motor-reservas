"use client"
import {useEffect,useRef,useState} from "react"
import Link from "next/link"
import {marketingNavigation,marketingHeaderTheme} from "./marketingNavigation.mjs"
import s from "./marketing-header.module.css"
export function MarketingBrand(){return <span className={s.brand}><img src="/logo-habitacion-llena.png" alt="" width="42" height="42"/><span>Habitación<strong>Llena</strong><small>GESTIÓN HOTELERA</small></span></span>}
function Arrow(){return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 18 18 6M8 6h10v10"/></svg>}
export default function MarketingHeader({currentPage="home",pricingHref="/precios"}){
 const [menu,setMenu]=useState(false),[floating,setFloating]=useState(false),[theme,setTheme]=useState("light"),root=useRef(null),toggle=useRef(null)
 useEffect(()=>{
  const header=root.current,page=header?.closest("main");if(!header||!page)return
  const sections=Array.from(page.querySelectorAll("[data-header-theme]"));let frame=0
  const sync=()=>{frame=0;const isFloating=window.scrollY>24,rect=header.getBoundingClientRect();setFloating(isFloating);setTheme(marketingHeaderTheme({floating:isFloating,headerTop:rect.top,headerHeight:rect.height,sections:sections.map(el=>{const r=el.getBoundingClientRect();return {theme:el.dataset.headerTheme,top:r.top,bottom:r.bottom}})}))}
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(sync)}
  sync();window.addEventListener("scroll",schedule,{passive:true});window.addEventListener("resize",schedule,{passive:true});window.addEventListener("hashchange",schedule);window.addEventListener("pageshow",schedule)
  const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(schedule):null;observer?.observe(page);observer?.observe(header);sections.forEach(el=>observer?.observe(el))
  return()=>{window.removeEventListener("scroll",schedule);window.removeEventListener("resize",schedule);window.removeEventListener("hashchange",schedule);window.removeEventListener("pageshow",schedule);observer?.disconnect();if(frame)cancelAnimationFrame(frame)}
 },[currentPage])
 useEffect(()=>{if(!menu)return;const escape=e=>{if(e.key==="Escape"){setMenu(false);toggle.current?.focus()}},outside=e=>{if(!root.current?.contains(e.target))setMenu(false)},resize=()=>{if(window.innerWidth>1200)setMenu(false)};window.addEventListener("keydown",escape);window.addEventListener("pointerdown",outside);window.addEventListener("resize",resize);return()=>{window.removeEventListener("keydown",escape);window.removeEventListener("pointerdown",outside);window.removeEventListener("resize",resize)}},[menu])
 const links=marketingNavigation(currentPage,pricingHref),demo=links.find(item=>item.primary);
 return <header ref={root} className={s.header} data-floating={floating} data-theme={theme} data-menu-open={menu}><div className={s.frame}><div className={s.navShell}><Link href={currentPage==="home"?"#inicio":"/"} aria-label="Habitación Llena, inicio" onClick={()=>setMenu(false)}><MarketingBrand/></Link><button ref={toggle} type="button" className={s.menuToggle} aria-expanded={menu} aria-controls="hl-navigation" onClick={()=>setMenu(v=>!v)}>{menu?"Cerrar":"Menú"}</button><nav id="hl-navigation" className={menu?s.navOpen:s.nav} aria-label="Navegación principal">{links.filter(item=>!item.primary).map(item=><Link key={item.label} href={item.href} aria-current={item.current?"page":undefined} onClick={()=>setMenu(false)}>{item.label}</Link>)}<Link href="/login" className={s.mobileLogin} onClick={()=>setMenu(false)}>Ingresar al PMS</Link></nav><div className={s.headerActions}><Link href={demo.href} aria-current={demo.current?"page":undefined} className={s.demo} onClick={()=>setMenu(false)}>{demo.label}</Link><Link href="/login" className={s.login} onClick={()=>setMenu(false)}>Ingresar al PMS</Link></div></div></div></header>
}
