"use client"
import SubscriptionPanel from"./SubscriptionPanel"
import PmsIcon from"../../components/shell/PmsIcons"
import s from"./subscriptionWorkspace.module.css"

export default function SubscriptionWorkspace({propertyId,property,onNavigate,allowedViews=[]}){
 const support=allowedViews.includes("support")?()=>onNavigate("support"):null
 return <section className={s.page} data-subscription>
  <header className={s.header}><div><h1>Mi suscripción</h1><span>{property?.name||"Propiedad activa"} · Plan y servicios de Habitación Llena</span></div>{support?<button type="button" onClick={support}><PmsIcon name="help" size={16}/> Ayuda con mi plan</button>:null}</header>
  <SubscriptionPanel key={propertyId} propertyId={propertyId} onSupport={support}/>
 </section>
}
