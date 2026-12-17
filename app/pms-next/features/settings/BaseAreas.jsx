"use client"
import {useState} from "react"
import s from "./settings.module.css"

const areas=[["inventory","Inventario y compras"],["groups","Grupos y eventos"],["maintenance","Mantenimiento"]]
export default function BaseAreas({hidden,persist}){
 const [busy,setBusy]=useState(false),[error,setError]=useState("")
 async function change(id,visible){
  setBusy(true);setError("")
  try{
   await persist(current=>{
    const list=new Set(Array.isArray(current.hidden_base_areas)?current.hidden_base_areas:[])
    if(visible)list.delete(id)
    else list.add(id)
    return {hidden_base_areas:[...list]}
   },"Visibilidad actualizada para este hotel.")
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 return <section className={s.panel} style={{marginTop:16,padding:18,background:"var(--panelSolid)",border:"1px solid var(--line)",borderRadius:14}}>
  <h3>Áreas visibles del plan Base</h3>
  <p className={s.panelIntro}>Elegí qué mostrar al equipo de este hotel. Cada cambio se guarda al instante. Ocultar un área conserva los datos, las reservas, los bloqueos y las tareas en curso. Al volver a mostrarla se respetan los permisos de cada usuario.</p>
  {areas.map(([id,label])=><label key={id} style={{display:"flex",minHeight:44,alignItems:"center",gap:12,borderTop:"1px solid var(--line)"}}>
   <input type="checkbox" role="switch" style={{width:20,height:20,accentColor:"var(--accent)"}} checked={!Array.isArray(hidden)||!hidden.includes(id)} disabled={busy} onChange={e=>change(id,e.target.checked)}/>{label}
  </label>)}
  {error&&<p role="alert">{error}</p>}
 </section>
}
