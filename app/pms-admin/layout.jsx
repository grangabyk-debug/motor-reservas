"use client"

import{useEffect,useState}from"react"
import{usePathname}from"next/navigation"
import{supabase}from"../../lib/supabase"
import{platformAdminAccess}from"../../lib/platformAdminAccess.mjs"
import"./admin-glass.css"

function Icon({name}){const p={width:18,height:18,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:"1.9",strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":true};return name==="back"?<svg {...p}><path d="M19 12H5M10 7l-5 5 5 5"/></svg>:<svg {...p}><path d="M12 5v14M5 12h14"/></svg>}

export default function PlatformAdminLayout({children}){
  const path=usePathname(),creating=path==="/pms-admin/nuevo"
  const [check,setCheck]=useState(null)
  const [revision,setRevision]=useState(0)
  useEffect(()=>{
    let alive=true
    const login="/login?next="+encodeURIComponent(creating?"/pms-admin/nuevo":"/pms-admin")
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
  if(status!=="allowed")return <main style={{minHeight:"100vh",display:"grid",placeItems:"center",background:"#f5f6fa",padding:24}}><section style={{background:"#fff",border:"1px solid #e4e2ec",borderRadius:18,padding:28,maxWidth:460,width:"100%",boxSizing:"border-box"}} role="status"><h1 style={{marginTop:0,fontSize:22}}>{status==="denied"?"Acceso restringido":"Verificando acceso"}</h1><p>{status==="denied"?"Este panel es exclusivo de administradores autorizados. No se cargaron datos de clientes.":"Estamos comprobando los permisos de tu cuenta."}</p>{status==="denied"&&<a href="/pms-next">Volver al PMS</a>}</section></main>
  return <div className="hl-admin-shell"><aside className="hl-admin-nav" aria-label="Administración central"><a className="hl-admin-brand" href="/pms-admin"><b>HL</b><span>Habitación Llena<small>Administración central</small></span></a><nav><a href="/pms-admin#resumen">Resumen general</a><small>CLIENTES Y NEGOCIO</small><a href="/pms-admin#clientes">Clientes y suscripciones</a><a href="/pms-admin/nuevo" aria-current={creating?"page":undefined}>Nuevo cliente</a><a href="/pms-admin#soporte">Soporte y consultas</a><small>PLATAFORMA Y DESARROLLO</small><a href="/pms-admin#interno">Entornos internos</a><a href="/pms-admin#modulos">Catálogo de módulos</a><a href="/pms-admin#auditoria">Auditoría interna</a></nav><a className="hl-admin-return" href="/pms-next"><Icon name="back"/> Abrir PMS</a><button type="button" className="hl-admin-signout" onClick={async()=>{const {error}=await supabase.auth.signOut();if(error){setRevision(x=>x+1);return}location.replace("/login")}}>Cerrar sesión</button></aside><div className="hl-admin-content">{children}</div></div>
}
