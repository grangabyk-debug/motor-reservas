"use client"
import {useState} from "react"
import s from "./olivia-showcase.module.css"

const examples=[
 {key:"ask",label:"Consultá tu hotel",icon:"spark",description:"Preguntá por la ocupación, llegadas y salidas sin abrir varios módulos.",question:"¿Cómo viene la ocupación para el fin de semana?",lead:"El sábado tenés 12 de 15 habitaciones reservadas.",metric:"80%",metricLabel:"Ocupación prevista · sábado",detail:"El domingo baja al 60%. Podés enfocar tu promoción de venta directa en esa noche.",note:"Disponibilidad estimada según reservas. No incluye bloqueos."},
 {key:"summary",label:"Organizá el día",icon:"sun",description:"Recibí un resumen de prioridades operativas antes de empezar el turno.",question:"¿Qué debería priorizar hoy?",lead:"Hay 6 llegadas previstas y 2 tienen habitaciones pendientes de limpieza.",metric:"2",metricLabel:"Llegadas que requieren atención",detail:"Coordiná primero esas habitaciones con el equipo de limpieza. Mañana hay una ocupación prevista del 93%. Revisá los turnos del equipo.",note:"Resumen de operación y ocupación prevista."},
 {key:"message",label:"Redactá mensajes",icon:"message",description:"Prepará confirmaciones y recordatorios en español, inglés o portugués.",question:"Redactá un recordatorio de llegada en inglés.",lead:"Hello, Alex! We look forward to welcoming you on Friday, December 11.",detail:"Your stay is scheduled until December 13. If you have any questions before your arrival, please let us know. See you soon!",note:"Borrador de ejemplo. El equipo lo revisa antes de enviarlo."},
 {key:"report",label:"Entendé tus informes",icon:"chart",description:"Interpretá ocupación, tarifas y canales de venta con recomendaciones claras.",question:"¿Qué cambió respecto del período anterior?",lead:"La ocupación pasó del 60% al 72%.",metric:"+12 pp",metricLabel:"Variación de ocupación",detail:"La demanda aumentó. Revisá las tarifas de las fechas con mayor ocupación y compará la producción de tus canales.",note:"Análisis ilustrativo de un período de gestión."}
]
export default function OliviaShowcase(){
 const [active,setActive]=useState(0),sample=examples[active]
 return <section id="olivia" data-header-theme="olivia" className={s.section} aria-labelledby="olivia-title">
  <div className={s.inner}><div><span>OlivIA · Incluida en el plan Starter</span>
   <h2 id="olivia-title">Consultá los datos de tu alojamiento.</h2>
   <p>Preguntale a OlivIA por las llegadas del día, la ocupación del fin de semana o los resultados del mes.</p>
   <div className={s.selector}>{examples.map((item,i)=><button key={item.key} type="button" aria-pressed={active===i} onClick={()=>setActive(i)}>{item.label}</button>)}</div>
  </div>
  <div className={s.example} aria-live="polite"><small>Ejemplo con datos ficticios</small><h3>{sample.question}</h3><p>{sample.lead} {sample.detail}</p><small>{sample.note}</small></div></div>
  <p className={s.limit}>Hasta 300 consultas por mes y alojamiento, según disponibilidad y permisos. OlivIA Pro reúne ventas por WhatsApp y agentes internos en un adicional en desarrollo.</p>
 </section>
}
