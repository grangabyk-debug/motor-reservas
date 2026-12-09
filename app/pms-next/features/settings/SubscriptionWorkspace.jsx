"use client"

import SubscriptionPanel from"./SubscriptionPanel"
import s from"./subscriptionWorkspace.module.css"

function Shield(){return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3 5 6v5c0 5 3.2 8.3 7 10 3.8-1.7 7-5 7-10V6z"/><path d="m9 12 2 2 4-4"/></svg>}
const polish=`[data-subscription] section[class*="paymentMethod"] button{display:none!important}[data-subscription] button svg,[data-subscription] li svg,[data-subscription] footer b svg{vertical-align:middle;flex:0 0 auto}[data-subscription] li,[data-subscription] footer b,[data-subscription] button{gap:7px}[data-subscription]>div>section:first-of-type>button{color:#26347a!important;-webkit-text-fill-color:#26347a!important}`

const futureModules=[["Channel Manager","Sincronización de canales externos"],["Motor de reservas","Venta directa desde la web"],["Facturación electrónica","Integración fiscal"],["Revenue Management","Análisis comercial y tarifas"],["Inteligencia hotelera","Indicadores avanzados"],["Mantenimiento e inventario","Órdenes de trabajo e insumos"]];
export default function SubscriptionWorkspace({propertyId,property}){
  return <section className={s.page} data-subscription><style>{polish}</style><header className={s.header}><div><small>MI SUSCRIPCIÓN</small><h1>Plan, módulos y facturación</h1></div><span className={s.secure}><Shield/> Gestión protegida</span></header><SubscriptionPanel propertyId={propertyId} property={property}/><section style={{marginTop:20,padding:18,border:"1px solid var(--line)",borderRadius:12,background:"var(--panelSolid)"}}><h2>Próximas ampliaciones</h2><p style={{color:"var(--muted)"}}>Módulos en preparación. No se activan ni generan cargos desde esta pantalla.</p><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,220px),1fr))",gap:12}}>{futureModules.map(([name,desc])=><article key={name} style={{padding:14,border:"1px solid var(--line)",borderRadius:8}}><b>{name}</b><p>{desc}</p><small>En preparación</small></article>)}</div><p>Para consultar disponibilidad y condiciones, contactanos desde Ayuda y soporte.</p><a href="/pms-next?view=support">Consultar por un módulo</a></section></section>
}
