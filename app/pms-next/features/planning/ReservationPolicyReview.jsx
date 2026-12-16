"use client"
import{chargeLabel}from"./planningPolicyLabels"
import{policyReview}from"./reservationPolicyReview.mjs"
import s from"./reservationCategory.module.css"
export default function ReservationPolicyReview({policy,total,priceReady,currency}){
 const money=n=>new Intl.NumberFormat("es-AR",{style:"currency",currency:currency||"ARS"}).format(n)
 if(!policy)return <section className={s.extraSection}><small role="alert">Elegí una política activa para confirmar la reserva.</small></section>
 const review=priceReady?policyReview(policy,total):null, rules=Array.isArray(policy.cancellation_rules)?[...policy.cancellation_rules].sort((a,b)=>Number(b.min_days_before||0)-Number(a.min_days_before||0)):[]
 return <section className={s.extraSection} aria-label="Condiciones y anticipo"><div className={s.dailyToolbar}><b>{policy.name}</b>{policy.is_default&&<small>Predeterminada</small>}</div>{policy.description&&<small>{policy.description}</small>}
 <b>Condiciones de cancelación</b>{rules.length?rules.map((rule,i)=><div key={i} className={s.policyFact}><span>{Number(rule.min_days_before)>0?"Con "+rule.min_days_before+" días o más de anticipación":"Fuera de plazo"}</span><b>{chargeLabel(rule,policy.currency||currency)}</b></div>):<small>Sin reglas de cancelación cargadas.</small>}
 <div className={s.policyFact}><span>No presentación</span><b>{chargeLabel(policy.no_show_rule,policy.currency||currency)}</b></div><div className={s.policyFact}><span>Salida anticipada</span><b>{chargeLabel(policy.early_checkout_rule,policy.currency||currency)}</b></div>
 <b>Anticipo y saldo</b>{review?.valid?<><div className={s.policyFact}><span>{review.required?"Anticipo sugerido ("+review.percent+"%)":"Anticipo no exigido"}</span><b>{money(review.deposit||0)}</b></div><div className={s.policyFact}><span>Saldo tras anticipo sugerido</span><b>{money(review.remaining)}</b></div><div className={s.policyFact}><span>Total pendiente al crear sin pago</span><b>{money(review.total)}</b></div></>:<small>{priceReady?"Revisá el porcentaje de anticipo configurado.":"Importes disponibles al confirmar la tarifa."}</small>}
 <small>Importes orientativos calculados sobre el total de la reserva. No implican cobro, autorización, garantía de tarjeta ni fecha automática de débito. Los pagos efectivos se registran desde el folio.</small></section>
}
