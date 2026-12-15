"use client"
import{useMemo,useState}from"react"
import{dashboardForecast}from"./dashboardForecastModel.mjs"
import s from"./dashboardForecast.module.css"
const fmt=date=>new Intl.DateTimeFormat("es-AR",{day:"2-digit",month:"2-digit",timeZone:"UTC"}).format(new Date(date+"T12:00:00Z"))
export default function DashboardForecast({data,onPlanning}){
 const[period,setPeriod]=useState(14),[matrix,setMatrix]=useState(true)
 const result=useMemo(()=>data.forecastReady?dashboardForecast(data.forecastRooms,data.forecastReservations,data.forecastStart,period):null,[data.forecastReady,data.forecastRooms,data.forecastReservations,data.forecastStart,period])
 return <article className={s.panel} aria-label="Previsión de ocupación"><header><div><h2>Previsión de ocupación</h2><p>Habitaciones físicas asignadas · próximas noches</p></div><div className={s.actions}><button type="button" aria-pressed={period===7} onClick={()=>setPeriod(7)}>7 días</button><button type="button" aria-pressed={period===14} onClick={()=>setPeriod(14)}>14 días</button>{onPlanning&&<button type="button" onClick={onPlanning}>Planning ↗</button>}</div></header>
 {!result?<p className={s.empty}>{data.forecastError||data.error?"No se pudo cargar la previsión.":"Cargando previsión…"}</p>:<><div className={s.metrics}><div><small>Ocupación media prevista</small><b>{result.pct==null?"—":result.pct+"%"}</b></div><div><small>Noches de habitación asignadas</small><b>{result.nights}</b></div><div><small>Capacidad física del período</small><b>{result.capacity}</b></div></div>
 <div className={s.chart} aria-label="Ocupación por día">{result.days.map((d,i)=><div key={d.date} className={s.day} data-today={i===0?"true":undefined}><b>{d.pct==null?"—":d.pct+"%"}</b><div className={s.track} title={`${fmt(d.date)} · ${d.reserved}/${d.total} habitaciones asignadas`}><i style={{height:`${d.pct??0}%`}}/></div><small>{fmt(d.date)}</small></div>)}</div>
 <div className={s.matrixHeader}><b>Ocupación por categoría</b><button type="button" aria-expanded={matrix} onClick={()=>setMatrix(v=>!v)}>{matrix?"Ocultar":"Mostrar"}</button></div>
 {matrix&&<div className={s.tableWrap}><table><thead><tr><th>Categoría</th>{result.days.map(d=><th key={d.date}>{fmt(d.date)}</th>)}</tr></thead><tbody>{result.categories.map(name=><tr key={name}><th>{name}</th>{result.days.map(d=>{const c=d.categories.find(x=>x.name===name);return <td key={d.date} data-full={c.total>0&&c.reserved===c.total?"true":undefined}>{c.reserved}/{c.total}</td>})}</tr>)}</tbody></table>{!result.categories.length&&<p className={s.empty}>No hay habitaciones activas.</p>}</div>}
 <p className={s.note}>Período {fmt(result.days[0].date)}–{fmt(result.days.at(-1).date)}. No incluye cupos sin habitación asignada ni bloqueos como ventas. No equivale a disponibilidad comercial, ingresos ni cobros.</p>{(data.error||data.forecastError)&&<p role="status" className={s.note}>Última previsión cargada; la actualización no pudo completarse.</p>}</>}
 </article>
}
