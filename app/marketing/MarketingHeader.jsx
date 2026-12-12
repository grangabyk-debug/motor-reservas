"use client"
import {useEffect,useRef,useState} from "react"
import Link from "next/link"
import {marketingNavigation} from "./marketingNavigation.mjs"
import s from "./marketing-header.module.css"
export function MarketingBrand(){return <span className={s.brand}><img src="/logo-habitacion-llena.png" alt="" width="42" height="42"/><span>Habitación<strong>Llena</strong><small>GESTIÓN HOTELERA</small></span></span>}
function Arrow(){return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 18 18 6M8 6h10v10"/></svg>}
export default function MarketingHeader({currentPage="home",pricingHref="/precios"}){
 const [menu,setMenu]=useState(false),[floating,setFloating]=useState(false),root=useRef(null),toggle=useRef(null)
 useEffect(()=>{const sync=()=>setFloating(window.scrollY>24);sync();window.addEventListener("scroll",sync,{passive:true});return()=>window.removeEventListener("scroll",sync)},[])
 useEffect(()=>{if(!menu)return;const escape=e=>{if(e.key==="Escape"){setMenu(false);toggle.current?.focus()}},outside=e=>{if(!root.current?.contains(e.target))setMenu(false)},resize=()=>{if(window.innerWidth>900)setMenu(false)};window.addEventListener("keydown",escape);window.addEventListener("pointerdown",outside);window.addEventListener("resize",resize);return()=>{window.removeEventListener("keydown",escape);window.removeEventListener("pointerdown",outside);window.removeEventListener("resize",resize)}},[menu])
 return <header ref={root} className={s.header} data-floating={floating} data-menu-open={menu}><div className={s.frame}><div className={s.navShell}><Link href={currentPage==="home"?"#inicio":"/"} aria-label="Habitación Llena, inicio" onClick={()=>setMenu(false)}><MarketingBrand/></Link><button ref={toggle} type="button" className={s.menuToggle} aria-expanded={menu} aria-controls="hl-navigation" onClick={()=>setMenu(v=>!v)}>{menu?"Cerrar":"Menú"}</button><nav id="hl-navigation" className={menu?s.navOpen:s.nav} aria-label="Navegación principal">{marketingNavigation(currentPage,pricingHref).map(item=><Link key={item.label} href={item.href} aria-current={item.current?"page":undefined} onClick={()=>setMenu(false)}>{item.label}</Link>)}</nav><Link href="/login" className={s.login} onClick={()=>setMenu(false)}>Ingresar al PMS <Arrow/></Link></div></div></header>
}
