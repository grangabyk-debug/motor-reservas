import Link from "next/link"
import{LAUNCH_PLAN}from"../pms-next/core/releaseProfile.mjs"
import s from"./commercial-launch.module.css"

const workflows=[
  ["01","Reservas y recepción","Consultá disponibilidad, registrá reservas y gestioná llegadas, salidas y huéspedes."],
  ["02","Caja y cobros","Registrá los movimientos y pagos del establecimiento con un control diario de caja."],
  ["03","Habitaciones y limpieza","Organizá el estado de las habitaciones y el trabajo de housekeeping."],
  ["04","Información de gestión","Revisá la ocupación, las reservas y los ingresos desde el PMS."]
]
const included=["Planning y disponibilidad","Reservas y recepción","Ficha e historial de huéspedes","Caja, cobros y gastos","Housekeeping","Tarifas y configuración","Informes operativos","Usuarios y roles"]
function Arrow(){return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14m-7-7 7 7-7 7"/></svg>}
function Check(){return <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4 4L19 6"/></svg>}
export default function CommercialLaunch({email}){
  const contact="mailto:"+encodeURIComponent(email).replace(/%40/g,"@")+"?subject="+encodeURIComponent("Consulta por Habitación Llena")
  const price=new Intl.NumberFormat("es-AR",{maximumFractionDigits:0}).format(LAUNCH_PLAN.monthlyPrice)
  return <main className={s.page} id="inicio">
    <header className={s.header}><div className={s.headerInner}><a href="#inicio" className={s.brand}><span className={s.mark}>HL</span><span>Habitación Llena<small>PMS HOTELERO</small></span></a><nav aria-label="Navegación principal"><a href="#funciones">Funciones</a><a href="#plan">Precio</a><Link className={s.login} href="/login">Ingresar</Link></nav></div></header>
    <section className={s.hero}><div className={s.heroCopy}><p className={s.eyebrow}>GESTIÓN PARA ALOJAMIENTOS INDEPENDIENTES</p><h1>Tu hotel,<br/>bien organizado.</h1><p className={s.lead}>Reservas, recepción, caja y habitaciones en un solo lugar. Un sistema pensado para el trabajo diario de hoteles, hosterías y pequeños alojamientos.</p><div className={s.actions}><a className={s.primary} href={contact}>Solicitar una demostración <Arrow/></a><a className={s.secondary} href="#plan">Conocer el plan</a></div><p className={s.note}>Implementación acompañada · Prueba de {LAUNCH_PLAN.trialDays} días</p></div>
    <aside className={s.workflow} aria-label="Áreas que reúne el PMS"><p className={s.overline}>HABITACIÓN LLENA</p><h2>Una operación conectada.</h2><div className={s.workflowList}>{workflows.map(([num,title,desc])=><div key={num} className={s.workflowRow}><span>{num}</span><div><h3>{title}</h3><p>{desc}</p></div></div>)}</div><div className={s.workflowFoot}>Accedé desde el navegador de tu equipo.</div></aside></section>
    <section className={s.features} id="funciones"><div className={s.sectionHeading}><p className={s.eyebrow}>LO ESENCIAL, BIEN RESUELTO</p><h2>Más control sobre tu operación.</h2><p>Herramientas para organizar el día a día del alojamiento, sin sumar complejidad innecesaria.</p></div><div className={s.featureGrid}>{included.map(item=><div key={item}><Check/><span>{item}</span></div>)}</div></section>
    <section className={s.offer} id="plan"><div className={s.offerCopy}><p className={s.eyebrow}>UN SOLO PLAN</p><h2>Un precio claro para empezar.</h2><p>Para alojamientos de hasta {LAUNCH_PLAN.roomLimit} habitaciones. Consultanos por la implementación, las condiciones de contratación y el período de prueba.</p><p className={s.note}>La gestión de canales externos y la emisión fiscal electrónica no están incluidas.</p></div><article className={s.priceCard}><p className={s.overline}>HABITACIÓN LLENA</p><div className={s.price}>${price}<span>ARS / mes</span></div><p>Hasta {LAUNCH_PLAN.roomLimit} habitaciones · {LAUNCH_PLAN.trialDays} días de prueba</p><hr/><ul><li><Check/> Gestión operativa del hotel</li><li><Check/> Capacitación inicial online</li><li><Check/> Soporte técnico</li></ul><a className={s.primary} href={contact}>Consultar disponibilidad <Arrow/></a><small>La contratación se confirma con el equipo comercial.</small></article></section>
    <footer className={s.footer}><span>Habitación Llena · Software de gestión hotelera</span><a href={contact}>Contacto comercial</a><Link href="/login">Acceso clientes</Link></footer>
  </main>
}
