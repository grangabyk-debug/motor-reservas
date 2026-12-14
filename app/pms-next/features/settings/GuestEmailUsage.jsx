"use client"
import useGuestEmailUsage from"./useGuestEmailUsage"
import s from"./guestEmailSettings.module.css"
import{PlanSectionHero,PlanMetric}from"./SubscriptionDesign"
const format=n=>Number(n).toLocaleString("es-AR")
export default function GuestEmailUsage({propertyId,detailed=false}){
 const {quota,error}=useGuestEmailUsage(propertyId)
 if(detailed)return <div className={s.usageWorkspace}>
  <PlanSectionHero icon="message" title="Correos a huéspedes" description="Confirmaciones, modificaciones y otros avisos de la estadía."/>
  {quota?<><div className={s.usageMetrics}>
   <PlanMetric icon="message" label="Correos enviados" value={format(quota.used)} accent><p>{format(quota.limit)} incluidos por mes</p></PlanMetric>
   <PlanMetric icon="tasks" label="Correos incluidos disponibles" value={format(Math.max(0,quota.limit-quota.used))}><p>El contador no bloquea los envíos al llegar al cupo.</p></PlanMetric>
   <PlanMetric icon="calendar" label="Próximo reinicio" value={String(quota.reset_on).split("-").reverse().join("/")}><p>El contador se reinicia cada mes.</p></PlanMetric>
  </div><div className={s.usageLayout}><section className={s.usagePanel}><div className={s.usageHeader}><div><h3>Consumo mensual</h3><p>Correos incluidos utilizados</p></div><strong>{Math.round(quota.used/quota.limit*100)}%</strong></div><progress aria-label="Correos incluidos utilizados" max={quota.limit} value={Math.min(quota.used,quota.limit)} className={s.quotaProgress}/><div className={s.quotaFacts}><span>{format(quota.used)} de {format(quota.limit)} correos</span><span>{format(Math.max(0,quota.limit-quota.used))} disponibles</span></div>{quota.used>=800&&<p role="status">{quota.used>=1000?"Alcanzaste los correos incluidos. Podés seguir enviando.":quota.used>=950?"Utilizaste al menos el 95 % de los incluidos.":"Utilizaste al menos el 80 % de los incluidos."}</p>}</section>
   <section className={s.usagePanel}><h3>Excedente estimado del mes</h3><strong className={s.extraAmount}>$ {format(quota.estimatedArs)} <small>ARS</small></strong><p>{format(quota.extra)} correos adicionales · {quota.blocks} bloques de 100</p><small>Importe estimado, no facturado. No se debita automáticamente.</small></section></div></>:<div className={s.usagePanel} role={error?"alert":"status"}>{error?"No pudimos consultar el consumo. Volvé a intentar más tarde.":"Consultando consumo…"}</div>}
  <section className={s.usagePanel}><h3>¿Cómo se calcula?</h3><div className={s.usageRules}><div><b>1.000 correos incluidos</b><p>Se cuentan los correos a huéspedes aceptados por el proveedor desde la activación del contador.</p></div><div><b>$500 ARS por bloque adicional</b><p>Cada bloque iniciado de 100 correos. Por ejemplo, 1.050 envíos representan $500 ARS estimados de excedente.</p></div><div><b>Sin interrupciones</b><p>No se cuentan los mensajes de acceso o soporte, ni se confirma la lectura. El contador no impide enviar.</p></div></div></section>
 </div>
 return <section className={s.card} aria-label="Consumo mensual de correos">
  <div><h3>Correos a huéspedes · Consumo mensual</h3><p className={s.quotaCopy}>Confirmaciones, modificaciones y otros avisos de la estadía enviados por correo electrónico.</p></div>
  {quota?<><div className={s.quotaCount}><b>{format(quota.used)} correos enviados</b><small>{format(quota.limit)} incluidos por mes</small></div>
   <progress aria-label="Correos incluidos utilizados" max={quota.limit} value={Math.min(quota.used,quota.limit)} className={s.quotaProgress}/>
   <div className={s.quotaFacts}><span><b>{format(Math.max(0,quota.limit-quota.used))}</b> correos incluidos disponibles</span><span>El contador se reinicia el <b>{String(quota.reset_on).split("-").reverse().join("/")}</b></span></div>
   {quota.used>=800&&<p role="status">{quota.used>=1000?"Alcanzaste los correos incluidos. Podés seguir enviando.":quota.used>=950?"Utilizaste al menos el 95 % de los incluidos.":"Utilizaste al menos el 80 % de los incluidos."}</p>}
   <div className={s.usageEstimate}><strong>Excedente del mes</strong><span>{format(quota.extra)} correos adicionales · {quota.blocks} bloques de 100</span><b>$ {format(quota.estimatedArs)} ARS</b><small>Importe estimado, no facturado. No se debita automáticamente.</small></div>
  </>:<small role={error?"alert":"status"}>{error?"No pudimos consultar el consumo. Volvé a intentar más tarde.":"Consultando consumo…"}</small>}
  <div className={s.quotaExplanation}><b>¿Cómo se calcula?</b><p>El plan incluye 1.000 correos por mes. Cada bloque iniciado de 100 correos adicionales tiene un valor de referencia de $500 ARS. Se cuentan únicamente los correos a huéspedes aceptados por el proveedor desde la activación del contador; no se confirma su lectura ni se cuentan los mensajes de acceso o soporte.</p>{detailed&&<p>Ejemplo: si enviás 1.050 correos en el mes, el excedente estimado es de $500 ARS. El contador no bloquea los envíos al llegar al cupo.</p>}</div>
 </section>
}
