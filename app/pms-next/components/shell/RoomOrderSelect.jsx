"use client"
import{ROOM_VIEW_ORDERS}from"../../core/roomOrder"
import s from"./roomOrderSelect.module.css"
export default function RoomOrderSelect({value,onChange,disabled=false,className,compact=false}){
 const current=ROOM_VIEW_ORDERS.find(([id])=>id===value)?.[1]||"Por categoría"
 const select=<select className={compact?s.compactSelect:className} aria-label="Orden de habitaciones" title={"Orden de habitaciones: "+current} value={value} onChange={e=>onChange(e.target.value)} disabled={disabled}>{ROOM_VIEW_ORDERS.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>
 return compact?<span className={s.compact} data-disabled={disabled}><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round"/></svg>{select}</span>:select
}
