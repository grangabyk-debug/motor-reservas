"use client"
import{useMemo}from"react"
import{splitStayCandidates}from"./splitStayModel.mjs"
import s from"./reservationCategory.module.css"
const date=v=>String(v||"").split("-").reverse().join("/")
export default function ReservationSplitStayOptions({snapshot,start,end,guests,formatNet,onSelect,disabled}){
 const result=useMemo(()=>snapshot?splitStayCandidates({...snapshot,start,end,guests}):null,[snapshot,start,end,guests])
 if(!result||["continuous","short","invalid"].includes(result.kind))return null
 return <section className={s.extraSection} aria-label="Alternativas de estadía dividida"><b>Alternativas con cambio de habitación</b>
 {result.kind==="found"?<><small>No hay una unidad continua para todos los huéspedes. Estas combinaciones cubren la estadía sin noches faltantes, con un cambio de habitación. Cada tramo tendrá su propia reserva y folio.</small>{result.options.map((o,i)=><div className={s.splitOption} key={i}><div className={s.policyFact}><b>Alternativa {i+1}</b><strong>{formatNet(o.net)}</strong></div>{o.segments.map(t=><div key={t.roomId} className={s.policyFact}><span>{date(t.start)} → {date(t.end)} · {t.nights} noche(s)</span><b>Hab. {t.name||t.roomId} · {t.category}</b></div>)}<small>Tarifa base, sin extras ni descuentos.</small>{onSelect&&<button type="button" disabled={disabled} className={s.addPrimary} onClick={()=>onSelect(o)}>Elegir estos dos tramos</button>}</div>)}</>:<small>{result.kind==="limit"?"La búsqueda de dos tramos admite hasta 30 noches y 250 habitaciones.":"No se encontró una combinación de dos habitaciones que cubra estas fechas y capacidad con las tarifas y restricciones consultadas."}</small>}
 {onSelect?<small>Los dos tramos se guardan juntos al confirmar. Después se gestionan por separado.</small>:<small>Consulta orientativa. La selección se realiza desde Estadía.</small>}</section>
}
