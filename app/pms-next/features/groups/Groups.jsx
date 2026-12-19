"use client"
import {useEffect,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import GroupStock from "./GroupStock"
import GroupAccount from "./GroupAccount"
import {types,states,date,closed} from "./groupDesk.mjs"
import s from "./groups.module.css"

export default function Groups({propertyId,allowedViews=[],onNavigate}){
 return <Desk key={propertyId} pid={propertyId} allowedViews={allowedViews} onNavigate={onNavigate}/>
}

function Desk({pid,allowedViews,onNavigate}){
 const [rows,setRows]=useState([]),[id,select]=useState(""),[note,status]=useState(""),[busy,lock]=useState(true)
 const [version,refresh]=useState(0),[tab,show]=useState("people"),[error,fail]=useState("")
 const group=rows.find(x=>x.id===id)
 const canFinance=allowedViews.includes("dailycash")&&allowedViews.includes("finance")
 const openReservation=allowedViews.includes("reservations")&&onNavigate?rid=>onNavigate("reservations",{reservationId:Number(rid),restoreScroll:false}):null
 const planning=allowedViews.includes("planning")&&onNavigate?()=>onNavigate("planning"):null
 const tabs=[["people","Participantes"],["stock","Cupos"],...(canFinance?[["account","Cuenta grupal"]]:[]),["info","Datos del grupo"]]
 useEffect(()=>{
  let live=true
  async function read(){
   const all=[]
   for(let start=0;;start+=250){
    const {data,error}=await supabase.from("hotel_groups").select("id,name,kind,status,estimated_pax,arrival_date,departure_date,coordinator_name,notes,updated_at,hotel_group_rooming(id,guest_name,reservation_id)").eq("property_id",pid).order("created_at",{ascending:false}).order("id").range(start,start+249)
    if(!live)return
    if(error)throw error
    all.push(...data)
    if(data.length<250)break
   }
   if(live)setRows(all)
  }
  read().catch(()=>{if(live)fail("No se pudieron actualizar los grupos.")}).finally(()=>{if(live)lock(false)})
  return()=>{live=false}
 },[pid,version])
 function change(id){select(id);show("people");status("");fail("")}
 async function save(event,link=false){
  event.preventDefault()
  if(busy)return
  const form=event.currentTarget,values=Object.fromEntries(new FormData(form))
  lock(true);status("");fail("")
  try{
   if(link){
    const {error}=await supabase.rpc("hl_link_group",{pid,gid:id,num:values.num.trim()})
    if(error)throw error
    form.reset()
   }else{
    values.name=values.name.trim()
    if(!values.name)throw Error("Ingresá el nombre del grupo.")
    if(values.departure_date<values.arrival_date)throw Error("Revisá las fechas del grupo.")
    const table=supabase.from("hotel_groups")
    const query=group?table.update(values).eq("property_id",pid).eq("id",id).eq("updated_at",group.updated_at):table.insert({...values,property_id:pid})
    const {data,error}=await query.select("id").maybeSingle()
    if(error||!data)throw Error(error?.message||"El grupo cambió. Volvé a cargar los datos.")
    select(data.id);show("people")
   }
   status(link?"Reserva vinculada.":"Grupo guardado.");refresh(v=>v+1)
   window.dispatchEvent(new CustomEvent("hl:group-stock",{detail:{propertyId:pid}}))
  }catch(e){fail(e?.message||"No se pudo guardar.");lock(false)}
 }
 return <div className={s.desk}>
  <header className={s.top}><div><h2>Grupos y eventos</h2><p>Participantes, habitaciones y cuenta del grupo.</p></div>
   <div className={s.actions}><select disabled={busy} aria-label="Grupo o evento" value={id} onChange={e=>change(e.target.value)}>
    <option value="">Elegir grupo o evento</option>
    {rows.map(g=><option key={g.id} value={g.id}>{g.name} · {date(g.arrival_date)} · {states[g.status]}</option>)}
   </select><button className={s.primary} type="button" disabled={busy} onClick={()=>change("")}>Nuevo grupo</button></div>
  </header>
  {error&&<p role="alert">{error}</p>}{(busy||note)&&<p role="status">{busy?"Actualizando…":note}</p>}
  {group&&<>
   <div className={s.banner}><div><span>{types[group.kind]} · {states[group.status]}</span><h2>{group.name}</h2></div>
    <div><span>Estadía</span><b>{date(group.arrival_date)} al {date(group.departure_date)}</b></div>
    <div><span>Personas previstas</span><b>{group.estimated_pax}</b></div>
    <div><span>Reservas vinculadas</span><b>{new Set(group.hotel_group_rooming?.map(m=>m.reservation_id).filter(Boolean)).size}</b></div>
   </div>
   <nav className={s.tabs} aria-label="Detalle del grupo">{tabs.map(([key,label])=><button type="button" key={key} aria-pressed={key===tab} disabled={busy} onClick={()=>{show(key);fail("");status("")}}>{label}</button>)}</nav>
   {tab==="stock"&&<GroupStock key={id} {...{pid,group}} onPlanning={planning}/>}
   {tab==="account"&&canFinance&&<GroupAccount key={id} {...{pid,group}} onOpen={openReservation}/>}
   {tab==="people"&&<section className={s.card}>
    <h3>Participantes y reservas</h3>
    {!closed(group)&&<><form className={s.link} onSubmit={e=>save(e,true)}>
     <label>Número de reserva existente<input name="num" required maxLength={100} placeholder="Número de reserva"/></label>
     <button className={s.primary} disabled={busy}>Vincular reserva</button>
    </form><p>Vincular una reserva existente conserva sus cargos y los cupos disponibles. Para tomar un cupo, elegilo en Nueva reserva.</p></>}
    {!group.hotel_group_rooming?.length&&<p>Todavía no hay participantes vinculados.</p>}
    {group.hotel_group_rooming?.map(m=><div key={m.id} className={s.row}><b>{m.guest_name}</b>
     {m.reservation_id&&openReservation?<button type="button" onClick={()=>openReservation(m.reservation_id)}>Ver reserva</button>:<span>{m.reservation_id?"Con reserva":"Sin reserva"}</span>}
    </div>)}
   </section>}
  </>}
  {(!id||group&&tab==="info")&&<section className={s.card}>
   <h3>{group?"Datos del grupo":"Nuevo grupo o evento"}</h3>
   <p>Guardá los datos y después reservá habitaciones en Cupos. Las fechas por sí solas no descuentan disponibilidad.</p>
   <form key={id} className={s.fields} onSubmit={e=>save(e)}>
    <label className={s.wide}>Nombre<input required maxLength={160} name="name" defaultValue={group?.name}/></label>
    <label>Tipo<select name="kind" defaultValue={group?.kind}>{Object.entries(types).map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>
    <label>Estado<select name="status" defaultValue={group?.status}>{Object.entries(states).map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>
    <label>Personas<input name="estimated_pax" type="number" required min={1} defaultValue={group?.estimated_pax||1}/></label>
    <label>Desde<input type="date" required name="arrival_date" defaultValue={group?.arrival_date}/></label>
    <label>Hasta<input type="date" required name="departure_date" defaultValue={group?.departure_date}/></label>
    <label className={s.wide}>Responsable<input name="coordinator_name" defaultValue={group?.coordinator_name}/></label>
    <label className={s.wide}>Notas<textarea name="notes" rows={3} defaultValue={group?.notes}/></label>
    {group&&<p className={s.wide}>Finalizar o cancelar libera los cupos restantes. Las reservas vinculadas conservan su estado.</p>}
    <div className={s.actions}>{group&&<button type="button" disabled={busy} onClick={()=>show("people")}>Cancelar edición</button>}
     <button className={s.primary} disabled={busy}>{group?"Guardar cambios":"Crear grupo"}</button></div>
   </form>
  </section>}
 </div>
}
