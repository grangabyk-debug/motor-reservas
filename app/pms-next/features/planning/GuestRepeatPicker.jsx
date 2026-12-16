"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{guestSelectionDraft}from"./guestSelectionModel.mjs"
import s from"./guestRepeatPicker.module.css"
export default function GuestRepeatPicker({propertyId,draft,setDraft}){
 const[q,setQ]=useState(""),[results,setResults]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState("")
 useEffect(()=>{
  let live=true;const term=q.trim().replace(/[%_*]/g,"");setResults([]);setError("")
  if(!propertyId||draft.guestProfileId||term.length<2){setLoading(false);return}
  setLoading(true);const timer=setTimeout(async()=>{try{
   const columns="id,full_name,email,phone,status,country,document_number,province,address"
   const res=await Promise.all(["full_name","email","phone","document_number"].map(column=>supabase.from("hotel_guest_profiles").select(columns).eq("property_id",propertyId).is("merged_into_id",null).ilike(column,"%"+term+"%").limit(8)))
   for(const r of res)if(r.error)throw r.error
   if(live)setResults([...new Map(res.flatMap(x=>x.data||[]).map(g=>[g.id,g])).values()].slice(0,8))
  }catch(e){if(live)setError("No se pudo buscar el huésped.")}finally{if(live)setLoading(false)}},220)
  return()=>{live=false;clearTimeout(timer)}
 },[q,propertyId,draft.guestProfileId])
 if(draft.guestProfileId)return <div className={s.selected}><span><b>Perfil vinculado: {draft.guestProfileName}</b><small>La nueva reserva quedará en el historial de este huésped.</small></span><button type="button" onClick={()=>{setQ("");setDraft(d=>({...d,guestProfileId:null,guestProfileName:"",guestProfileStatus:"",firstName:"",lastName:"",email:"",phone:"",document:"",country:"",province:"",address:""}))}}>Cambiar huésped</button></div>
 return <section className={s.picker}><label>Buscar huésped existente<input type="search" placeholder="Nombre, documento, teléfono o email" value={q} onChange={e=>setQ(e.target.value)}/></label>{loading?<small>Buscando…</small>:error?<p role="alert">{error}</p>:q.trim().length>=2&&<div className={s.results}>{results.map(g=><button type="button" key={g.id} disabled={g.status==="restricted"} onClick={()=>setDraft(d=>({...d,...guestSelectionDraft(g)}))}><span><b>{g.full_name}</b><small>{[g.email,g.phone].filter(Boolean).join(" · ")||"Sin contacto"}</small></span><span>{g.status==="restricted"?"Restringido":g.status==="watch"?"Atención":"Seleccionar"}</span></button>)}{!results.length&&<small>Sin coincidencias. Podés completar los datos manualmente.</small>}</div>}</section>
}
