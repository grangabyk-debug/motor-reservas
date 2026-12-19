"use client"
import {useState,useEffect} from "react"
import {supabase} from "../../../../lib/supabase"
import {date,blockState,closed,holdData} from "./groupDesk.mjs"
import s from "./groups.module.css"

export default function GroupStock({pid,group,onPlanning}){
 const [info,set]=useState(null),[busy,lock]=useState(false),[revision,reload]=useState(0)
 const [error,fail]=useState(""),[note,status]=useState(""),[release,choose]=useState("")
 const gid=group.id
 useEffect(()=>{
  let live=true
  set(null);fail("");choose("")
  async function read(){
   const [stock,units,day]=await Promise.all([
    supabase.from("hotel_group_inventory_blocks").select("id,room_type,arrival_date,departure_date,quantity,status,release_date,updated_at").eq("property_id",pid).eq("group_id",gid).order("created_at",{ascending:false}),
    supabase.from("habitaciones").select("tipo").eq("property_id",pid).eq("activa",true).order("tipo"),
    supabase.rpc("hl_operational_date",{p_property_id:pid})
   ])
   if(stock.error||units.error||day.error||!day.data)throw Error()
   const categories=[...new Set(units.data.map(o=>o.tipo).filter(Boolean))]
   if(live)set({today:day.data,stock:stock.data,categories})
  }
  read().catch(()=>{if(live)fail("No pudimos consultar las categorías y los cupos del hotel.")})
  return()=>{live=false}
 },[pid,gid,revision])
 async function save(event,block){
  event.preventDefault()
  if(busy||!info)return
  lock(true);fail("");status("")
  try{
   const q=supabase.from("hotel_group_inventory_blocks")
   const change=block?q.update({status:"released"}).eq("id",block.id).eq("property_id",pid).eq("group_id",gid).eq("status",block.status).eq("quantity",block.quantity).eq("updated_at",block.updated_at):
    q.insert({...holdData(group,Object.fromEntries(new FormData(event.currentTarget)),info.today),property_id:pid})
   const {data,error}=await change.select("id").maybeSingle()
   if(error||!data)throw Error(error?.message||"El cupo cambió. Actualizá los datos.")
   status(block?"Cupo liberado. Se mantienen las reservas existentes.":"Cupo guardado. Usá las mismas fechas en Nueva reserva para tomar una habitación del grupo.")
   reload(v=>v+1)
   window.dispatchEvent(new CustomEvent("hl:group-stock",{detail:{propertyId:pid}}))
  }catch(e){fail(e?.message||"No se pudo guardar el cupo.")}
  finally{lock(false)}
 }
 const start=info&&group.arrival_date>info.today?group.arrival_date:info?.today
 const editable=info&&!closed(group)&&group.arrival_date&&group.departure_date>start
 return <section className={s.card}>
  <header className={s.heading}><h3>Cupos por categoría</h3><button onClick={()=>reload(v=>v+1)} type="button" disabled={busy}>Actualizar</button></header>
  <p>El cupo firme descuenta disponibilidad por noche hasta el vencimiento inclusive. Cada reserva creada con ese cupo utiliza una habitación.</p>
  {error&&<p role="alert">{error}</p>}{note&&<p role="status">{note}</p>}
  {!info&&!error?<p>Consultando inventario…</p>:editable?<form className={s.stock} onSubmit={save}>
   <label>Categoría<select required name="room_type" defaultValue=""><option value="">Elegir</option>{info.categories.map(name=><option key={name}>{name}</option>)}</select></label>
   <label>Habitaciones<input name="quantity" type="number" step="1" min="1" max="250" required defaultValue="1"/></label>
   <label>Ingreso<input type="date" name="arrival_date" required min={start} max={group.departure_date} defaultValue={start}/></label>
   <label>Salida<input type="date" name="departure_date" required min={start} max={group.departure_date} defaultValue={group.departure_date}/></label>
   <label>Vencimiento<input type="date" name="release_date" min={info.today} max={group.departure_date} required defaultValue={start}/></label>
   <button className={s.primary} type="submit" disabled={busy}>Reservar cupo</button>
  </form>:info&&<p>Para crear un cupo, elegí un grupo activo con al menos una noche pendiente.</p>}
  {info?.stock.length===0&&<p>Todavía no hay cupos para este grupo.</p>}
  {info?.stock.map(b=>{
   const state=blockState(b,info.today)
   return <div key={b.id} className={s.row}>
    <div><strong>{b.room_type} · {b.quantity} {b.quantity===1?"habitación":"habitaciones"}</strong>
     <small>{date(b.arrival_date)} al {date(b.departure_date)} · Vencimiento {date(b.release_date)}</small></div>
    <span className={s.pill}>{state}</span>
    {release===b.id?<div className={s.actions}><span>¿Liberar las unidades restantes?</span>
     <button disabled={busy} type="button" onClick={()=>choose("")}>Volver</button>
     <button disabled={busy} type="button" onClick={e=>save(e,b)}>Sí, liberar</button></div>:
     state==="Firme"&&<button disabled={busy} type="button" onClick={()=>choose(b.id)}>Liberar</button>}
   </div>
  })}
  {onPlanning&&info?.stock.some(b=>blockState(b,info.today)==="Firme")&&<div className={s.actions}><button type="button" onClick={onPlanning}>Ir a Planning</button><small>En Nueva reserva elegí las fechas exactas y el cupo del grupo.</small></div>}
 </section>
}
