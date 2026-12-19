"use client"
import {useEffect,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import {usePendingChanges} from "../../core/SaveChanges"
import {fieldCols,makeEntries,readAll} from "./deskModel.mjs"
import s from "./deskTools.module.css"

export default function CustomAnswers(props){
 if(!props.pid||!props.record)return null
 return <Fields key={[props.pid,props.scope,props.record].join(":")} {...props}/>
}
function Fields({pid,record,scope,canEdit=true}){
 const [data,set]=useState(null),[draft,edit]=useState({}),[busy,lock]=useState(false)
 const [note,status]=useState(""),[error,fail]=useState(""),[version,refresh]=useState(0)
 const dirty=Object.keys(draft).length>0
 usePendingChanges(scope==="guest"?"guests":"reservations",dirty,()=>edit({}))
 useEffect(()=>{
  let live=true
  const owner=scope==="guest"?"guest_id":"reservation_id"
  async function load(){
   const fields=await readAll(()=>supabase.from("hl_desk_fields").select(fieldCols).eq("property_id",pid).eq("scope",scope).eq("active",true).order("label"))
   const answers=fields.length?await readAll(()=>supabase.from("hl_desk_answers").select("id,field_id,value,revision").eq("property_id",pid).eq("scope",scope).eq(owner,record)):[]
   if(live)set({fields,answers})
  }
  load().catch(()=>{if(live)fail("No se pudieron leer los campos personalizados.")})
  return()=>{live=false}
 },[pid,record,scope,version])
 useEffect(()=>{
  const update=e=>{if(e.detail?.propertyId===pid&&!dirty)refresh(v=>v+1)}
  window.addEventListener("hl:desk-settings",update)
  return()=>window.removeEventListener("hl:desk-settings",update)
 },[pid,dirty])
 function reset(){set(null);edit({});fail("");refresh(v=>v+1)}
 async function save(){
  if(!canEdit||busy||!data)return
  lock(true);fail("");status("")
  try{
   const entries=makeEntries(data.fields,data.answers,draft)
   if(entries.length){
    const {data:count,error}=await supabase.rpc("hl_save_desk_answers",{pid,entity:scope,ref:String(record),entries})
    if(error||count!==entries.length)throw Error(error?.message||"No se guardaron todos los datos.")
   }
   reset();status("Campos guardados.")
  }catch(e){fail(e.message||"No se pudo guardar.")}finally{lock(false)}
 }
 if(!error&&!data?.fields.length)return null
 return <div className={s.root}><div className={s.card}>
  <h3>Campos personalizados</h3>
  <div className={s.grid}>{data?.fields.map(f=>{
   const value=draft[f.id]??data.answers.find(a=>a.field_id===f.id)?.value??""
   function update(e){edit({...draft,[f.id]:e.target.value});status("");fail("")}
   return <label key={f.id}>{f.label}
    {f.kind==="choice"||f.kind==="yesno"?<select value={value} onChange={update} disabled={!canEdit||busy}>
     <option value="">Sin completar</option>{(f.kind==="choice"?f.options:["Sí","No"]).map(x=><option key={x}>{x}</option>)}
    </select>:<input value={value} disabled={!canEdit||busy} type={f.kind} step={f.kind==="number"?"0.0001":undefined} placeholder="Sin completar" maxLength={240} onChange={update}/>}
   </label>
  })}</div>
  {error&&<p role="alert">{error}</p>}{note&&<p role="status">{note}</p>}
  {(dirty||error)&&<div className={s.end}><button type="button" disabled={busy} onClick={reset}>{dirty?"Descartar":"Actualizar"}</button>
   {dirty&&<button type="button" disabled={busy} className={s.gold} onClick={save}>{busy?"Guardando…":"Guardar campos"}</button>}</div>}
 </div></div>
}
