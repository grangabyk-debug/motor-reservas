"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{party}from"./childOccupancy.mjs"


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
    const a=old.childAges?.map(m=>m==null?null:12*Math.floor(m/12))||Array.from({length:old.minorCount||0},()=>null)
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
 {ages.map((m,i)=><label key={i}>Edad del menor {i+1}
 <select required value={m==null?"":Math.floor(m/12)} onChange={e=>update(i,e.target.value===""?null:12*Number(e.target.value))}>
 <option value="">Elegir edad</option>{Array.from({length:18},(_,v)=><option value={v} key={v}>{v===0?"Menos de 1 año":v===1?"1 año":v+" años"}</option>)}
 </select></label>)}
 {ages.length>0&&limit==="error"&&<button type="button" onClick={()=>refresh(n=>n+1)}>Reintentar consulta de menores</button>}
 {ages.length>0&&d.sharedCount>adults&&<small role="alert">Se admite un menor sin plaza por adulto.</small>}
 </>
}
