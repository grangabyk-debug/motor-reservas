import Link from "next/link"
import {Arrow,Photo} from "./TourMedia"
import {faq,products,lodging,route} from "./tour.mjs"
import s from "./site.module.css"

export function StayList({except}){
 return <section className={s.tint} id="alojamientos"><div className={s.wrap}>
  <span className={s.eyebrow}>Por tipo de alojamiento</span><h2>¿Qué tipo de alojamiento gestionás?</h2>
  <div className={s.stays}>{Object.entries(lodging).filter(([key])=>key!==except).map(([key,[name]])=>
   <Link key={key} href={route(key)}><div><Photo name={key==="hoteles"?"lago":key} sizes="(max-width: 600px) 88vw, 28vw"/></div><h3>{name} <Arrow/></h3></Link>)}</div>
 </div></section>
}
export function ProductList(){
 return <div className={s.catalog}>{Object.entries(products).map(([key,[name,title]])=>
  <Link key={key} href={route(key)}><div><h3>{name}</h3><p>{title}</p></div><Arrow/></Link>)}</div>
}
export function Team(){
 return <section className={s.block} id="nosotros"><div className={s.split}>
  <div className={s.portraits}>{["Gabriel","Vanina"].map(name=><figure key={name}><img src={"/marketing/founder-"+name.toLowerCase()+"-color.webp"} width="240" height="300" alt={name} loading="lazy"/><figcaption>{name}</figcaption></figure>)}</div>
  <div className={s.copy}><span className={s.eyebrow}>Quiénes somos</span><h2>Somos Gabriel y Vanina</h2><p>Trabajamos en hotelería en Argentina. Conocemos ese momento en que llega una familia, suena el teléfono y todavía hay que confirmar si la habitación está lista.</p><p>Creamos Habitación Llena para que al cambiar de turno el equipo sepa dónde quedó cada reserva y pueda recibir a la gente con tiempo.</p>
  <Link href="/registro?asesoria=1" className={s.more}>Agendar una charla <Arrow/></Link></div></div></section>
}
export function Answers(){
 return <section id="preguntas" className={s.block}><div className={s.faq}>
  <div><span className={s.eyebrow}>Antes de empezar</span><h2>Preguntas frecuentes</h2><Link href="/registro?modo=contacto" className={s.more}>Hacer otra consulta <Arrow/></Link></div>
  <div>{faq.map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
 </div></section>
}
export function Closing(){
 return <section className={s.close} id="soporte"><div className={s.wrap}>
  <div><h2>Veamos tu caso en una demo</h2><p>Si ya usás el sistema, entrá al PMS y elegí Ayuda y soporte.</p></div>
  <div className={s.actions}><Link className={s.gold} href="/registro">Solicitar demo <Arrow/></Link><Link className={s.outline} href="/login">Ingresar al PMS</Link></div>
 </div></section>
}
