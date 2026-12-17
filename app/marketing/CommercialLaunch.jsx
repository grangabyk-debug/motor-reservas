"use client"
import {useState,useRef,useEffect} from "react"
import Link from "next/link"
import s from "./commercial-launch.module.css"
import OliviaShowcase from "./OliviaShowcase"
import CommercialChat from "./CommercialChat"
import MarketingHeader from "./MarketingHeader"
import MarketingFooter from "./MarketingFooter"
import {ADDONS,initialPlanQuote,quoteEditHref,BASE_TIERS,formatMoney} from "./planQuote.mjs"

const media="/marketing/"
const photo=(id,w)=>typeof id==="string"?`https://images.unsplash.com/photo-${id}?auto=format&fit=crop&q=78&w=${w}`:"https://images.pexels.com/photos/"+id+"/pexels-photo-"+id+".jpeg?auto=compress&cs=tinysrgb&w="+w
const views=[
 ["Informes","Entendé cómo está tu hotel.","Consultá ocupación reservada, ADR y RevPAR estimados e informes de la operación.", "reports-demo-v3"],
 ["Planning","Toda la ocupación, a la vista.","Abrí reservas, consultá su resumen, extendé estadías y movelas a otra habitación disponible directamente desde el calendario.", "planning-demo-v3"],
 ["Reservas","Cada estadía, bien registrada.","Administrá reservas individuales y grupales, fechas, huéspedes y saldos.", "reservations-demo-v3"],
 ["Recepción","Recibí y despedí a tus huéspedes.","Consultá las llegadas y salidas y coordiná los movimientos de recepción.", "reception-demo-v3"],
 ["Caja y finanzas","La caja de cada turno.","Registrá pagos, gastos y movimientos; consultá los folios de las reservas.", "finance-demo-v3"],
 ["Housekeeping","Las habitaciones, listas a tiempo.","El equipo de limpieza y recepción comparten el estado de cada habitación.", "housekeeping-demo-v3"],
 ["Tarifas","Precios y disponibilidad.","Organizá las tarifas por fecha y consultá la disponibilidad de tu alojamiento.", "rates-demo-v3"]
]
const questions=[
 ["¿Qué incluye el plan Base?","Además de reservas, recepción, caja, limpieza e informes, incluye mantenimiento, inventario y compras, grupos y eventos, tareas y conversaciones del portal."],
 ["¿El motor de reservas requiere contratar el sitio web?","El motor tiene su propio enlace y se contrata por separado del sitio. Con el plan Base podés seguir registrando reservas manualmente."],
 ["¿Para qué tipo de alojamientos es?","Para hoteles independientes, hosterías, posadas y otros alojamientos. El precio se calcula según la cantidad de habitaciones: hasta 30 con tarifa orientativa y más de 30 a medida."],
 ["¿Tengo que instalar un programa?","No. El PMS funciona desde un navegador con conexión a internet. Cada integrante del equipo puede ingresar con su propia cuenta y sus permisos."],
 ["¿Puedo gestionar más de una habitación en una reserva?","Sí. Podés registrar hasta cinco habitaciones en una reserva, organizar los ingresos y las salidas por habitación y llevar el seguimiento de sus cobros."],
 ["¿Cómo puedo conocer el PMS?","Solicitá una demo personalizada. Nuestro equipo te contactará para mostrarte las funciones y conversar sobre las condiciones de contratación."],
 ["¿Incluye sincronización con Booking o facturación electrónica de ARCA?","No. La sincronización automática con canales externos y la emisión fiscal electrónica no forman parte de este plan. Los cobros y movimientos se registran dentro del PMS. Los adicionales requieren confirmación de disponibilidad y activación."],
 ["¿OlivIA está incluida en el plan Base?","Sí, sin cargo adicional dentro del plan: consultas de ocupación, resumen operativo, interpretación de informes y borradores de mensajes en español, inglés o portugués. Hasta 300 consultas mensuales por alojamiento, sujetas a disponibilidad del servicio y a los permisos del usuario."],
 ["¿Cuál es la diferencia entre OlivIA y sus módulos adicionales?","OlivIA está incluida en el plan Base para consultas y asistencia. OlivIA Agents apunta a automatizar rutinas internas con control humano, y OlivIA Ventas 24/7 a atender consultas comerciales por WhatsApp. Ambos son módulos opcionales en desarrollo, con precio orientativo y activación sujeta a confirmación."],
 ["¿Qué pasa si necesito ayuda?","Podés abrir una consulta dentro del sistema y seguir las respuestas del equipo de soporte."]
]
function Play(){return <svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" fill="currentColor"><path d="M6 3.5 16 10 6 16.5Z"/></svg>}

function Shot({name,alt,priority=false}){return <img className={s.shot} src={media+name+".webp"} alt={alt} width="1440" height="900" loading={priority?"eager":"lazy"} decoding="async" fetchPriority={priority?"high":"auto"}/>}
function HotelPhoto({id,alt,priority=false}){return <img onError={e=>{const el=e.currentTarget;if(el.dataset.fallback)return;el.dataset.fallback="1";el.removeAttribute("srcset");el.src=photo(id==="1708804309492-5ef3f3458c33"?14699951:23999340,960)}} src={photo(id,1200)} srcSet={[640,960,1200,1600].map(w=>photo(id,w)+" "+w+"w").join(", ")} sizes={priority?"(max-width: 800px) 52vw, 25vw":"(max-width: 800px) 100vw, 48vw"} alt={alt} loading={priority?"eager":"lazy"} decoding="async" width="1200" height="800" referrerPolicy="no-referrer"/>}
function Tour({playing,setPlaying}){const video=useRef(null);useEffect(()=>{if(playing&&video.current)video.current.play().catch(()=>{})},[playing]);return <div id="recorrido-pms" className={s.screen}><div className={s.screenBar}><span className={s.screenDots}><i/><i/><i/></span><span>Habitación Llena</span><span className={s.screenDemo}>Entorno demo</span></div><div className={s.screenBody}>{playing?<video ref={video} controls playsInline muted autoPlay preload="metadata" poster={media+"planning-demo-v3.webp"} aria-label="Recorrido del PMS con datos de demostración"><source src={media+"planning-tour-v3.webm"} type="video/webm"/><source src={media+"planning-tour-v3.mp4"} type="video/mp4"/>Tu navegador no reproduce este video.</video>:<><Shot name="planning-demo-v3" alt="Planning de Habitación Llena con reservas variadas, ocupación variada y disponibilidad, datos de demostración"/><button type="button" className={s.screenPlay} onClick={()=>setPlaying(true)} aria-label="Reproducir recorrido del PMS"><Play/></button></>}</div><div className={s.screenCaption}><span>Versión de referencia del PMS · Datos de demostración</span>{playing?<button type="button" onClick={()=>setPlaying(false)}>Volver a la captura</button>:<span>Recorrido sin audio</span>}</div></div>}
function Explorer(){const [active,setActive]=useState(0),v=views[active];return <div className={s.explorer}><div className={s.tabs} aria-label="Funcionalidades del PMS">{views.map(([label],i)=><button type="button" key={label} aria-pressed={i===active} onClick={()=>setActive(i)}>{label}</button>)}</div><div className={s.explorerBody} key={v[0]}><div className={s.explorerCopy}><span className={s.eyebrow}>{v[0]}</span><h3>{v[1]}</h3><p>{v[2]}</p><a href={media+v[3]+".webp"} target="_blank" rel="noreferrer" className={s.textLink}>Ampliar captura</a></div><figure className={s.explorerShot}><Shot name={v[3]} alt={"Pantalla de "+v[0]+" del PMS, datos de demostración"}/><figcaption>Captura de referencia del PMS · Datos de demostración</figcaption></figure></div></div>}
export default function CommercialLaunch(){
 const [playing,setPlaying]=useState(false)
 const [pricingHref,setPricingHref]=useState("/precios")
 useEffect(()=>{const p=new URLSearchParams(window.location.search),q=initialPlanQuote(p.get("habitaciones"),(p.get("extras")||"").split(","));if(q)setPricingHref(quoteEditHref(q))},[])
 const motor=ADDONS.find(item=>item.id==="booking_engine")
 return <main className={s.page} id="inicio">
 <a href="#contenido" className={s.skip}>Ir al contenido</a>
 <MarketingHeader currentPage="home" pricingHref={pricingHref}/>
 <section className={s.hero} id="contenido" tabIndex={-1}>
  <div className={s.heroCopy}>
   <span className={s.eyebrow}>Software de gestión hotelera</span>
   <h1>Tu alojamiento,<br/>de la primera reserva<br/>a la última salida.</h1>
   <p>Organizá las reservas, los cobros y la limpieza de tu hostería o complejo de cabañas en un solo lugar.</p>
   <div className={s.actions}><Link href="/registro" className={s.primary}>Solicitar demo</Link><a href="#funciones" className={s.secondary}>Explorar el PMS</a></div>
  </div>
  <div className={s.left}><HotelPhoto id="1791651764279-6631f3a5b9e2" priority alt="Hostería de madera sobre un lago de montaña"/></div>
  <div className={s.right}><HotelPhoto id="1708804309492-5ef3f3458c33" priority alt="Habitación de una cabaña con vista al bosque"/></div>
  <div className={s.corner}><HotelPhoto id={14699951} alt="Cabaña de alquiler vacacional"/></div>
 </section>
 <section className={s.tour} aria-label="Recorrido por Habitación Llena"><Tour playing={playing} setPlaying={setPlaying}/></section>
 <section className={s.block} id="funciones">
  <span className={s.eyebrow}>El PMS por dentro</span><h2>¿Qué necesitás resolver hoy?</h2>
  <Explorer/>
 </section>
 <section className={s.band} id="alojamientos"><div className={s.split}>
  <HotelPhoto id={23999340} alt="Alojamiento independiente de madera en un entorno natural"/>
  <div><span className={s.eyebrow}>Hosterías, posadas y cabañas</span><h2>¿Ya está lista la cabaña para la próxima familia?</h2>
  <p>Cuando registrás una salida, el equipo de limpieza ve qué habitación preparar. Al terminar, actualiza el estado y recepción sabe si ya puede entregar la llave.</p>
  <p>Si una familia ocupa varias cabañas, podés reunirlas en una reserva y seguir los cobros de cada una.</p><a href="#recorrido-pms" className={s.textLink} onClick={()=>setPlaying(true)}>Ver el recorrido del PMS</a></div>
 </div></section>
 <section className={s.split} id="nosotros">
  <div><span className={s.eyebrow}>Quiénes somos</span><h2>Somos Gabriel y Vanina.</h2>
   <p>Trabajamos en hotelería. Sabemos lo que pasa cuando llega una familia, suena el teléfono y el turno anterior dejó un cobro pendiente.</p>
   <p>Por eso creamos Habitación Llena. Queríamos que, al tomar el turno, cualquiera del equipo pudiera ver quién llega, qué falta cobrar y qué habitaciones están listas.</p>
   <Link className={s.textLink} href="/registro?asesoria=1">Agendar una videollamada</Link>
  </div>
  <div><div className={s.portraits}>{["Gabriel","Vanina"].map(name=><figure key={name}><img src={"/marketing/founder-"+name.toLowerCase()+"-color.webp"} width="240" height="300" alt={name} loading="lazy"/><figcaption>{name}</figcaption></figure>)}</div><small>Retratos recreados con IA a partir de nuestras fotos.</small></div>
 </section>
 <OliviaShowcase/>
 <section className={s.split} id="gestion"><div><span className={s.eyebrow}>Impulso Hotelero</span><h2>Trabajemos juntos en tu alojamiento.</h2></div><div><p>Revisamos con vos cómo llegan las reservas, qué tareas se repiten y dónde se pierde tiempo. También ofrecemos asesoría comercial y gerenciamiento a distancia, incluso si usás otro PMS.</p><Link className={s.textLink} href="/impulso-hotelero">Conocer Impulso Hotelero</Link></div></section>
 <section className={s.plan} id="plan"><div className={s.split}>
  <div><span className={s.eyebrow}>Plan Base · Hasta {BASE_TIERS[0][0]} habitaciones</span><h2>Desde ${formatMoney(BASE_TIERS[0][1])} al mes</h2><small>Valores en ARS antes de impuestos.</small></div>
  <div><p>El precio depende de la cantidad de habitaciones. Mantenimiento, inventario y compras, grupos y eventos ya están incluidos.</p><p>Podés sumar {ADDONS.length} módulos adicionales. El motor de reservas directas cuesta ${formatMoney(motor.monthly)} al mes y se contrata por separado del sitio web.</p><Link href={pricingHref} className={s.primary}>Ver precios y armar mi plan</Link></div>
 </div></section>
 <section className={s.split} id="preguntas"><div><span className={s.eyebrow}>Antes de empezar</span><h2>Preguntas frecuentes</h2></div><div className={s.questions}>{questions.map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div></section>
 <section className={s.help} id="soporte"><h2>¿Necesitás ayuda?</h2><p>Si ya usás Habitación Llena, escribinos desde Ayuda y soporte en el PMS.</p><div className={s.actions}><Link href="/login" className={s.primary}>Ingresar al PMS</Link><Link href="/registro?modo=contacto" className={s.secondary}>Contactar al equipo</Link></div></section>
 <MarketingFooter><p>Recorrido y capturas con datos de demostración. Fotos ilustrativas de <a href="https://unsplash.com/photos/M_Dkx0GkMBE">Denis Denis</a> y <a href="https://unsplash.com/photos/ihmo0uRQ3jA">Maria Ilves</a> en Unsplash, <a href="https://www.pexels.com/photo/wooden-rental-vacation-house-23999340/">Vladimir Srajber</a> y <a href="https://www.pexels.com/photo/cabin-for-a-holiday-rent-14699951/">Ayşegül Aytören</a> en Pexels.</p></MarketingFooter>
 <CommercialChat/>
 </main>
}
