import Link from "next/link"
import PlanBuilder from "../marketing/PlanBuilder"
import CommercialChat from "../marketing/CommercialChat"
import s from "../marketing/plan-builder.module.css"
export const metadata={title:"Precios y módulos | Habitación Llena",description:"Armá tu plan hotelero según tus habitaciones y los módulos que necesitás."}
export default function PricingPage(){return <main className={s.pricingShell}><header className={s.pricingHeader}><Link href="/" className={s.pricingBrand}><img src="/logo-habitacion-llena.png" width="39" height="39" alt=""/>Habitación Llena</Link><nav className={s.pricingLinks} aria-label="Navegación principal"><Link href="/">Inicio</Link><Link href="/#funciones">Producto</Link><Link href="/precios" aria-current="page">Precios</Link><Link href="/impulso-hotelero">Impulso Hotelero</Link><Link href="/login">Ingresar al PMS</Link></nav></header><PlanBuilder/><footer className={s.pricingFooter}><Link href="/">Inicio</Link> · <Link href="/privacidad">Privacidad</Link> · <Link href="/terminos">Términos</Link></footer><CommercialChat/></main>}
