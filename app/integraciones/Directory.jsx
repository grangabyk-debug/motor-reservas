"use client"
import {useState} from "react"
import {services,filterServices,canConfigure} from "./catalog.mjs"
import s from "./directory.module.css"

export default function Directory({modules,views=[],onNavigate,fiscal,publicCatalog=false}){
 const [query,search]=useState(""),[category,choose]=useState(""),[open,toggle]=useState(false)
 const rows=filterServices(query,category)
 return <div className={s.directory}>
  <div className={s.filters}>
   <input type="search" aria-label="Buscar integraciones" placeholder="Buscar por nombre, producto o función" value={query} onChange={e=>search(e.target.value)}/>
   <select aria-label="Categoría" value={category} onChange={e=>choose(e.target.value)}><option value="">Todas las categorías</option>{[...new Set(services.map(x=>x.category))].sort().map(c=><option key={c}>{c}</option>)}</select>
   <span role="status">{rows.length} de {services.length}</span>
  </div>
  {!rows.length&&<p>Sin coincidencias. <button onClick={()=>{search("");choose("")}}>Limpiar filtros</button></p>}
  <div className={s.grid}>{rows.map(item=>{
   const access=canConfigure(item,modules,views)
   return <article key={item.id}>
    <div className={s.meta}><span>{item.category}</span><small>{!item.permission?"En preparación":publicCatalog?(item.id==="mp"?"Sitio web en desarrollo":"En validación"):access?"Incluida en tu plan":"Requiere módulo"}</small></div>
    <h2>{item.name}</h2><p>{publicCatalog&&item.id==="arca"?"La facturación fiscal requiere acordar el alta y la configuración con el equipo.":item.description}</p>
    {item.permission&&<strong>{item.product}</strong>}
    {access&&<button type="button" aria-expanded={item.id==="arca"?open:undefined} onClick={()=>item.id==="arca"?toggle(!open):onNavigate(item.view)}>{item.id==="arca"&&open?"Cerrar configuración":"Configurar "+item.name}</button>}
    {item.id==="arca"&&access&&open&&<div className={s.fiscal}>{fiscal}</div>}
   </article>
  })}</div>
 </div>
}
