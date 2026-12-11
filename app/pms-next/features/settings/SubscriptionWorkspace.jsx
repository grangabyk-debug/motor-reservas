"use client"
import SubscriptionPanel from"./SubscriptionPanel"
import PmsIcon from"../../components/shell/PmsIcons"
import s from"./subscriptionWorkspace.module.css"

export default function SubscriptionWorkspace({propertyId,property,onNavigate,allowedViews=[]}){
 const support=allowedViews.includes("support")?()=>onNavigate("support"):null
 return <section className={s.page} data-subscription>
  {support?<header data-compact-controls className={s.header}>{support?<button type="button" onClick={support}><PmsIcon name="help" size={16}/> Ayuda con mi plan</button>:null}</header>:null}
  <SubscriptionPanel key={propertyId} propertyId={propertyId} onSupport={support}/>
 </section>
}
