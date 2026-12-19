import {calendarSummary} from "./planBatch.mjs"
import {localLink} from "../../../../lib/propertyPaths.mjs"
import {useState} from "react"
import {boardLabel} from "./boardBasis.mjs"
import ui from "./matrix.module.css"
import s from "./rates.module.css"

export default function PlanDirectory({canLinkPlan,rows,today,loading,busy,edit,policies,pricing,amount,modes,error,templates}){
 const [q,search]=useState(""),[sort,order]=useState("name"),[hide,hideExpired]=useState(false),[filter,setFilter]=useState("")
 const result=rows.filter(r=>(!hide||r.valid_to>=today)&&(!filter||String(r.active)===filter)&&[r.name,r.public_name,r.promo_code].some(x=>x?.toLowerCase().includes(q.trim().toLowerCase())))
 result.sort((a,b)=>{
  const byName=a.name.localeCompare(b.name,"es",{numeric:true})
  if(sort==="name")return byName
  if(sort==="created")return (b.created_at||"").localeCompare(a.created_at||"")||byName
  return (sort==="soon"?1:-1)*a.valid_to.localeCompare(b.valid_to)||byName
 })
 function copy(row){
  edit({...row,id:undefined,quota_calendar:{},active:false,name:("Copia de "+row.name).slice(0,120),promo_code:"",application_mode:row.promo_code?"code":row.application_mode})
 }
 return <>
 <div className={ui.planTop}><button className={s.primary} disabled={loading||busy} onClick={()=>edit(null)}>＋ Nuevo plan de tarifas</button>
 <input type="search" aria-label="Buscar plan" placeholder="Nombre o código" value={q} onChange={e=>search(e.target.value)}/>
 <select aria-label="Ordenar planes" value={sort} onChange={e=>order(e.target.value)}>
 <option value="name">Orden alfabético</option><option value="created">Creación reciente</option><option value="soon">Vencimiento más próximo</option><option value="last">Vencimiento más lejano</option>
 </select>
 <select aria-label="Estado del plan" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Todos los estados</option><option value="true">Activos</option><option value="false">Inactivos</option></select>
 <label><input type="checkbox" checked={hide} onChange={e=>hideExpired(e.target.checked)}/> Ocultar vencidos</label>
 {templates}
 </div>
 <div className={ui.directory}>
 {loading?<p>Cargando planes…</p>:result.map(r=><article key={r.id}>
 <div className={ui.planHead}>
 <span className={ui.planState} data-active={r.active&&r.valid_to>=today}>{!r.active?"Inactivo":r.valid_to<today?"Vencido":r.valid_from>today?"Programado":r.price_mode!=="percent"&&r.currency!==pricing.rateCurrency?"Otra moneda":"Activo"}</span>
 <div><b>{r.name}</b><small>{r.public_name}{boardLabel(r.board_basis)} · {r.room_type||"Todas las categorías"}</small></div>
 <strong>{r.price_mode!=="percent"?(r.price_mode==="delta"?"Ajuste ":"")+amount(r.value).toLocaleString("es-AR")+" "+r.currency+"/noche":Number(r.value)+"%"}</strong>
 {canLinkPlan&&r.active&&r.valid_to>=today&&!busy&&<a href={localLink("directbooking","direct_tab=links&plan="+encodeURIComponent(r.id))} target="_blank" rel="noopener noreferrer" style={{display:"inline-flex",alignItems:"center",padding:"6px 10px",minHeight:36,border:"1px solid var(--line)",borderRadius:20,fontWeight:650,color:"var(--text)",textDecoration:"none"}} aria-label={"Crear enlace de "+r.public_name+" en otra pestaña"}>Crear enlace ↗</a>}
 <button disabled={busy} onClick={()=>edit(r)}>Editar</button>
 <button disabled={busy} onClick={()=>copy(r)} title="Crear una copia inactiva sin el código promocional ni los cupos especiales">Copiar</button>
 </div>
 <details><summary>Detalles del intervalo · {r.valid_from} a {r.valid_to}</summary>
 <div className={ui.planDetails}>
 <span>Estadía <b>{r.min_nights}–{r.max_nights} noches</b></span>
 <span>Anticipación <b>{r.min_advance}–{r.max_advance} días</b></span>
 <span>Aplicación <b>{modes[r.promo_code?"code":r.application_mode]||"Manual"} {r.promo_code}</b></span>
 {Object.keys(r.quota_calendar||{}).length>0&&<span>Cupos especiales <b>{calendarSummary(Object.keys(r.quota_calendar),r.quota_calendar)}</b></span>}
 <span>Cupo diario <b>{r.daily_quota??"Sin tope propio"}</b></span>
 <span>Personas incluidas <b>{r.included_guests}</b></span>
 <span>Política <b>{policies.find(p=>p.id===r.cancellation_policy_id)?.name||"Habitual"}</b></span>
 <span>Fechas cerradas <b>{calendarSummary(r.closed_dates||[])||"Ninguna"}</b></span>
 </div>
 </details></article>)}
 {!loading&&!result.length&&!error&&<p>No hay planes para mostrar.</p>}
 </div></>
}
