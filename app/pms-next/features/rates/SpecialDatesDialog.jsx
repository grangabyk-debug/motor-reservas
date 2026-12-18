"use client"
import {useLayoutEffect,useRef,useState} from "react"
import {recordedReview} from "./specialDatesModel.mjs"
import s from "./specialDates.module.css"

const dateLabel=d=>new Intl.DateTimeFormat("es-AR",{day:"numeric",month:"short",timeZone:"UTC"}).format(new Date(d+"T12:00:00Z"))
const monthLabel=d=>new Intl.DateTimeFormat("es-AR",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(d+"T12:00:00Z"))
const period=(from,to)=>from===to?dateLabel(from):dateLabel(from)+" – "+dateLabel(to)
const monthKey=d=>d.slice(0,7)

export default function SpecialDatesDialog({events,settings,upcomingReviews,canReview,disabled,canOlivia,onClose,onView,onEdit,onManual,onReview,onAsk}){
 const panel=useRef(null),title=useRef(null),busyRef=useRef(false)
 const [pending,setPending]=useState(""),[error,setError]=useState(""),[filter,setFilter]=useState("all")
 useLayoutEffect(()=>{const node=panel.current;if(!node)return;node.showModal();title.current?.focus({preventScroll:true});return()=>{if(node.open)node.close()}},[])
 const missing=new Set((upcomingReviews||[]).filter(e=>e.review.missing>0).map(e=>e.key)),isReviewed=e=>recordedReview(e,settings)&&!missing.has(e.key)
 const visible=events.filter(e=>filter==="all"||filter==="pending"&&!isReviewed(e)||filter==="reviewed"&&isReviewed(e))
 async function mark(event,reviewed){
  if(busyRef.current)return
  setError("");busyRef.current=true;setPending(event.key)
  try{await onReview(event,reviewed)}catch(e){setError(e?.message||"No se pudo guardar la revisión.")}
  finally{busyRef.current=false;setPending("")}
 }
 return <dialog className={s.dialog} ref={panel} aria-labelledby="special-dates-title" onCancel={e=>{e.preventDefault();if(!pending)onClose()}}>
  <header className={s.header}><div><h2 tabIndex={-1} ref={title} id="special-dates-title">Fechas especiales</h2><p>Feriados nacionales de Argentina y sus períodos comerciales.</p></div><button type="button" className={s.close} aria-label="Cerrar fechas especiales" disabled={!!pending} onClick={onClose}>×</button></header>
  <div className={s.body}>
   <div className={s.toolbar}><div role="group" aria-label="Filtrar fechas especiales">{[["all","Todas"],["pending","Por revisar"],["reviewed","Revisadas"]].map(([id,label])=><button type="button" key={id} aria-pressed={filter===id} disabled={!!pending} onClick={()=>setFilter(id)}>{label}</button>)}</div><span>Próximos 12 meses</span></div>
   {error&&<div role="alert" className={s.error}>{error}</div>}
   {!visible.length&&<p className={s.empty}>No hay fechas en esta selección. Solo se incluyen feriados de referencia oficial.</p>}
   {visible.map((event,i)=>{
    const reviewed=isReviewed(event),soon=event.daysUntil<=45
    return <div key={event.key}>
     {(i===0||monthKey(event.from)!==monthKey(visible[i-1].from))&&<h3 className={s.month}>{monthLabel(event.from)}</h3>}
     <article className={s.event} data-soon={soon&&!reviewed}>
      <div className={s.date}><b>{Number(event.holidays[0].date.slice(-2))}</b><small>{new Intl.DateTimeFormat("es-AR",{month:"short",timeZone:"UTC"}).format(new Date(event.holidays[0].date+"T12:00:00Z")).replace(".","")}</small></div>
      <div className={s.content}><div className={s.eventHead}><strong>{event.name}</strong><span className={s.status} data-reviewed={reviewed}>{reviewed?"Revisada":missing.has(event.key)?"Faltan tarifas":soon?event.daysUntil===0?"En curso":"En "+event.daysUntil+" días":"Por revisar"}</span></div>
       <span>{period(event.from,event.to)} · {event.longWeekend?"Fin de semana largo":event.holidays.length>1?"Fechas especiales":"Feriado"}</span>
       <small>{event.holidays.map(h=>dateLabel(h.date)+" "+h.name+(h.kind==="nonworking"?" (no laborable)":"")).join(" · ")}</small>
       <div className={s.nights}><b>Noches sugeridas:</b> {period(event.nightFrom,event.nightTo)} <span>· editables</span></div>
       <div className={s.actions}>
        <button className={s.primary} type="button" disabled={!!pending||disabled} onClick={()=>onEdit(event)}>Editar tarifas</button>
        <button className={s.secondary} type="button" disabled={!!pending||disabled} onClick={()=>onView(event)}>Ver en matriz</button>
        {canReview&&<button className={s.secondary} type="button" disabled={!!pending||disabled} onClick={()=>mark(event,!reviewed)}>{pending===event.key?"Guardando…":reviewed?"Reabrir revisión":"Marcar revisada"}</button>}
        {canOlivia&&<button className={s.olivia} type="button" disabled={!!pending} onClick={()=>onAsk(event)}>✦ Consultar a OlivIA</button>}
       </div>
      </div>
     </article>
    </div>
   })}
   <p className={s.note}>Las noches sugeridas son editables, no son nuevos feriados. Marcar como revisada conserva las tarifas vigentes y exige que todas las noches tengan tarifa o cierre de venta. No se envían notificaciones ni se cambian precios automáticamente. Las fechas sin confirmación oficial no se incluyen. <a href="https://www.argentina.gob.ar/feriados" target="_blank" rel="noreferrer">Calendario oficial</a> · <a href="https://www.argentina.travel/novedades/feriados-en-argentina-2027-calendario-para-planificar-tu-viaje" target="_blank" rel="noreferrer">Referencia 2027</a></p>
  </div>
  <footer className={s.footer}><button type="button" disabled={!!pending||disabled} onClick={onManual}>Editar otro intervalo</button><button type="button" disabled={!!pending} onClick={onClose}>Cerrar</button></footer>
 </dialog>
}
