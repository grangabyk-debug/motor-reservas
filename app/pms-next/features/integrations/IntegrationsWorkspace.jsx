"use client"

import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import AgentDesk from "../messages/AgentDesk"
import Directory from "../../../integraciones/Directory"
import ApiAccessPanel from"./ApiAccessPanel"
import ArcaConnectionPanel from"./ArcaConnectionPanel"
import s from"./integrations.module.css"

const SECTIONS={
  apps:{eyebrow:"INTEGRACIONES",title:"Integraciones",description:"Explorá los servicios incluidos con cada producto y consultá los requisitos para conectarlos."},
  api:{eyebrow:"INTEGRACIONES",title:"REST API",description:"Claves, permisos, rate limit, auditoría y documentación para integraciones propias y partners autorizados."},
  messages:{eyebrow:"INTEGRACIONES",title:"Mensajería",description:"Canales para centralizar conversaciones de huéspedes y automatizaciones."},
  payments:{eyebrow:"INTEGRACIONES",title:"Pagos",description:"Pasarelas de cobro online conectadas al motor y a la caja del hotel."},
}

export default function IntegrationsWorkspace({propertyId,property,section="apps",modules,allowedViews,onNavigate}){
  const meta=SECTIONS[section]||SECTIONS.apps,[payment,setPayment]=useState(null),[loading,setLoading]=useState(section==="payments"),[apiAllowed,setApiAllowed]=useState(null)
  useEffect(()=>{let alive=true;if(section!=="payments"){setLoading(false);return}setLoading(true);supabase.from("hotel_payment_connections").select("provider,status,live_mode,updated_at").eq("property_id",propertyId).maybeSingle().then(({data})=>{if(alive){setPayment(data||null);setLoading(false)}}).catch(()=>alive&&setLoading(false));return()=>{alive=false}},[propertyId,section])
  useEffect(()=>{let alive=true;if(section!=="api"||!propertyId){setApiAllowed(null);return}supabase.rpc("hl_can_property_action",{p_property_id:propertyId,p_action:"api.manage_keys"}).then(({data,error})=>{if(alive)setApiAllowed(!error&&data===true)}).catch(()=>alive&&setApiAllowed(false));return()=>{alive=false}},[propertyId,section])
  if(section==="messages")return <AgentDesk key={propertyId} {...{propertyId,property,onNavigate}}/>
  if(section==="api")return <section className={s.catalogPage}><header className={s.catalogHeader}><div><small>{meta.eyebrow}</small><h1>{meta.title}</h1><p>{meta.description}</p></div><span className={s.connectedCount}>API v1</span></header>{apiAllowed===null?<div className={s.paymentCard}><h2>Validando acceso</h2></div>:apiAllowed?<ApiAccessPanel propertyId={propertyId}/>:<div className={s.paymentGrid}><article className={s.paymentCard}><div className={s.cardHead}><span className={s.appMark}>API</span><span className={s.statusChip}>Sólo lectura</span></div><h2>Acceso restringido</h2><span className={s.category}>Permisos</span><p>Un Propietario o Gerencia puede habilitar esta acción desde Configuración → Roles y permisos.</p></article></div>}</section>
  return <section className={s.catalogPage}>
    <header className={s.catalogHeader}><div><small>{meta.eyebrow}</small><h1>{meta.title}</h1><p>{meta.description}</p></div><span className={s.connectedCount}>{section==="payments"&&payment?.status==="connected"?"1 conectado":section==="apps"?"Incluido en Starter":"Configuración simple"}</span></header>
    {section==="apps"?<Directory modules={modules} views={allowedViews} onNavigate={onNavigate} fiscal={<ArcaConnectionPanel propertyId={propertyId}/>}/>:<PaymentsPanel payment={payment} loading={loading} onNavigate={onNavigate}/>}
  </section>
}


function PaymentsPanel({payment,loading,onNavigate}){const connected=payment?.status==="connected";return <div className={s.paymentGrid}><article className={s.paymentCard} data-connected={connected}><div className={s.cardHead}><span className={s.appMark} data-brand="mercadopago">MP</span><span className={s.statusChip} data-status={connected?"connected":"available"}>{loading?"Consultando":connected?"Conectado":"Pendiente"}</span></div><h2>Mercado Pago</h2><span className={s.category}>Pagos online</span><p>{connected?`La cuenta está conectada${payment?.live_mode?" en modo real":""}. El motor puede usarla según las reglas configuradas.`:"Conectalo desde Sitio web para habilitar seña o pago total online sin salir del flujo de reservas."}</p><button type="button" onClick={()=>onNavigate?.("website")}>{connected?"Administrar en Sitio web":"Configurar en Sitio web"}</button></article></div>}
