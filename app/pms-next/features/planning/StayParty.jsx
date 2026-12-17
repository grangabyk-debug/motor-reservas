"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{party,totalPeople}from"./childOccupancy.mjs"
import s from"./planning.module.css"

export default function StayParty({draft:d,setDraft,propertyId}){
 const [limit,setLimit]=useState(null),[retry,refresh]=useState(0)
 const ages=d.childAges||Array.from({length:d.minorCount||0},()=>null)
 const adults=Math.max(1,Number(d.guests||1)-Number(d.minorCount||0))
 useEffect(()=>{
  if(!propertyId||d.quoteId||!ages.length)return
  let live=true
  setLimit(null)
  supabase.from("hl_reception_child_policy").select("free_through_months").eq("property_id",propertyId).maybeSingle().then(({data,error})=>{
   if(!live)return
   const threshold=error?"error":data?.free_through_months??36
   setLimit(threshold)
   setDraft(old=>{
    if(!old)return old
    const a=old.childAges||Array.from({length:old.minorCount||0},()=>null)
    if(!a.length)return old
    return party(old,Math.max(1,old.guests-(old.minorCount||0)),a,threshold)
   })
  })
  return()=>{live=false}
 },[propertyId,retry,d.quoteId,setDraft,ages.length>0])
 if(d.quoteId)return <label>Huéspedes<input readOnly value={d.guests}/></label>
 function change(n,list){setDraft(prev=>party(prev,n,list,limit))}
 function update(i,v){change(adults,ages.map((a,j)=>i===j?v:a))}
 return <><label>Adultos<input type="number" min="1" value={adults} onChange={e=>change(Math.max(1,Math.floor(+e.target.value)),ages)}/></label>
 <label>Menores<input type="number" min="0" max="100" value={ages.length} onChange={e=>change(adults,Array.from({length:Math.min(100,+e.target.value)},(_,i)=>ages[i]??null))}/></label>
 {ages.map((m,i)=><div className={s.fullField} key={i} style={{display:"flex",gap:12,alignItems:"center",flexWrap:"wrap"}}>
 <label>Menor {i+1} · años al ingresar<select required value={m==null?"":Math.floor(m/12)} onChange={e=>update(i,e.target.value===""?null:12*Number(e.target.value)+(m%12||0))}><option value="">Elegir edad</option>{Array.from({length:18},(_,v)=><option value={v} key={v}>{v} años</option>)}</select></label>
 <label>Meses adicionales<select aria-label={"Meses adicionales del menor "+(i+1)} disabled={m==null} value={m%12||0} onChange={e=>update(i,Math.floor(m/12)*12+Number(e.target.value))}>{Array.from({length:12},(_,v)=><option value={v} key={v}>{v}</option>)}</select></label>
 {m!=null&&Number.isInteger(limit)&&<strong>{m<=limit?"Sin cargo · comparte cama":"Ocupa plaza · tarifa de adulto"}</strong>}</div>)}
 {ages.length>0&&<div className={s.fullField} role="status">{limit==="error"?<button type="button" onClick={()=>refresh(n=>n+1)}>Reintentar consulta de política de menores</button>:limit==null?"Consultando política de menores…":ages.includes(null)?"Elegí la edad de cada menor para consultar habitaciones.":d.sharedCount>adults?"Se admite un menor sin plaza por adulto.":totalPeople(d)+" pasajeros · "+d.guests+" plazas necesarias · "+d.sharedCount+" sin cargo"}</div>}
 </>
}
