"use client"
import {useEffect,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import s from "../inventory/desk.module.css"

const types={group:"Grupo",event:"Evento",tour:"Excursión",corporate:"Empresa",crew:"Tripulación"}
const states={prospect:"Consulta",tentative:"Tentativo",confirmed:"Confirmado",in_house:"En el hotel",completed:"Finalizado",cancelled:"Cancelado"}
export default function Groups({propertyId}){return <Desk key={propertyId} pid={propertyId}/>}
function Desk({pid}){
 const [rows,setRows]=useState([]),[id,select]=useState(""),[note,status]=useState(""),[busy,lock]=useState(true),[version,refresh]=useState(0)
 const group=rows.find(x=>x.id===id)
 useEffect(()=>{
  let live=true
  supabase.from("hotel_groups").select("id,name,kind,status,estimated_pax,arrival_date,departure_date,coordinator_name,notes,hotel_group_rooming(id,guest_name,reservation_id)").eq("property_id",pid).order("created_at",{ascending:false}).then(({data,error})=>{
   if(!live)return
   if(error)status(error.message)
   else setRows(data||[])
   lock(false)
  })
  return()=>{live=false}
 },[pid,version])
 async function save(event,link=false){
  event.preventDefault()
  const form=event.currentTarget,values=Object.fromEntries(new FormData(form))
  lock(true);status("")
  try{
   if(link){
    const {error}=await supabase.rpc("hl_link_group",{pid,gid:id,num:values.num})
    if(error)throw error
    form.reset()
   }else{
    if(!values.name.trim())throw new Error("Ingresá el nombre del grupo.")
    if(values.departure_date<values.arrival_date)throw new Error("Revisá las fechas del grupo.")
    const table=supabase.from("hotel_groups")
    const {data,error}=await (group?table.update(values).eq("property_id",pid).eq("id",id):table.insert({...values,property_id:pid})).select("id").single()
    if(error)throw error
    select(data.id)
   }
   status(link?"Reserva vinculada.":"Grupo guardado.");refresh(v=>v+1)
  }catch(e){status(e.message);lock(false)}
 }
 return <div className={s.desk}><div className={s.row}><select disabled={busy} aria-label="Grupo o evento" value={id} onChange={e=>{select(e.target.value);status("")}}><option value="">Nuevo grupo o evento</option>{rows.map(g=><option key={g.id} value={g.id}>{g.name} · {g.arrival_date} · {states[g.status]}</option>)}</select><button disabled={busy} onClick={()=>{select("");status("")}}>Nuevo</button></div>
 <div role="status">{busy?"Actualizando…":note}</div>
 <section><h3>{group?.name||"Nuevo grupo o evento"}</h3><p>Las fechas y el estado del grupo son informativos. La disponibilidad y los cobros se manejan desde cada reserva.</p>
 <form key={id} onSubmit={e=>save(e)}>
 <label>Nombre<input required maxLength={160} name="name" defaultValue={group?.name}/></label>
 <label>Tipo<select name="kind" defaultValue={group?.kind}>{Object.entries(types).map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>
 <label>Estado<select name="status" defaultValue={group?.status}>{Object.entries(states).map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>
 <label>Personas<input name="estimated_pax" type="number" required min={1} defaultValue={group?.estimated_pax||1}/></label>
 <label>Desde<input type="date" required name="arrival_date" defaultValue={group?.arrival_date}/></label>
 <label>Hasta<input type="date" required name="departure_date" defaultValue={group?.departure_date}/></label>
 <label>Responsable<input name="coordinator_name" defaultValue={group?.coordinator_name}/></label>
 <label>Notas<input name="notes" defaultValue={group?.notes}/></label>
 <button disabled={busy}>Guardar</button></form></section>
 {group&&<section><h3>Participantes y reservas</h3>{group.hotel_group_rooming?.map(m=><div key={m.id} className={s.line}><b>{m.guest_name}</b>{m.reservation_id?"Con reserva":"Sin reserva"}</div>)}
 {!["completed","cancelled"].includes(group.status)&&<form onSubmit={e=>save(e,true)}><label>Número de reserva existente<input name="num" required/></label><button disabled={busy}>Vincular reserva</button></form>}</section>}</div>
}
