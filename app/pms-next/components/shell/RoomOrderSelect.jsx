"use client"
import{ROOM_VIEW_ORDERS}from"../../core/roomOrder"
export default function RoomOrderSelect({value,onChange,disabled=false,className}){return <select className={className} aria-label="Orden de habitaciones" title="Orden compartido con Planning y Tarifas en este navegador" value={value} onChange={e=>onChange(e.target.value)} disabled={disabled}>{ROOM_VIEW_ORDERS.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>}
