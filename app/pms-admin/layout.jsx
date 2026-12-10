"use client"

import{useEffect,useState}from"react"
import{usePathname}from"next/navigation"
import{supabase}from"../../lib/supabase"
import{platformAdminAccess}from"../../lib/platformAdminAccess.mjs"
import useAdminSection,{ADMIN_SECTIONS}from"./useAdminSection"
import{CommercialRequestContext,useCommercialRequestMonitor}from"./CommercialRequestInbox"
import AdminWorkTools,{AdminClock}from"./AdminWorkTools"
import{AdminTeamProvider,AdminIdentity}from"./AdminTeam"
import"./admin-glass.css"

function Icon({name}){const p={width:19,height:19,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:"1.7",strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":true};const shapes={grid:<><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,users:<><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M17 14a5 5 0 0 1 4 5"/></>,message:<path d="M4 4h16v13H9l-5 4V4Z M8 9h8M8 13h5"/>,hotel:<path d="M3 21V7l9-4v18M12 10h9v11M2 21h20M7 9h1M7 13h1M7 17h1M16 14h2M16 18h2"/>,layers:<path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/>,history:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/></>,back:<path d="M19 12H5M10 7l-5 5 5 5"/>,plus:<path d="M12 5v14M5 12h14"/>,lock:<><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></>,logout:<path d="M9 4H4v16h5M10 12h11m-4-4 4 4-4 4"/>};return <svg {...p}>{shapes[name]}</svg>}

export default function PlatformAdminLayout({children}){
  const path=usePathname(),creating=path==="/pms-admin/nuevo",section=useAdminSection()
  const[mobileOpen,setMobileOpen]=useState(false)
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
  if(status!=="allowed")return <main style={{minHeight:"100vh",display:"grid",placeItems:"center",background:"#f5f6fa",padding:24}}><section style={{background:"#fff",border:"1px solid #e4e2ec",borderRadius:18,padding:28,maxWidth:460,width:"100%",boxSizing:"border-box"}} role="status"><h1 style={{marginTop:0,fontSize:22}}>{status==="denied"?"Acceso restringido":"Verificando acceso"}</h1><p>{status==="denied"?"Este panel es exclusivo de administradores autorizados. No se cargaron datos de clientes.":"Estamos comprobando los permisos de tu cuenta."}</p>{status==="denied"&&<a href="/pms-next">Volver al PMS</a>}</section></main>
  const supportCount=inbox.support.pending,alertCount=inbox.newCount+supportCount
  const navLink=item=><a key={item.id} href={"/pms-admin#"+item.id} aria-current={!creating&&path==="/pms-admin"&&section===item.id?"page":undefined} onClick={()=>setMobileOpen(false)}><Icon name={item.icon}/><span>{item.label}</span>{item.id==="soporte"&&supportCount>0&&<span className="hl-admin-support-count" aria-label={supportCount+" pendientes de respuesta"}>{supportCount>99?"99+":supportCount}</span>}</a>;
  return <CommercialRequestContext.Provider value={inbox}><AdminTeamProvider><div className="hl-admin-shell"><aside className="hl-admin-nav" aria-label="Administración central"><div className="hl-admin-brand-row"><a className="hl-admin-brand" href="/pms-admin"><b>HL</b><span>Habitación Llena<small>Administración central</small></span></a><button className="hl-admin-mobile-toggle" type="button" aria-expanded={mobileOpen} aria-label="Menú de administración" onClick={()=>setMobileOpen(v=>!v)}>{mobileOpen?"Cerrar":"Menú"}</button></div><div className={"hl-admin-nav-body"+(mobileOpen?" is-open":"")}><nav aria-label="Secciones administrativas">{navLink(ADMIN_SECTIONS[0])}<small>NEGOCIO</small><a href="/pms-admin/solicitudes" aria-current={path==="/pms-admin/solicitudes"?"page":undefined}><Icon name="message"/><span>Solicitudes comerciales</span>{inbox.newCount>0&&<span className="hl-admin-request-count" aria-label={inbox.newCount+" nuevas"}>{inbox.newCount>99?"99+":inbox.newCount}</span>}</a>{navLink(ADMIN_SECTIONS[1])}<a href="/pms-admin/nuevo" aria-current={creating?"page":undefined}><Icon name="plus"/>Nuevo cliente</a>{navLink(ADMIN_SECTIONS[2])}<small>PLATAFORMA</small>{ADMIN_SECTIONS.slice(3).map(navLink)}</nav><div className="hl-admin-nav-bottom"><a className="hl-admin-return" href="/pms-next"><Icon name="back"/> Abrir PMS</a><button type="button" className="hl-admin-signout" onClick={async()=>{const {error}=await supabase.auth.signOut();if(error){setRevision(x=>x+1);return}location.replace("/login")}}><Icon name="logout"/> Cerrar sesión</button></div></div></aside><div className="hl-admin-content"><div className="hl-admin-topbar"><span>Espacio de administración <span className="hl-admin-top-separator">/</span> <b>{creating?"Nuevo cliente":path==="/pms-admin/solicitudes"?"Solicitudes comerciales":ADMIN_SECTIONS.find(x=>x.id===section)?.label}</b></span><div className="hl-admin-top-actions"><AdminClock/><AdminWorkTools/><a href={supportCount?"/pms-admin#soporte":"/pms-admin/solicitudes"} className={"hl-admin-request-bell"+(supportCount?" has-support":alertCount?" has-new":"")} aria-label={supportCount+" consultas de soporte pendientes y "+inbox.newCount+" solicitudes comerciales nuevas"} title={supportCount+" consultas pendientes · "+inbox.newCount+" solicitudes nuevas"}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/></svg>{alertCount>0&&<span>{alertCount>99?"99+":alertCount}</span>}</a><AdminIdentity/></div><a className="hl-admin-mobile-return" href="/pms-next"><Icon name="back"/> Abrir PMS</a></div>{children}{inbox.supportNotice&&<aside className="hl-admin-request-toast hl-admin-support-toast" role="alert"><span className="hl-admin-toast-icon"><Icon name="message"/></span><div><b>{inbox.supportNotice.title}</b><p>{inbox.supportNotice.message}</p><a href="/pms-admin#soporte" onClick={inbox.dismissSupport}>Responder consulta ›</a></div><button type="button" onClick={inbox.dismissSupport} aria-label="Descartar aviso de soporte">×</button></aside>}{inbox.notice&&!inbox.supportNotice&&<aside className="hl-admin-request-toast" role="status"><span className="hl-admin-toast-icon"><Icon name="message"/></span><div><b>{inbox.notice.title}</b><p>{inbox.notice.message}</p><a href="/pms-admin/solicitudes" onClick={inbox.dismiss}>Ver solicitudes ›</a></div><button type="button" onClick={inbox.dismiss} aria-label="Descartar aviso">×</button></aside>}</div></div></AdminTeamProvider></CommercialRequestContext.Provider>
}
