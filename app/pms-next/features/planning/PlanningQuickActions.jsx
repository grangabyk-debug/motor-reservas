"use client"
import{useEffect,useRef,useState}from"react"
import s from"./planningQuickActions.module.css"

export default function PlanningQuickActions({disabled=false,hasRange=false,onNew,onTentative,onBlock}){
 const[open,setOpen]=useState(false),root=useRef(null),button=useRef(null);
 useEffect(()=>{if(!open)return;const outside=e=>{if(!root.current?.contains(e.target))setOpen(false)},key=e=>{if(e.key==="Escape"){setOpen(false);button.current?.focus()}};document.addEventListener("pointerdown",outside);document.addEventListener("keydown",key);return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",key)}},[open]);
 useEffect(()=>{if(disabled)setOpen(false)},[disabled]);
 function run(action){setOpen(false);action?.()}
 return <div className={s.root} ref={root}><button ref={button} type="button" className={s.trigger} disabled={disabled} aria-label="Acciones rápidas del Planning" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>＋ <span>Acciones</span></button>{open&&!disabled?<div className={s.menu} role="group" aria-label="Acciones rápidas"><button type="button" onClick={()=>run(onNew)}>Nueva reserva</button><button type="button" onClick={()=>run(onTentative)}>Reserva tentativa</button><button type="button" onClick={()=>run(()=>onBlock("Mantenimiento"))}>Mantenimiento</button><button type="button" onClick={()=>run(()=>onBlock("Fuera de servicio"))}>Fuera de servicio</button><button type="button" onClick={()=>run(()=>onBlock(null))}>Bloquear fechas</button><button type="button" onClick={()=>run(()=>onBlock("Cortesía"))}>Cortesía temporal</button>{hasRange?<p>Se conservan las habitaciones y fechas seleccionadas.</p>:null}</div>:null}</div>
}
