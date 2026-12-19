"use client"
import {useEffect,useRef,useState} from "react"
import Link from "next/link"
import {marketingNavigation,marketingHeaderTheme} from "./marketingNavigation.mjs"
import {products,lodging,route} from "./tour.mjs"
import s from "./marketing-header.module.css"
export function MarketingBrand(){return <span className={s.brand}><img src="/logo-habitacion-llena.png" alt="" width="42" height="42"/><span>Habitación<strong>Llena</strong><small>GESTIÓN HOTELERA</small></span></span>}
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

 const [group,setGroup]=useState(null)
 const close=()=>{setMenu(false);setGroup(null)}
 useEffect(()=>{
  if(!menu&&group===null)return
  const escape=e=>{
   if(e.key!=="Escape")return
   if(group!==null){root.current?.querySelector('[aria-controls="hl-section-'+group+'"]')?.focus();setGroup(null)}
   else{setMenu(false);toggle.current?.focus()}
  }
  const outside=e=>{if(!root.current?.contains(e.target)){setGroup(null);setMenu(false)}}
  const resize=()=>{if(window.innerWidth>1160)setMenu(false)}
  window.addEventListener("keydown",escape)
  window.addEventListener("pointerdown",outside)
  window.addEventListener("focusin",outside)
  window.addEventListener("resize",resize)
  return()=>{window.removeEventListener("keydown",escape);window.removeEventListener("pointerdown",outside);window.removeEventListener("focusin",outside);window.removeEventListener("resize",resize)}
 },[menu,group])
 const links=marketingNavigation(currentPage,pricingHref),demo=links.find(item=>item.primary)
 return <header ref={root} className={s.header} data-hl-commercial="" data-floating={floating} data-theme={theme} data-menu-open={menu}>
  <style>{'body:has([data-hl-commercial]){margin:0}html:has([data-hl-commercial]){scroll-padding-top:0}'}</style>
  <div className={s.frame}>
   <Link href={currentPage==="home"?"#inicio":"/"} aria-label="Habitación Llena, inicio" onClick={close}><MarketingBrand/></Link>
   <button ref={toggle} type="button" className={s.toggle} aria-expanded={menu} aria-controls="hl-navigation" onClick={()=>{setMenu(!menu);setGroup(null)}}>{menu?"Cerrar":"Menú"}</button>
   <nav id="hl-navigation" className={s.nav} aria-label="Navegación principal">
    {links.slice(0,2).map(({label,href},i)=><div key={label} className={s.group}>
     <button type="button" aria-controls={"hl-section-"+i} aria-expanded={group===i} onClick={()=>setGroup(group===i?null:i)}>{label}<span/></button>
     <div className={s.drop} id={"hl-section-"+i} hidden={group!==i}>
      <a href={href} onClick={close}>{i?"Por tipo de alojamiento":"Funciones del PMS"} <span aria-hidden="true">↗</span></a>
      {Object.entries(i?lodging:products).map(([key,[name]])=><Link key={key} aria-current={currentPage===key?"page":undefined} href={route(key)} onClick={close}>{name}</Link>)}
      {i===0&&<><Link href="/integraciones" onClick={close}>Integraciones</Link><Link href="/soluciones" onClick={close}>Todos los recorridos</Link></>}
     </div>
    </div>)}
    {links.slice(2,-1).map(item=>{
     // Let the browser retain fragments when moving between public pages.
     const Anchor=item.href.includes("#")?"a":Link
     return <Anchor key={item.label} href={item.href} aria-current={item.current?"page":undefined} onClick={close}>{item.label}</Anchor>
    })}
    <Link href="/login" className={s.mobileLogin} onClick={close}>Ingresar al PMS</Link>
   </nav>
   <Link href="/login" className={s.login} onClick={close}>Ingresar al PMS</Link>
   <Link href={demo.href} aria-current={demo.current?"page":undefined} className={s.demo} onClick={close}>{demo.label}</Link>
  </div>
 </header>
}
