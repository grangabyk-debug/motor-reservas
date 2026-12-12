"use client"
import {useEffect,useRef,useState} from "react"
import Link from "next/link"
import s from "./olivia-showcase.module.css"
import {ADDONS,formatMoney} from "./planQuote.mjs"

const examples=[
 {key:"ask",label:"Consultá tu hotel",icon:"spark",description:"Preguntá por la ocupación, llegadas y salidas sin abrir varios módulos.",question:"¿Cómo viene la ocupación para el fin de semana?",lead:"El sábado tenés 12 de 15 habitaciones reservadas.",metric:"80%",metricLabel:"Ocupación prevista · sábado",detail:"El domingo baja al 60%. Podés enfocar tu promoción de venta directa en esa noche.",note:"Disponibilidad estimada según reservas. No incluye bloqueos."},
 {key:"summary",label:"Organizá el día",icon:"sun",description:"Recibí un resumen de prioridades operativas antes de empezar el turno.",question:"¿Qué debería priorizar hoy?",lead:"Hay 6 llegadas previstas y 2 tienen habitaciones pendientes de limpieza.",metric:"2",metricLabel:"Llegadas que requieren atención",detail:"Coordiná primero esas habitaciones con housekeeping. Mañana hay una ocupación prevista del 93%: anticipá la organización del equipo.",note:"Resumen de operación y ocupación prevista."},
 {key:"message",label:"Redactá mensajes",icon:"message",description:"Prepará confirmaciones y recordatorios en español, inglés o portugués.",question:"Redactá un recordatorio de llegada en inglés.",lead:"Hello, Alex! We look forward to welcoming you on Friday, December 11.",detail:"Your stay is scheduled until December 13. If you have any questions before your arrival, please let us know. See you soon!",note:"Borrador de ejemplo. El equipo lo revisa antes de enviarlo."},
 {key:"report",label:"Entendé tus informes",icon:"chart",description:"Interpretá ocupación, tarifas y canales de venta con recomendaciones claras.",question:"¿Qué cambió respecto del período anterior?",lead:"La ocupación pasó del 60% al 72%.",metric:"+12 pp",metricLabel:"Variación de ocupación",detail:"La demanda aumentó. Revisá las tarifas de las fechas con mayor ocupación y compará la producción de tus canales.",note:"Análisis ilustrativo de un período de gestión."}
]
const stars=Array.from({length:70},(_,i)=>({x:((i*137+19)%997)/9.97,y:((i*293+71)%991)/9.91,size:i%11===0?3:i%3===0?2:1,opacity:.18+(i%7)*.1}))
function Icon({name,size=20}){return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{name==="spark"?<><path d="m12 2 2.7 7.3L22 12l-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-2.7L12 2Z"/><path d="M20 2v4m-2-2h4"/></>:name==="sun"?<><path d="M3 18h18M5 22h14M5 14a7 7 0 0 1 14 0M12 2v3M3 7l2 2m14 0 2-2"/></>:name==="message"?<path d="M20 15a3 3 0 0 1-3 3H9l-5 3v-5a3 3 0 0 1-2-3V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v9ZM6 8h10M6 12h7"/>:name==="chart"?<><path d="M3 3v18h18M7 15l4-5 4 3 6-8"/></>:name==="shield"?<><path d="M12 2 21 6v6c0 5-4 8-9 10-5-2-9-5-9-10V6l9-4Z"/><path d="m8 12 3 3 5-6"/></>:<path d="M4 12h15m-6-6 6 6-6 6"/>}</svg>}
export default function OliviaShowcase(){
 const ref=useRef(null),[active,setActive]=useState(0),[visible,setVisible]=useState(false)
 const sample=examples[active]
 const agents=ADDONS.find(a=>a.id==="ai"),sales=ADDONS.find(a=>a.id==="whatsapp")
 useEffect(()=>{
  const el=ref.current,root=el?.closest("main");if(!el||!root)return
  let frame=0,previous=false
  const update=()=>{frame=0;const r=el.getBoundingClientRect(),header=root.querySelector(":scope > header"),h=header?.getBoundingClientRect().height||78;const dark=r.top<h+10&&r.bottom>h+150;if(dark!==previous){previous=dark;if(dark)root.setAttribute("data-olivia-space","active");else root.removeAttribute("data-olivia-space")}}
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(update)}
  const observer=new IntersectionObserver(([entry])=>{setVisible(entry.isIntersecting)},{threshold:.06})
  observer.observe(el);update();window.addEventListener("scroll",schedule,{passive:true});window.addEventListener("resize",schedule,{passive:true})
  return()=>{observer.disconnect();window.removeEventListener("scroll",schedule);window.removeEventListener("resize",schedule);if(frame)cancelAnimationFrame(frame);root.removeAttribute("data-olivia-space")}
 },[])
 return <section id="olivia" className={s.section} ref={ref} data-visible={visible} aria-labelledby="olivia-title">
  <div className={s.space} aria-hidden="true"><div className={s.nebula}/><div className={s.orbit}/>{stars.map((star,i)=><i key={i} style={{left:star.x+"%",top:star.y+"%",width:star.size,height:star.size,opacity:star.opacity}}/>)}</div>
  <div className={s.inner}>
   <div className={s.intro}>
    <div className={s.identity}><span className={s.brandIcon}><Icon name="spark" size={24}/></span><strong>OlivIA</strong><span className={s.tag}>IA integrada al PMS</span></div>
    <h2 id="olivia-title">Tu hotel tiene<br/>mucho que decirte.<br/><em>Ahora podés preguntarle.</em></h2>
    <p>Conocé a OlivIA, la asistente de inteligencia artificial de Habitación Llena. Interpreta los datos de tu alojamiento, te ayuda a organizar el turno y convierte los informes en decisiones más claras.</p>
    <div className={s.actions}><Link href="/registro" className={s.cta}>Quiero probar OlivIA <Icon name="arrow"/></Link><span>Incluida desde el plan Base</span></div>
   </div>
   <div className={s.experience}>
    <div className={s.selector} aria-label="Ejemplos de OlivIA">{examples.map((item,i)=><button key={item.key} type="button" aria-pressed={active===i} onClick={()=>setActive(i)}><span className={s.tileIcon}><Icon name={item.icon}/></span><span><strong>{item.label}</strong><small>{item.description}</small></span><Icon name="arrow" size={16}/></button>)}</div>
    <div className={s.demo}>
     <header className={s.demoHeader}><span className={s.demoIcon}><Icon name="spark" size={22}/></span><div><strong>OlivIA</strong><small>Tu asistente hotelera</small></div><span className={s.demoLabel}><i/> Demostración</span></header>
     <div className={s.demoContent} key={sample.key} aria-live="polite"><div className={s.question}><small>VOS</small><p>{sample.question}</p></div><div className={s.answer}><span className={s.answerIcon}><Icon name="spark" size={18}/></span><div><small>OLIVIA</small><p className={s.lead}>{sample.lead}</p>{sample.metric&&<div className={s.metric}><strong>{sample.metric}</strong><span>{sample.metricLabel}</span></div>}<p>{sample.detail}</p></div></div><div className={s.note}>{sample.note}</div></div>
     <footer className={s.demoFooter}>Ejemplos con datos ficticios · No es un chat en vivo</footer>
    </div>
   </div>
   <div className={s.extensions} aria-label="Módulos opcionales de OlivIA">
    <div className={s.extensionIntro}><span>Más allá de la asistencia</span><h3>OlivIA te ayuda. OlivIA Agents trabaja con vos.</h3><p>Dos ampliaciones independientes del asistente incluido en el plan Base. Conocé qué estamos preparando.</p></div>
    <div className={s.extensionGrid}>
     <article className={s.extensionCard}><div className={s.extensionMeta}><Icon name="spark"/><span>{agents.status}</span></div><h4>{agents.name}</h4><p>Un equipo de agentes inteligentes para coordinar rutinas internas, detectar alertas y asistir a recepción, administración y operaciones, con supervisión humana.</p><div className={s.extensionPrice}>${formatMoney(agents.monthly)}<small> ARS / mes + IVA</small></div></article>
     <article className={s.extensionCard}><div className={s.extensionMeta}><Icon name="message"/><span>{sales.status}</span></div><h4>{sales.name}</h4><p>Un agente comercial para atender consultas de potenciales huéspedes y dar seguimiento a oportunidades de reserva por WhatsApp.</p><div className={s.extensionPrice}>${formatMoney(sales.monthly)}<small> ARS / mes, antes de impuestos</small></div></article>
    </div>
    <div className={s.extensionBottom}><span>Funciones previstas. Disponibilidad y límites de uso a confirmar antes del alta.</span><a href="/precios">Ver módulos y armar mi plan <Icon name="arrow" size={17}/></a></div>
   </div>
   <div className={s.trust}><span><Icon name="shield" size={19}/> Acceso según permisos del equipo</span><span><Icon name="spark" size={19}/> Hasta 300 consultas mensuales por alojamiento, sujeto a disponibilidad del servicio</span><span><Icon name="message" size={19}/> Vos mantenés el control de las decisiones</span></div>
  </div>
 </section>
}
