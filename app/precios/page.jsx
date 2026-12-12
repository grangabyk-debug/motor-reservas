import Link from "next/link"
import PlanBuilder from "../marketing/PlanBuilder"
import CommercialChat from "../marketing/CommercialChat"
import MarketingHeader from "../marketing/MarketingHeader"
import s from "../marketing/plan-builder.module.css"
export const metadata={title:"Precios y módulos | Habitación Llena",description:"Armá tu plan hotelero según tus habitaciones y los módulos que necesitás."}
export default function PricingPage(){return <main className={s.pricingShell}><MarketingHeader currentPage="precios"/><PlanBuilder/><footer className={s.pricingFooter}><Link href="/">Inicio</Link> · <Link href="/privacidad">Privacidad</Link> · <Link href="/terminos">Términos</Link></footer><CommercialChat/></main>}
