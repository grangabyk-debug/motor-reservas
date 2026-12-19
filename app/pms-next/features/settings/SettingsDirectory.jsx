"use client"
import {useState} from "react"
import PmsIcon from "../../components/shell/PmsIcons"
import {groupedSettings} from "./settingsDirectoryModel.mjs"
import d from "./settingsDirectory.module.css"

export default function SettingsDirectory({tabs,active,onChoose,busy,children}){
 const [query,setQuery]=useState("")
 const groups=groupedSettings(tabs)
 const current=groups.find(group=>group.items.some(([id])=>id===active))
 const searching=Boolean(query.trim())
 const results=searching?groupedSettings(tabs,query).flatMap(group=>group.items):[]
 async function choose(id){
   if(!id||busy)return
   if(id!==active&&await onChoose(id)===false)return
   setQuery("")
 }
 return <div className={d.layout}>
   <aside className={d.sidebar}>
     <div className={d.search}>
       <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
       <input type="search" aria-label="Buscar en configuración" placeholder="Buscar ajuste" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Escape")setQuery("");if(e.key==="Enter"&&results.length===1)choose(results[0][0])}}/>
     </div>
     {searching?<nav className={d.results} aria-label="Resultados de configuración">
       {!results.length&&<p role="status">No se encontraron ajustes.</p>}
       {results.map(([id,name])=><button key={id} disabled={busy} type="button" onClick={()=>choose(id)}>{name}</button>)}
     </nav>:<>
       <nav className={d.categories} aria-label="Configuración general">
         {groups.map(group=><button key={group.label} type="button" aria-current={current===group?"page":undefined} disabled={busy} onClick={()=>choose(current===group?active:group.items[0][0])}>
           <PmsIcon name={group.icon||"settings"} size={18}/>{group.label}
         </button>)}
       </nav>
       <select className={d.mobile} aria-label="Sección de configuración" disabled={busy} value={active} onChange={e=>choose(e.target.value)}>
         {groups.map(g=><optgroup key={g.label} label={g.label}>{g.items.map(([id,name])=><option key={id} value={id}>{name}</option>)}</optgroup>)}
       </select>
     </>}
   </aside>
   <div className={d.content}>
     <div className={d.heading}>
       {current?.items.length===1&&<strong>{current.items[0][1]}</strong>}
       {current?.items.length>1&&<nav className={d.sections} aria-label={current.label} data-hl-tabs="compact">
         {current.items.map(([id,name])=><button key={id} type="button" disabled={busy} aria-current={active===id?"page":undefined} onClick={()=>choose(id)}>{name}</button>)}
       </nav>}
     </div>
     {children}
   </div>
 </div>
}
