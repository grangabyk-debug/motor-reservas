"use client"
import{useEffect,useMemo,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import PmsViewportDialog from"../../components/system/PmsViewportDialog"
import s from"./planningGroupsPanel.module.css"

const states={prospect:"Consulta",tentative:"Tentativo",confirmed:"Confirmado",in_house:"Alojado",completed:"Finalizado",cancelled:"Cancelado",firm:"Firme",released:"Liberado"}
const intersects=(row,start,end)=>row.arrival_date&&row.departure_date&&row.arrival_date<end&&row.departure_date>start
const displayDate=d=>d?String(d).split("-").reverse().join("/"):"—"
const nextDay=d=>new Date(Date.parse(d+"T12:00:00Z")+86400000).toISOString().slice(0,10)
async function allRows(query){const rows=[];for(let offset=0;;offset+=500){const{data,error}=await query().range(offset,offset+499);if(error)throw error;rows.push(...(data||[]));if(!data||data.length<500)return rows}}

export default function PlanningGroupsPanel({propertyId,days,onClose,onManage,initialDay="",today,refreshCounts}){
 const[start,end]=[days[0],nextDay(days.at(-1))]
 const[result,setResult]=useState(null),[error,setError]=useState(""),[day,setDay]=useState(initialDay),[query,setQuery]=useState(""),[revision,setRevision]=useState(0)
 useEffect(()=>{let live=true;setResult(null);setError("");(async()=>{try{
  const [groups,blocks]=await Promise.all([
   allRows(()=>supabase.from("hotel_groups").select("id,name,kind,status,estimated_pax,arrival_date,departure_date,coordinator_name,hotel_group_rooming(id,room_id,reservation_id,status)").eq("property_id",propertyId).not("status","in","(cancelled,completed)").order("id")),
   allRows(()=>supabase.from("hotel_group_inventory_blocks").select("id,group_id,room_type,quantity,arrival_date,departure_date,status,release_date").eq("property_id",propertyId).neq("status","released").lt("arrival_date",end).gt("departure_date",start).order("id"))
  ])
  if(live)setResult({groups,blocks:blocks.filter(b=>!b.release_date||b.release_date>=today)})
 }catch(e){if(live)setError(e.message||"No se pudieron cargar grupos y cupos.")}})();return()=>{live=false}},[propertyId,start,end,revision,today])
 const list=useMemo(()=>{if(!result)return[];const from=day||start,to=day?nextDay(day):end,term=query.toLocaleLowerCase("es").trim();return result.groups.flatMap(group=>{
  const blocks=result.blocks.filter(block=>block.group_id===group.id&&intersects(block,from,to))
  if(!blocks.length&&!intersects(group,from,to))return[]
  if(term&&!String(group.name+" "+(group.coordinator_name||"")+" "+blocks.map(b=>b.room_type).join(" ")).toLocaleLowerCase("es").includes(term))return[]
  return[{...group,blocks}]
 })},[result,day,start,end,query])
 return <PmsViewportDialog width={600} label="Grupos y cupos del Planning" onClose={onClose}>
  <div className={s.panel}><header><div><h2>Grupos y cupos</h2><p>{displayDate(start)} → {displayDate(end)} · Inventario comercial</p></div><button type="button" onClick={()=>{setRevision(v=>v+1);refreshCounts?.()}}>Actualizar</button></header>
  <div className={s.filters}><input type="search" aria-label="Buscar grupos" placeholder="Grupo, coordinador o categoría" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Filtrar fecha" value={day} onChange={e=>setDay(e.target.value)}><option value="">Período completo</option>{days.map(d=><option key={d} value={d}>{displayDate(d)}</option>)}</select></div>
  {error?<p role="alert">{error}</p>:!result?<p role="status">Cargando grupos y cupos…</p>:!list.length?<p>No hay grupos ni cupos activos para esta selección.</p>:list.map(group=>{const rooming=(group.hotel_group_rooming||[]).filter(row=>row.status!=="cancelled"),assigned=rooming.filter(row=>row.room_id||row.reservation_id).length;return <article key={group.id} className={s.group}><div className={s.title}><div><h3>{group.name}</h3><small>{displayDate(group.arrival_date)} → {displayDate(group.departure_date)} · {group.estimated_pax||0} pax estimados</small></div><span>{states[group.status]||group.status}</span></div><p>Rooming del grupo: {assigned} de {rooming.length} integrantes vinculados</p>{group.blocks.map(block=><div className={s.block} key={block.id}><div><b>{block.room_type}</b><small>{displayDate(block.arrival_date)} → {displayDate(block.departure_date)}{block.release_date?" · Liberación "+displayDate(block.release_date):""}</small></div><strong>{block.quantity} · {states[block.status]||block.status}</strong></div>)}</article>})}
  <p className={s.hint}>Los cupos por categoría se muestran por separado de las habitaciones físicas. La disponibilidad operativa del calendario se mantiene tal como la valida el PMS.</p>
  {onManage?<button type="button" className={s.primary} onClick={onManage}>Abrir Grupos y eventos</button>:null}</div>
 </PmsViewportDialog>
}
