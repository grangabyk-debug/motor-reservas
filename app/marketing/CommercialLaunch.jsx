"use client"
import {useEffect,useState} from "react"
import Link from "next/link"
import MarketingHeader from "./MarketingHeader"
import MarketingFooter from "./MarketingFooter"
import CommercialChat from "./CommercialChat"
import OliviaShowcase from "./OliviaShowcase"
import {initialPlanQuote,quoteEditHref,BASE_TIERS,formatMoney} from "./planQuote.mjs"
import {Hero,Explorer,Photo,Arrow} from "./TourMedia"
import {Team,Answers,StayList,Closing} from "./SiteParts"
import s from "./site.module.css"

export default function CommercialLaunch(){
 const [price,setPrice]=useState("/precios")
 useEffect(()=>{
  const p=new URLSearchParams(location.search),q=initialPlanQuote(p.get("habitaciones"),(p.get("extras")||"").split(","))
  if(q)setPrice(quoteEditHref(q))
 },[])
 return <main className={s.page} id="inicio">
  <a className={s.skip} href="#contenido">Ir al contenido</a>
  <MarketingHeader currentPage="home" pricingHref={price}/>
  <Hero price={price}/>
  <Explorer/>
  <section className={s.desk}><div className={s.split}>
   <div className={s.landscape}><Photo name="recepcion"/></div>
   <div className={s.copy}><span className={s.eyebrow}>Recepción · Recorrido en imágenes</span>
    <h2>¿Qué hay que resolver antes de entregar la llave?</h2>
    <p>Una familia llega temprano. Antes de recibirla, verificá si la habitación está limpia, cuánto dejó de seña y qué pidió para su estadía.</p>
    <Link className={s.gold} href="/producto/recepcion">Recorrer un turno <Arrow/></Link>
   </div>
  </div></section>
  <StayList/>
  <section className={s.block} id="plan"><div className={s.split}>
   <div className={s.copy}><span className={s.eyebrow}>Starter · El plan base</span><h2>Un plan según el tamaño de tu alojamiento</h2><p>Incluye reservas, recepción, tarifas, caja, limpieza, inventario, compras, mantenimiento, grupos e informes.</p><Link href="/integraciones" className={s.more}>Consultar integraciones <Arrow/></Link></div>
   <div className={s.price}><span>Hasta {BASE_TIERS[0][0]} habitaciones</span><strong>Desde <b>${formatMoney(BASE_TIERS[0][1])}</b> al mes</strong>
   <small>Pesos argentinos, antes de impuestos. Los módulos opcionales se cotizan por separado y requieren confirmación.</small><Link className={s.navy} href={price}>Calcular mi plan <Arrow/></Link></div>
  </div></section>
  <OliviaShowcase/>
  <Team/>
  <section className={s.tint} id="gestion"><div className={s.split}>
   <div className={s.copy}><span className={s.eyebrow}>Impulso Hotelero</span><h2>Sentémonos a mirar los números de tu hotel</h2><p>Revisamos con vos las tarifas, la ocupación y el seguimiento de consultas. Elegí entre diagnóstico, asesoría comercial y gerenciamiento remoto.</p><Link href="/impulso-hotelero" className={s.more}>Ver cómo trabajamos <Arrow/></Link></div>
   <div className={s.landscape}><Photo name="lago"/></div>
  </div></section>
  <Answers/><Closing/>
  <MarketingFooter/><CommercialChat/>
 </main>
}
