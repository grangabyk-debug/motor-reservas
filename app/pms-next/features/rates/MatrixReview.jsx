import {rowLabels,fieldValue} from "./matrixEdits.mjs"
import {resolveNight} from "./rateMatrixModel.mjs"
import s from "./rates.module.css"
import ui from "./matrix.module.css"

const value=(k,v)=>v==null?"Sin tarifa":typeof v==="boolean"?(v?"Sí":"No"):k==="max_stay"&&!v?"Sin límite":new Intl.NumberFormat("es-AR").format(v)
export default function MatrixReview({edit,draft,saving,error,patch,rooms,index,today,selectedDays,currency}){
 const {plan,review,changes}=edit
 if(!plan&&!edit.batching)return null
 const rows=Object.values(changes).sort((a,b)=>a.day.localeCompare(b.day))
 const busy=!!saving
 if(!plan&&!review)return <div className={ui.pending} role="status"><b>{draft.ids.length} hab. · {new Set(rows.map(r=>r.day)).size} fechas · {rows.length} celdas con cambios</b>
 <button disabled={busy} onClick={edit.reset}>Descartar</button>
 <button className={s.primary} disabled={busy} onClick={()=>edit.run()}>{busy?"Revisando…":"Revisar cambios"}</button></div>
 const close=()=>review?edit.back():edit.reset()
 return <aside className={s.editor} role="dialog" aria-label="Cambios de la matriz" onKeyDown={e=>{if(e.key==="Escape"&&!busy)close()}}>
 <div className={s.editorHead}><h3>{plan?"Disponibilidad del plan":"Revisar cambios · "+currency}</h3><button autoFocus onClick={close} disabled={busy}>{review?"Volver":"Cerrar ×"}</button></div>
 <div className={s.editorBody}>{plan?<><h4>{plan.name}</h4>
 <p>Se aplica a {plan.room_type||"todas las categorías de este plan"}. La tarifa base y los otros planes se conservan.</p>
 {review?<><b>{draft.closed?"Cerrar venta":"Reabrir venta"} · {review.delta.length} fechas</b><p>{review.delta.join(", ")}</p></>:<fieldset className={ui.planFields} disabled={busy}>
 <label className={s.field}>Acción<select value={String(draft.closed)} onChange={e=>patch({closed:e.target.value==="true"})}><option value="true">Cerrar venta</option><option value="false">Reabrir venta</option></select></label>
 <div className={s.formGrid}>{["from","to"].map((k,i)=><label className={s.field} key={k}>{i?"Hasta inclusive":"Desde"}<input type="date" value={draft[k]} min={i?draft.from:today>plan.valid_from?today:plan.valid_from} max={plan.valid_to} onChange={e=>patch({[k]:e.target.value})}/></label>)}</div>
 <div className={s.weekdays}>{[1,2,3,4,5,6,0].map((n,i)=><button key={n} aria-pressed={draft.weekdays.includes(n)} onClick={()=>patch({weekdays:draft.weekdays.includes(n)?draft.weekdays.filter(v=>v!==n):[...draft.weekdays,n]})}>{["Lu","Ma","Mi","Ju","Vi","Sá","Do"][i]}</button>)}</div>
 <p>{selectedDays.length} fechas · Vigencia del {plan.valid_from} al {plan.valid_to}</p></fieldset>}</>:<>
 <p>{draft.ids.length} habitaciones · {new Set(rows.map(r=>r.day)).size} fechas. Las reservas existentes conservan sus importes.</p>
 {rows.map(({day,id,values})=>{
  const r=rooms.find(x=>x.id===id)
  if(!r)return null
  const night=resolveNight(r,day,index)
  return <article className={s.historyItem} key={id+":"+day}><b>{r.nombre} · {r.tipo} · {day}</b>
  {Object.entries(values).map(([k,v])=><p key={k}>{rowLabels[k]} · {value(k,fieldValue(night,k,edit.final))} → <b>{value(k,v)}</b></p>)}</article>
 })}</>}{error&&<p role="alert">{error}</p>}</div>
 <footer><button className={s.primary} disabled={busy||!!plan&&!selectedDays.length} onClick={()=>edit.run(selectedDays)}>{busy?"Procesando…":review?"Confirmar cambios":"Revisar cambios"}</button></footer>
 </aside>
}
