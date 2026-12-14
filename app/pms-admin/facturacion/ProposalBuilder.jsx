"use client"
import{useState,useMemo}from"react"
import{ADDONS,normalizeQuote}from"../../marketing/planQuote.mjs"
import{makeProposal,proposalText}from"../../../lib/platformBilling/commercialProposal.mjs"
import s from"./billing.module.css"
const money=n=>new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS",maximumFractionDigits:2}).format(n)
const cents=v=>/^\d+(?:[.,]\d{1,2})?$/.test(v)?Math.round(Number(v.replace(",","."))*100):NaN
export default function ProposalBuilder(){
 const[name,setName]=useState(""),[rooms,setRooms]=useState("10"),[extras,setExtras]=useState([]),[custom,setCustom]=useState(""),[once,setOnce]=useState(""),[concept,setConcept]=useState(""),[feedback,setFeedback]=useState("")
 const quote=useMemo(()=>normalizeQuote(rooms,extras),[rooms,extras]),monthly=custom===""?(quote?.subtotal??NaN)*100:cents(custom)
 let proposal=null;try{proposal=makeProposal({propertyName:name,rooms:Number(rooms),extras,monthlyCents:monthly,oneTimeCents:once===""?0:cents(once),concept})}catch{}
 async function copy(){if(!proposal)return;try{await navigator.clipboard.writeText(proposalText(proposal));setFeedback("Detalle copiado.")}catch{setFeedback("No pudimos copiar. Seleccioná el detalle del borrador.")}}
 return <section className={s.card}><div className={s.top}><div><h2>Armar propuesta comercial</h2><p>Starter, adicionales y condiciones a medida. El borrador no contrata ni cobra.</p></div></div>
 <div className={s.proposalFields}><label>Nombre del alojamiento<input value={name} maxLength={160} onChange={e=>setName(e.target.value)} placeholder="Nombre del cliente"/></label><label>Habitaciones<input type="number" min="1" max="1000" value={rooms} onChange={e=>setRooms(e.target.value)}/></label></div>
 <div className={s.proposalTotal}><span>Starter · {quote?.rooms||"—"} habitaciones</span><strong>{quote?.base!=null?money(quote.base)+" / mes":"A cotizar"}</strong></div>
 <details className={s.proposalDetails}><summary>Agregar módulos ({extras.length})</summary><div className={s.proposalModules}>{ADDONS.map(a=><label key={a.id}><input type="checkbox" checked={extras.includes(a.id)} onChange={e=>setExtras(v=>e.target.checked?[...v,a.id]:v.filter(id=>id!==a.id))}/><span><b>{a.name}</b><small>{a.status} · sujeto a confirmación</small></span><strong>{money(a.monthly)}</strong></label>)}</div></details>
 <div className={s.proposalFields}><label>Abono mensual acordado (ARS)<input inputMode="decimal" value={custom} onChange={e=>setCustom(e.target.value)} placeholder={quote?.subtotal!=null?String(quote.subtotal):"Ingresá el importe"}/></label><label>Pago único opcional (ARS)<input inputMode="decimal" value={once} onChange={e=>setOnce(e.target.value)} placeholder="0"/></label>{once&&<label>Concepto del pago único<input maxLength={200} value={concept} onChange={e=>setConcept(e.target.value)} placeholder="Ej.: implementación o asesoramiento"/></label>}</div>
 <div className={s.proposalTotal}><span>Abono mensual propuesto</span><strong>{Number.isFinite(monthly)?money(monthly/100):"—"}</strong></div>
 {extras.length>0&&<p className={s.note}>Los módulos aún en desarrollo o validación no se habilitan ni cobran automáticamente.</p>}
 <div className={s.top}><button type="button" disabled={!proposal} onClick={copy}>Copiar propuesta</button><small>El enlace de pago se habilitará al completar el circuito comercial.</small></div>
 {feedback&&<p role="status">{feedback}</p>}{proposal&&<details className={s.proposalDetails}><summary>Ver detalle para el cliente</summary><pre className={s.proposalPreview}>{proposalText(proposal)}</pre></details>}
 </section>
}
