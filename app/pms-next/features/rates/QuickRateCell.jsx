"use client"
import{useState,useEffect}from"react"
import s from"./rates.module.css"
export default function QuickRateCell({initial,tone,label,onReview}){const[value,setValue]=useState(initial);useEffect(()=>setValue(initial),[initial]);return <form className={s.quickCell} data-tone={tone} onSubmit={e=>{e.preventDefault();if(Number(value)>0)onReview(value)}}><input aria-label={"Precio final "+label} type="number" min=".01" step=".01" value={value} onChange={e=>setValue(e.target.value)} onKeyDown={e=>{if(e.key==="Escape")setValue(initial)}}/><button type="submit" aria-label={"Revisar cambio "+label} disabled={value===initial||!(Number(value)>0)}>✓</button></form>}
