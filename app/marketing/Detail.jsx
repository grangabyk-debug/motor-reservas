import Link from "next/link"
import MarketingHeader from "./MarketingHeader"
import MarketingFooter from "./MarketingFooter"
import {Photo,Arrow,Screen} from "./TourMedia"
import {Closing,StayList} from "./SiteParts"
import {examples,screens,products,lodging,route} from "./tour.mjs"
import s from "./site.module.css"

export function pageMeta(key){
 const [name,title,description]=products[key]||lodging[key]
 return {title:name+" | Habitación Llena",description,alternates:{canonical:"https://www.habitacionllena.com"+route(key)},openGraph:{title,description,type:"website",url:"https://www.habitacionllena.com"+route(key)}}
}
export default function Detail({slug}){
 const stay=!!lodging[slug],desk=slug==="recepcion"
 const [name,title,description,steps]=lodging[slug]||products[slug]
 return <main className={s.page}>
  <MarketingHeader currentPage={slug}/>
  <section className={s.cover} id={stay||desk?undefined:steps[0]}>
   <div className={s.split}>
    <div className={s.copy}>
     <Link className={s.eyebrow} href={stay?"/#alojamientos":"/soluciones"}>{stay?"Alojamientos":"Producto"} · {name}</Link>
     <h1>{title}</h1><p>{description}</p>
     <div className={s.actions}><Link href="/registro" className={s.gold}>Solicitar demo <Arrow/></Link>
      <a className={s.more} href="#pasos">Ver recorrido ↓</a></div>
    </div>
    {stay||desk?<div className={s.landscape}><Photo name={slug==="hoteles"?"lago":slug} priority/></div>:<Screen priority name={steps[0]}/>}
   </div>
  </section>
  <nav className={s.contents} aria-label="En esta página" id="pasos">
   {steps.map(k=><a key={k} href={"#"+k}>{screens[k][0]}</a>)}
   {desk&&<a href="#copia">Copia de turno</a>}
  </nav>
  {(stay||desk?steps:steps.slice(1)).map((id,i)=>
   <section className={s.step} key={id} id={id} data-flip={i%2===1}>
    <div className={s.split}>
     <div className={s.copy}><span className={s.eyebrow}>{screens[id][0]}</span>
      <h2>{screens[id][1]}</h2><p>{examples[slug]?.[steps.indexOf(id)]||screens[id][2]}</p>
      {desk&&<p>{({
       turno:"Si recibís el turno de la mañana, empezá por las salidas. Podés mostrar sólo las pendientes y consultar las notas de la reserva.",
       planning:"Si la familia llega antes de hora, buscá la unidad asignada y revisá si todavía hay huéspedes alojados.",
       reservas:"Revisá los datos de quienes llegan y completá la ficha de ingreso. En una reserva grupal podés gestionar el ingreso por habitación.",
       limpieza:"Si hay una reparación pendiente, consultá Mantenimiento antes de confirmar la entrega.",
       caja:"Antes del check-out, revisá si se descontó la seña y si quedan servicios por cobrar. Los movimientos del PMS son registros internos.",
       recepcion:"Antes del cambio de turno, verificá qué ingresos quedan y dejá las novedades en el libro de recepción."
      })[id]}</p>}
     </div><Screen name={id}/>
    </div>
   </section>)}
  {desk&&<section className={s.tint} id="copia"><div className={s.split}>
   <div className={s.copy}><span className={s.eyebrow}>Copia de turno</span><h2>Una copia para tener a mano</h2><p>Con conexión, entrá en Informes, elegí Recepción y descargá el PDF del día. Si se corta internet vas a poder consultarlo. Volvé a generarlo cuando cambien las reservas.</p>
   <p>Los nombres son opcionales. El PDF excluye importes, documentos y datos de contacto.</p></div><Screen name="copia"/></div></section>}
  {stay?<StayList except={slug}/>:<section className={s.next}><Link className={s.more} href="/soluciones">Todas las funciones <Arrow/></Link><Link href="/precios" className={s.navy}>Ver precios <Arrow/></Link></section>}
  <Closing/><MarketingFooter/>
 </main>
}
