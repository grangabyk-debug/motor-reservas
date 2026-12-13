"use client"
import useGuestEmailUsage from"./useGuestEmailUsage"
import s from"./guestEmailSettings.module.css"
const format=n=>Number(n).toLocaleString("es-AR")
export default function GuestEmailUsage({propertyId}){
 const {quota,error}=useGuestEmailUsage(propertyId)
 return <section className={s.card} aria-label="Consumo mensual de correos"><h3>Consumo mensual · Starter</h3>{quota?<><div className={s.quotaCount}><b>{format(quota.used)} enviados</b><small>{format(quota.limit)} incluidos</small></div><progress aria-label="Correos incluidos utilizados" max={quota.limit} value={Math.min(quota.used,quota.limit)} className={s.quotaProgress}/><small>{format(Math.max(0,quota.limit-quota.used))} incluidos disponibles · Renovación: {String(quota.reset_on).split("-").reverse().join("/")}</small><div className={s.usageEstimate}><span>{format(quota.extra)} adicionales · {quota.blocks} bloques</span><b>$ {format(quota.estimatedArs)} ARS</b><small>Excedente estimado, no facturado.</small></div>{quota.used>=800&&<p role="status">{quota.used>=1000?"Alcanzaste los correos incluidos. Podés seguir enviando.":quota.used>=950?"Utilizaste al menos el 95 % de los incluidos.":"Utilizaste al menos el 80 % de los incluidos."}</p>}</>:<small role="status">{error?"No pudimos consultar el consumo. Volvé a intentar más tarde.":"Consultando consumo…"}</small>}<small>1.000 por mes. $500 ARS por bloque iniciado de 100 adicionales (referencia). Sólo correos a huéspedes aceptados por el proveedor desde la activación del contador. No incluye acceso ni soporte. Sin cargos automáticos.</small></section>
}
