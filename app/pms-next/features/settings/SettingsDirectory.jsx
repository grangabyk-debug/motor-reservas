"use client"
import{useState}from"react"
import{groupedSettings}from"./settingsDirectoryModel.mjs"
import d from"./settingsDirectory.module.css"
export default function SettingsDirectory({tabs,active,onChoose,busy,children}){
 const[query,setQuery]=useState(""),groups=groupedSettings(tabs,query),count=groups.reduce((n,g)=>n+g.items.length,0),label=tabs.find(([id])=>id===active)?.[1]||"Configuración"
 return <div className={d.layout}><aside className={d.sidebar}><header><b>Ajustes del alojamiento</b><div className={d.search}><input type="search" aria-label="Buscar en configuración" placeholder="Buscar un ajuste" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button type="button" aria-label="Limpiar búsqueda" onClick={()=>setQuery("")}>×</button>}</div><small role="status">{query?`${count} resultados`:`${tabs.length} secciones`}</small></header><nav aria-label="Configuración general">{groups.map(g=><section key={g.label}><h3>{g.label}</h3>{g.items.map(([id,name])=><button key={id} type="button" aria-current={active===id?"page":undefined} disabled={busy} onClick={()=>onChoose(id)}>{name}</button>)}</section>)}{!groups.length&&<p>No hay resultados. Probá con camas, IVA, horarios o permisos.</p>}</nav></aside><main className={d.content}><div className={d.path}>Configuración <span> / </span> <b>{label}</b></div>{children}</main></div>
}
