"use client"

import{useEffect,useState}from"react"
import{usePathname}from"next/navigation"
import{supabase}from"../../lib/supabase"
import{platformAdminAccess}from"../../lib/platformAdminAccess.mjs"
import useAdminSection,{ADMIN_SECTIONS}from"./useAdminSection"
import{CommercialRequestContext,useCommercialRequestMonitor}from"./CommercialRequestInbox"
import{AdminClock}from"./AdminWorkTools"
import PrivateAdminTools from"./PrivateAdminTools"
import{AdminTeamProvider,AdminIdentity}from"./AdminTeam"
import CustomerChatDock from"./CustomerChatDock"
import{useAdminPrioritySound}from"./useAdminPrioritySound"
import{adminPriorityCount}from"./adminAlertPolicy.mjs"
import"./admin-glass.css"
import"./admin-design.css"

function Icon({name}){const p={width:19,height:19,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:"1.7",strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":true};const shapes={billing:<><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/></>,grid:<><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,users:<><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M17 14a5 5 0 0 1 4 5"/></>,message:<path d="M4 4h16v13H9l-5 4V4Z M8 9h8M8 13h5"/>,hotel:<path d="M3 21V7l9-4v18M12 10h9v11M2 21h20M7 9h1M7 13h1M7 17h1M16 14h2M16 18h2"/>,layers:<path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/>,history:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/></>,back:<path d="M19 12H5M10 7l-5 5 5 5"/>,plus:<path d="M12 5v14M5 12h14"/>,lock:<><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></>,logout:<path d="M9 4H4v16h5M10 12h11m-4-4 4 4-4 4"/>};return <svg {...p}>{shapes[name]}</svg>}

