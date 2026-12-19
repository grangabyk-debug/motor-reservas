import Link from "next/link"
import CommercialChat from "../marketing/CommercialChat"
import MarketingHeader from "../marketing/MarketingHeader"
import MarketingFooter from "../marketing/MarketingFooter"
import ImpulseCalculator from "./ImpulseCalculator"
import {IMPULSE_SERVICES,impulseHref} from "../marketing/impulseOffer.mjs"
import {Arrow,Photo,Screen} from "../marketing/TourMedia"
import {Team} from "../marketing/SiteParts"
import s from "../marketing/site.module.css"

export const metadata={title:"Impulso Hotelero | Asesoría y gerenciamiento remoto",description:"Revisá con el equipo de Habitación Llena tus tarifas, la ocupación y el seguimiento de consultas. Elegí un diagnóstico, una asesoría o gerenciamiento remoto.",alternates:{canonical:"https://www.habitacionllena.com/impulso-hotelero"}}

export default function ImpulsePage(){
 return <main className={s.page}>
  <MarketingHeader currentPage="impulso"/>
  <section className={s.cover}><div className={s.split}>
   <div className={s.copy}><span className={s.eyebrow}>Impulso Hotelero</span>
    <h1>¿En qué fechas te cuesta llenar el hotel?</h1>
    <p>Revisamos con vos las consultas, las tarifas y las reservas que ya entraron. A partir de esos datos, elegimos qué fechas trabajar y cómo hacer el seguimiento.</p>
    <div className={s.actions}><Link href={impulseHref("diagnostico",true)} className={s.gold}>Pedir una reunión <Arrow/></Link><a href="#modalidades" className={s.more}>Ver modalidades ↓</a></div>
   </div>
   <div className={s.landscape}><Photo name="hosterias" priority/></div>
  </div></section>
  <section id="modalidades" className={s.block}><div className={s.wrap}>
   <span className={s.eyebrow}>Asesoría para alojamientos</span><h2>Cómo podemos trabajar juntos</h2>
   <div className={s.serviceList}>{IMPULSE_SERVICES.map(({id,name,description})=><article key={id}>
    <h3>{name}</h3><p>{description}</p><Link className={s.more} href={impulseHref(id)} aria-label={"Consultar por "+name}>Consultar <Arrow/></Link>
   </article>)}</div>
   <p>El servicio se acuerda por separado del PMS. Podés consultar aunque uses otro sistema.</p>
  </div></section>
  <section id="gerenciamiento" className={s.tint}><div className={s.split}>
   <div className={s.copy}><span className={s.eyebrow}>Gerenciamiento remoto</span>
    <h2>Un seguimiento con el equipo de tu hotel</h2>
    <p>Si quedan habitaciones libres para el fin de semana, revisamos las tarifas publicadas y las consultas pendientes. Definimos quién responde, qué propuesta ofrecer y cuándo volver a evaluar el resultado.</p>
    <p>En cada reunión retomamos los acuerdos anteriores y revisamos los cambios en la ocupación.</p>
    <Link href={impulseHref("gerenciamiento",true)} className={s.navy}>Coordinar una charla <Arrow/></Link>
   </div>
   <Screen name="informes"/>
  </div></section>
  <ImpulseCalculator/>
  <Team/>
  <section className={s.close}><div className={s.wrap}><div><h2>Contanos cómo viene tu temporada</h2><p>Definimos juntos el alcance y el costo antes de empezar.</p></div>
   <Link href={impulseHref("asesoria")} className={s.gold}>Consultar por asesoría <Arrow/></Link></div></section>
  <MarketingFooter/><CommercialChat/>
 </main>
}
