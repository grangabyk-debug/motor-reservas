"use client"
import{useMemo,useState}from"react"
import{dailyWindow,dailyCategoryMatrix}from"./reservationDailyModel.mjs"
import ReservationSplitStayOptions from"./ReservationSplitStayOptions"
import c from"./reservationCategory.module.css"
const short=day=>new Intl.DateTimeFormat("es-AR",{weekday:"short",day:"numeric",month:"short",timeZone:"UTC"}).format(new Date(day+"T12:00:00Z"))
export default function ReservationDailyCalendar({snapshot,start,end,selectedIds=[],formatNet,loading=false,guests=1}){
 const[offset,setOffset]=useState(0)
 const days=dailyWindow(start,end,offset),first=days[0],last=days.at(-1)
 const total=Math.max(0,Math.round((Date.parse(end+"T12:00:00Z")-Date.parse(start+"T12:00:00Z"))/86400000)||0),page=Math.max(0,Math.min(offset,total-1))
 const matrix=useMemo(()=>snapshot&&days.length?dailyCategoryMatrix({...snapshot,days,selectedIds}):[],[snapshot,first,last,selectedIds.join(",")])
 if(!snapshot)return <p role="status" className={c.result}>{loading?"Consultando calendario…":"Calendario no disponible. Verificá las fechas o reintentá la consulta."}</p>
 return <section className={c.dailySection} aria-label="Calendario diario de disponibilidad"><div className={c.dailyToolbar}><b>Disponibilidad por noche</b><div><button type="button" disabled={!page} onClick={()=>setOffset(Math.max(0,page-14))} aria-label="Noches anteriores">‹</button><span>{page+1}–{page+days.length} de {total}</span><button type="button" disabled={page+days.length>=total} onClick={()=>setOffset(page+14)} aria-label="Noches siguientes">›</button></div></div><p className={c.result}>Inventario físico restante (descontando las habitaciones seleccionadas) y tarifa final de referencia por noche. No garantiza disponibilidad de una misma habitación durante toda la estadía ni aplica cupos grupales, restricciones de llegada, salida o estadía mínima. La selección se confirma desde el listado.</p><div className={c.dailyScroll}><table className={c.dailyTable}><thead><tr><th scope="col">Categoría</th>{days.map(day=><th key={day} scope="col">{short(day)}</th>)}</tr></thead><tbody>{matrix.map(row=><tr key={row.key}><th scope="row">{row.name}</th>{row.cells.map((cell,i)=><td key={days[i]} data-state={!cell.free?"blocked":!cell.open?"closed":cell.minRate===null?"missing":"open"}><b>{cell.open} sin cierre</b><span>{cell.minRate===null?"—":formatNet(cell.minRate)}</span>{cell.unpriced>0&&<small>{cell.unpriced} sin tarifa</small>}{cell.closed>0&&<small>{cell.closed} cerrada(s)</small>}</td>)}</tr>)}</tbody></table></div>{!matrix.length&&<p className={c.result}>No hay categorías activas para mostrar.</p>}{!selectedIds.length&&<ReservationSplitStayOptions snapshot={snapshot} start={start} end={end} guests={guests} formatNet={formatNet}/>}</section>
}