export default function PlatformAdminLayout({children}){
  const path=usePathname(),creating=path==="/pms-admin/nuevo",section=useAdminSection()
  const[mobileOpen,setMobileOpen]=useState(false),[collapsed,setCollapsed]=useState(false)
  useEffect(()=>{try{const saved=localStorage.getItem("hl:admin-nav-expanded");if(window.innerWidth>=761)setCollapsed(saved==="0"||window.innerWidth<1100&&saved!=="1")}catch{}},[])
  function toggleNav(){setCollapsed(v=>{try{localStorage.setItem("hl:admin-nav-expanded",v?"1":"0")}catch{}return !v})}
  useEffect(()=>setMobileOpen(false),[path,section])
  const [check,setCheck]=useState(null)
  const [revision,setRevision]=useState(0)
  useEffect(()=>{
    let alive=true
    const login="/login?next="+encodeURIComponent(location.pathname+location.search+location.hash)
    platformAdminAccess(supabase).then(status=>{
      if(!alive)return
      setCheck({path,revision,status})
      if(status==="login")location.replace(login)
    })
    let subscription
    try{
      subscription=supabase.auth.onAuthStateChange((event)=>{
        if(event==="SIGNED_OUT"){setCheck(null);location.replace(login)}
        if(event==="USER_UPDATED"){setCheck(null);setRevision(x=>x+1)}
      }).data.subscription
    }catch{}
    return()=>{alive=false;subscription?.unsubscribe()}
  },[path,creating,revision])
  const status=check?.path===path&&check?.revision===revision?check.status:"checking"
  const inbox=useCommercialRequestMonitor(status==="allowed")
  const priorityCount=adminPriorityCount(inbox.newCount,inbox.support.urgent)
  useAdminPrioritySound({enabled:status==="allowed",pending:priorityCount,notice:inbox.notice,urgentNotice:inbox.supportNotice?.priority?inbox.supportNotice:null})
  if(status!=="allowed")return <main style={{minHeight:"100vh",display:"grid",placeItems:"center",background:"#f5f6fa",padding:24}}><section style={{background:"#fff",border:"1px solid #e4e2ec",borderRadius:18,padding:28,maxWidth:460,width:"100%",boxSizing:"border-box"}} role="status"><h1 style={{marginTop:0,fontSize:22}}>{status==="denied"?"Acceso restringido":"Verificando acceso"}</h1><p>{status==="denied"?"Este panel es exclusivo de administradores autorizados. No se cargaron datos de clientes.":"Estamos comprobando los permisos de tu cuenta."}</p>{status==="denied"&&<a href="/pms-next">Volver al PMS</a>}</section></main>
  const supportCount=inbox.support.pending,alertCount=inbox.newCount+supportCount
  const navLink=item=><a key={item.id} href={"/pms-admin#"+item.id} title={item.label} aria-label={item.label} aria-current={!creating&&path==="/pms-admin"&&section===item.id?"page":undefined} onClick={()=>setMobileOpen(false)}><Icon name={item.icon}/><span>{item.label}</span>{item.id==="soporte"&&supportCount>0&&<span className="hl-admin-support-count" aria-label={supportCount+" pendientes de respuesta"}>{supportCount>99?"99+":supportCount}</span>}</a>;
  return <CommercialRequestContext.Provider value={inbox}><AdminTeamProvider><div className="hl-admin-shell" data-nav-collapsed={collapsed}><aside data-internal-tools-sidebar="" className="hl-admin-nav" aria-label="Administración central"><div className="hl-admin-brand-row"><a className="hl-admin-brand" href="/pms-admin"><b>HL</b><span>Habitación Llena<small>Administración central</small></span></a><button className="hl-admin-mobile-toggle" type="button" aria-expanded={mobileOpen} aria-label="Menú de administración" onClick={()=>setMobileOpen(v=>!v)}>{mobileOpen?"Cerrar":"Menú"}</button></div><button type="button" className="hl-admin-nav-toggle" aria-label={collapsed?"Expandir menú lateral":"Compactar menú lateral"} title={collapsed?"Expandir menú lateral":"Compactar menú lateral"} aria-expanded={!collapsed} onClick={toggleNav}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={collapsed?"m9 6 6 6-6 6":"m15 6-6 6 6 6"}/></svg></button><div className={"hl-admin-nav-body"+(mobileOpen?" is-open":"")}><nav aria-label="Secciones administrativas">{navLink(ADMIN_SECTIONS[0])}<small>NEGOCIO</small><a href="/pms-admin/solicitudes" title="Solicitudes comerciales" aria-label="Solicitudes comerciales" aria-current={path==="/pms-admin/solicitudes"?"page":undefined}><Icon name="message"/><span>Solicitudes comerciales</span>{inbox.newCount>0&&<span className="hl-admin-request-count" aria-label={inbox.newCount+" nuevas"}>{inbox.newCount>99?"99+":inbox.newCount}</span>}</a>{navLink(ADMIN_SECTIONS[1])}<a href="/pms-admin/facturacion" title="Facturación y cobros" aria-label="Facturación y cobros" aria-current={path==="/pms-admin/facturacion"?"page":undefined}><Icon name="billing"/><span>Facturación y cobros</span></a><a href="/pms-admin/nuevo" title="Nuevo cliente" aria-label="Nuevo cliente" aria-current={creating?"page":undefined}><Icon name="plus"/><span>Nuevo cliente</span></a>{navLink(ADMIN_SECTIONS[2])}<small>PLATAFORMA</small><a href="/pms-admin/correos" title="Centro de correos" aria-label="Centro de correos" aria-current={path==="/pms-admin/correos"?"page":undefined}><Icon name="message"/><span>Centro de correos</span></a>{ADMIN_SECTIONS.slice(3).map(navLink)}</nav><div className="hl-admin-nav-bottom"><a className="hl-admin-return" href="/pms-next?view=dashboard" title="Volver al Dashboard" aria-label="Volver al Dashboard"><Icon name="back"/><span>Volver al Dashboard</span></a><button type="button" title="Cerrar sesión" aria-label="Cerrar sesión" className="hl-admin-signout" onClick={async()=>{const {error}=await supabase.auth.signOut();if(error){setRevision(x=>x+1);return}location.replace("/login")}}><Icon name="logout"/><span>Cerrar sesión</span></button></div></div></aside><div className="hl-admin-content"><div className="hl-admin-topbar"><div className="hl-admin-top-left"><span className="hl-admin-breadcrumb">Espacio de administración <span className="hl-admin-top-separator">/</span> <b>{creating?"Nuevo cliente":path==="/pms-admin/solicitudes"?"Solicitudes comerciales":path==="/pms-admin/correos"?"Centro de correos":path==="/pms-admin/facturacion"?"Facturación y cobros":ADMIN_SECTIONS.find(x=>x.id===section)?.label}</b></span></div><div className="hl-admin-top-actions"><AdminClock/><a className="hl-admin-dashboard-return" href="/pms-next?view=dashboard"><Icon name="hotel"/> <span>Volver al Dashboard</span></a><PrivateAdminTools/><a href={inbox.support.urgent?"/pms-admin#soporte":inbox.newCount?"/pms-admin/solicitudes?tab=solicitudes":supportCount?"/pms-admin#soporte":"/pms-admin/solicitudes?tab=solicitudes"} className={"hl-admin-request-bell"+(supportCount?" has-support":alertCount?" has-new":"")+(priorityCount?" is-priority":"")} aria-label={supportCount+" consultas de soporte pendientes y "+inbox.newCount+" solicitudes comerciales nuevas"} title={supportCount+" consultas pendientes · "+inbox.newCount+" solicitudes nuevas"}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/></svg>{alertCount>0&&<span>{alertCount>99?"99+":alertCount}</span>}</a><AdminIdentity/></div><a className="hl-admin-mobile-return" href="/pms-next?view=dashboard"><Icon name="back"/> Volver al Dashboard</a></div>{children}<CustomerChatDock/>{inbox.supportNotice&&<aside className="hl-admin-request-toast hl-admin-support-toast" role="alert"><span className="hl-admin-toast-icon"><Icon name="message"/></span><div><b>{inbox.supportNotice.title}</b><p>{inbox.supportNotice.message}</p><a href="/pms-admin#soporte" onClick={inbox.dismissSupport}>Ver soporte completo ›</a></div><button type="button" onClick={inbox.dismissSupport} aria-label="Descartar aviso de soporte">×</button></aside>}{inbox.notice&&!inbox.supportNotice&&<aside className="hl-admin-request-toast" role="status"><span className="hl-admin-toast-icon"><Icon name="message"/></span><div><b>{inbox.notice.title}</b><p>{inbox.notice.message}</p><a href="/pms-admin/solicitudes?tab=solicitudes" onClick={inbox.dismiss}>Ver solicitudes ›</a></div><button type="button" onClick={inbox.dismiss} aria-label="Descartar aviso">×</button></aside>}</div></div></AdminTeamProvider></CommercialRequestContext.Provider>
}
