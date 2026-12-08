import Link from "next/link"
import {LAUNCH_PLAN} from "../pms-next/core/releaseProfile.mjs"
import s from "./commercial-launch.module.css"

const photos={
 reception:{id:14025913,alt:"Recepción de un alojamiento con mostrador de madera y techo alto",position:"50% 52%"},
 room:{id:16436913,alt:"Habitación cálida con luz natural y vista al exterior",position:"50% 55%"},
 housekeeping:{id:9462740,alt:"Personal de housekeeping preparando las sábanas de una habitación",position:"50% 48%"}
}
const photoUrl=(id,width)=>"https://images.pexels.com/photos/"+id+"/pexels-photo-"+id+".jpeg?auto=compress&cs=tinysrgb&w="+width
function Photo({kind,priority=false}){const p=photos[kind];return <img className={s.photo} src={photoUrl(p.id,1200)} srcSet={[640,960,1200,1600].map(w=>photoUrl(p.id,w)+" "+w+"w").join(", ")} sizes={priority?"(max-width: 760px) 100vw, 55vw":"(max-width: 760px) 100vw, 40vw"} alt={p.alt} style={{objectPosition:p.position}} loading={priority?"eager":"lazy"} fetchPriority={priority?"high":"auto"} decoding="async" referrerPolicy="no-referrer" width={1200} height={800}/>}
function Brand(){return <span className={s.brand}><svg width="42" height="42" viewBox="0 0 42 42" aria-hidden="true"><rect width="42" height="42" rx="7" fill="#183647"/><path d="M11 31V12h6v8h8v-8h6v19h-6v-6h-8v6z" fill="#F7F2E8"/><path d="M32 9h5v5h-5z" fill="#B9915C"/></svg><span>Habitación<span className={s.brandHeavy}> Llena</span><small>Gestión hotelera</small></span></span>}
function Arrow(){return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14m-7-7 7 7-7 7"/></svg>}
function Check(){return <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4 4L19 6"/></svg>}
const included=["Planning y disponibilidad","Reservas individuales y grupales","Check-in, check-out e historial de huéspedes","Caja diaria, pagos divididos y folios","Housekeeping y estado de habitaciones","Tarifas por fecha e informes de ocupación","Cobros en pesos y dólares, gastos e historial","Usuarios y permisos por rol","Ayuda y soporte humano"]
const questions=[
 ["¿Para qué tipo de alojamientos es?","Para hoteles independientes, hosterías, posadas y pequeños alojamientos de hasta "+LAUNCH_PLAN.roomLimit+" habitaciones que necesitan organizar su operación diaria."],
 ["¿Tengo que instalar un programa?","No. El PMS funciona desde un navegador con conexión a internet. Cada integrante del equipo puede ingresar con su propia cuenta y sus permisos."],
 ["¿Puedo gestionar más de una habitación en una reserva?","Sí. Podés registrar reservas grupales, organizar los ingresos y las salidas por habitación y llevar el seguimiento de sus cobros."],
 ["¿Cómo funciona el período de prueba?","El plan contempla "+LAUNCH_PLAN.trialDays+" días de prueba con las funcionalidades incluidas. El equipo comercial confirma las condiciones y coordina la activación."],
 ["¿Incluye sincronización con Booking o facturación electrónica de ARCA?","No. La sincronización automática con canales externos y la emisión fiscal electrónica no forman parte de este plan. Los cobros y movimientos se registran dentro del PMS."],
 ["¿Qué pasa si necesito ayuda?","Podés abrir una consulta dentro del sistema y seguir las respuestas del equipo de soporte."]
]
const dates=["Lun 14","Mar 15","Mié 16","Jue 17","Vie 18","Sáb 19","Dom 20"]
const sample=[
 {room:"101",type:"Doble",start:2,end:5,name:"Lucía M.",kind:"confirmed"},
 {room:"102",type:"Doble",start:4,end:8,name:"Pablo R.",kind:"confirmed"},
 {room:"103",type:"Triple",start:2,end:4,name:"En casa",kind:"inhouse"},
 {room:"104",type:"Doble",start:5,end:7,name:"Bloqueada",kind:"blocked"},
 {room:"105",type:"Triple",start:3,end:7,name:"Grupo familiar",kind:"confirmed"}
]
function Planning(){return <figure className={s.planning}><div className={s.windowBar}><span className={s.windowBrand}><span>HL</span> Planning</span><span>Septiembre · 14 al 20</span></div><div className={s.calendar} aria-label="Ilustración de un planning con cinco habitaciones"><div className={s.calendarHead}><span>Habitación</span>{dates.map(d=><span key={d}>{d}</span>)}</div>{sample.map(r=><div className={s.calendarRow} key={r.room}><div className={s.roomLabel}><b>{r.room}</b><small>{r.type}</small></div>{dates.map(d=><span className={s.cell} key={d}/>)}<span className={s[r.kind]} style={{gridColumn:r.start+" / "+r.end,gridRow:1}}>{r.name}</span></div>)}</div><div className={s.legend}><span><i className={s.legendConfirmed}/> Confirmada</span><span><i className={s.legendInhouse}/> Alojada</span><span><i className={s.legendBlocked}/> Bloqueo</span></div><figcaption>Vista ilustrativa del calendario · datos ficticios</figcaption></figure>}
function List({items}){return <ul className={s.checkList}>{items.map(item=><li key={item}><Check/><span>{item}</span></li>)}</ul>}
export default function CommercialLaunch({email=null}){
 const open=Boolean(email),contact=open?"mailto:"+encodeURIComponent(email).replace(/%40/g,"@")+"?subject="+encodeURIComponent("Consulta por Habitación Llena"):null;
 const price=new Intl.NumberFormat("es-AR",{maximumFractionDigits:0}).format(LAUNCH_PLAN.monthlyPrice);
 return <main className={s.page} id="inicio">
  <a className={s.skip} href="#contenido">Ir al contenido</a>
  <header className={s.header}><div className={s.shell+" "+s.headerInner}><a href="#inicio" aria-label="Habitación Llena, inicio"><Brand/></a><nav aria-label="Navegación principal"><a href="#funciones">Reservas</a><a href="#finanzas">Finanzas</a><a href="#housekeeping">Housekeeping</a><a href="#plan">Precios</a></nav><Link href="/login" className={s.login}>Ingresar al PMS <Arrow/></Link></div></header>
  <section className={s.shell+" "+s.hero} id="contenido">
   <div className={s.heroCopy}><p className={s.kicker}>Software de gestión hotelera</p><h1>Gestioná tu hotel desde un solo lugar</h1><p className={s.lead}>Administrá tus reservas, organizá la recepción, controlá la caja y coordiná la limpieza con un sistema pensado para hoteles y hosterías independientes.</p><div className={s.actions}>{open?<a className={s.primary} href={contact}>Consultar por la prueba <Arrow/></a>:<a className={s.primary} href="#funciones">Conocé el sistema <Arrow/></a>}<a className={s.secondary} href="#plan">Ver el plan</a></div><p className={s.heroNote}>{open?"Hasta "+LAUNCH_PLAN.roomLimit+" habitaciones · "+LAUNCH_PLAN.trialDays+" días de prueba":"Estamos preparando el lanzamiento. Las altas comerciales todavía no están habilitadas."}</p></div>
   <figure className={s.heroImage}><Photo kind="reception" priority/></figure>
  </section>
  <section className={s.shell+" "+s.product} id="funciones"><div className={s.sectionIntro}><h2>Reservas y recepción</h2><p>Consultá la disponibilidad, mové o extendé reservas y organizá las llegadas y salidas sin depender de anotaciones dispersas.</p><List items={["Calendario de reservas y bloqueos","Reservas individuales y grupales","Check-in y check-out por habitación","Ficha e historial de huéspedes"]}/></div><Planning/></section>
  <section className={s.operations}>
   <div className={s.shell+" "+s.operationRow} id="finanzas"><figure className={s.roomPhoto}><Photo kind="room"/></figure><div className={s.sectionIntro}><h2>Finanzas y administración</h2><p>Seguí el saldo de una reserva, registrá pagos y gastos, y conciliá la caja de cada turno. Los informes te ayudan a entender cómo viene el hotel.</p><List items={["Folios y pagos divididos","Apertura, movimientos y cierre de caja","Informes de ocupación, ADR y RevPAR","Exportación de informes"]}/></div></div>
   <div className={s.shell+" "+s.operationRow+" "+s.reverse} id="housekeeping"><div className={s.sectionIntro}><h2>Housekeeping</h2><p>Recepción y limpieza comparten el estado de cada habitación. Organizá las salidas, las tareas y las inspecciones sin perder de vista la próxima llegada.</p><List items={["Habitaciones sucias, limpias e inspeccionadas","Seguimiento de tareas y cambios de estado","Acceso por rol para el equipo"]}/></div><figure className={s.roomPhoto}><Photo kind="housekeeping"/></figure></div>
  </section>
  <section className={s.shell+" "+s.priceSection} id="plan"><div className={s.sectionIntro}><h2>Un plan para tu alojamiento</h2><p>Para alojamientos de hasta {LAUNCH_PLAN.roomLimit} habitaciones. Lo que necesitás para gestionar tu hotel, con condiciones claras desde el comienzo.</p><p className={s.fine}>No incluye sincronización automática con canales externos ni facturación electrónica de ARCA.</p></div><article className={s.priceCard}><div className={s.priceTop}><span>Habitación Llena</span><span>{open?"Plan mensual":"Próximamente"}</span></div><p className={s.price}><strong>${price}</strong><span> ARS / mes</span></p><p className={s.priceSub}>Hasta {LAUNCH_PLAN.roomLimit} habitaciones · {LAUNCH_PLAN.trialDays} días de prueba</p><List items={included}/>{open?<a className={s.priceButton} href={contact}>Consultar disponibilidad <Arrow/></a>:<span className={s.closedNote}>Contratación aún no habilitada</span>}<small>Las condiciones finales y la activación se confirman con el equipo comercial.</small></article></section>
  <section className={s.shell+" "+s.faq} id="preguntas"><div><h2>Preguntas frecuentes</h2></div><div className={s.questions}>{questions.map(([q,a])=><details key={q}><summary>{q}<span aria-hidden="true">+</span></summary><p>{a}</p></details>)}</div></section>
  <section className={s.endBand}><div className={s.shell+" "+s.endInner}><div><h2>Habitación Llena</h2><p>El sistema de gestión para tu hotel.</p></div>{open?<a href={contact} className={s.priceButton}>Hablemos de tu hotel <Arrow/></a>:<Link href="/login" className={s.priceButton}>Acceso clientes <Arrow/></Link>}</div></section>
  <footer className={s.footer}><div className={s.shell+" "+s.footerInner}><Brand/><span>Software de gestión hotelera · Argentina</span><div><a href="#funciones">El sistema</a><a href="#plan">Precio</a>{open&&<a href={contact}>Contacto</a>}<Link href="/login">Acceso clientes</Link></div></div><div className={s.shell+" "+s.credits}>Fotografías ilustrativas: <a href="https://www.pexels.com/photo/reception-desk-in-hotel-lobby-14025913/" target="_blank" rel="noreferrer">recepción</a>, <a href="https://www.pexels.com/photo/interior-design-of-hotel-bedroom-16436913/" target="_blank" rel="noreferrer">habitación</a> y <a href="https://www.pexels.com/photo/housekeepers-changing-sheets-in-hotel-room-9462740/" target="_blank" rel="noreferrer">housekeeping</a> · Pexels. No representan hoteles clientes.</div></footer>
 </main>
}
