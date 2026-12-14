"use client"
import SubscriptionPanel from"./SubscriptionPanel"
import s from"./subscriptionWorkspace.module.css"

export default function SubscriptionWorkspace({propertyId,property,onNavigate,allowedViews=[]}){
 const support=allowedViews.includes("support")?()=>onNavigate("support"):null
 return <section className={s.page} data-subscription>
  <SubscriptionPanel key={propertyId} propertyId={propertyId} onSupport={support}/>
 </section>
}
