import {holdFor,stayIssue} from "./starterStay.mjs"
import s from "./starterStay.module.css"
const date=d=>String(d).split("-").reverse().join("/")
export function HoldChoice({draft,capacity,change}){
 const hold=holdFor(draft),options=capacity?.holds||[]
 if(draft.quoteId||!hold&&!options.length)return null
 return <div className={s.option}>
  <label>Cupo de grupo<select value={hold?.id||""} onChange={e=>change(options.find(h=>h.id===e.target.value))}>
   <option value="">Reserva sin cupo de grupo</option>
   {options.map(h=><option key={h.id} value={h.id}>{h.name} · {h.category} · {h.quantity} disponibles</option>)}
   {hold&&!options.some(h=>h.id===hold.id)&&<option value={hold.id}>Revisar cupo seleccionado</option>}
  </select></label>
  {hold&&capacity&&capacity.pickup!==hold.id?<p role="alert">El cupo cambió o venció. Elegí otro cupo o continuá sin cupo de grupo.</p>:hold?<p>Una habitación de categoría {hold.category}. El cupo se descuenta al guardar la reserva.</p>:<p>Se muestran los cupos firmes que coinciden con las fechas de la estadía.</p>}
 </div>
}
export function RoomTiming({draft,setDraft,capacity,rooms,ids}){
 if(draft.quoteId||(!draft.deferRoom&&(!capacity?.can_defer||ids.length!==1)))return null
 const issue=stayIssue({...draft,deferRoom:true},ids,rooms)
 return <div className={s.option}>
  <label className={s.check}><input type="checkbox" checked={!!draft.deferRoom} disabled={!draft.deferRoom&&!!issue} onChange={e=>setDraft(d=>({...d,deferRoom:e.target.checked}))}/>Asignar el número más adelante</label>
  <p>{issue||("Usamos "+rooms[0]?.nombre+" para cotizar. Se reserva una "+rooms[0]?.tipo+" sin fijar el número. Elegilo en Planning antes del ingreso.")}</p>
 </div>
}
export function StayRoute({parts,pending,onPlanning}){
 if(pending?.length)return <div className={s.option}><strong>Habitación por asignar</strong>
  {pending.map(unit=><p key={unit.key}>{unit.category} · {date(unit.start)} al {date(unit.end)} · {unit.guests} huéspedes</p>)}
  <p>El cupo ya está reservado. Elegí el número en la fila «Sin asignar» antes del check-in.</p>
  {onPlanning&&<button type="button" onClick={onPlanning}>Ir a Planning</button>}
 </div>
 if(!parts?.length)return null
 return <div className={s.route}><strong>Una estadía · {parts.length} tramos</strong>
  <ol>{parts.map((p,i)=><li key={p.habitacion_id}><span>{i+1}</span><div><b>{p.nombre}</b><small>{date(p.fecha_entrada)} al {date(p.fecha_salida)}</small></div></li>)}</ol>
  <p>Una sola reserva y un saldo total. El cambio de habitación se gestiona desde Planning.</p>
 </div>
}
