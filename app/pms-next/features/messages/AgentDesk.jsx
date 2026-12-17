"use client"
import {useEffect,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import s from "./messages.module.css"

async function request(pid,op,cfg=null,mid=null){
 const {data,error}=await supabase.rpc("hl_agent_manage",{pid,op,cfg,mid})
 if(error)throw Error(error.code==="P0001"?error.message:"No se pudo consultar OlivIA. Volvé a intentar.")
 return data
}
export function AgentSuggestion({propertyId,messageId,onUse,disabled}){
 const [result,set]=useState(null)
 useEffect(()=>{
   let live=true
   set(null)
   if(messageId)request(propertyId,"result",null,messageId).then(r=>{if(live)set({...r,id:messageId})}).catch(()=>{if(live)set({id:messageId,error:true})})
   return()=>{live=false}
 },[propertyId,messageId])
 if(!result||result.id!==messageId)return null
 if(result.error)return <small>No se pudo consultar la sugerencia del flujo.</small>
 if(!result.name)return null
 return <div className={s.preview}><b>{result.name} · {result.outcome==="auto"?"Respuesta automática en el portal":"Sugerencia sin enviar"}</b>
 {result.ticket&&<p>Ticket de mantenimiento vinculado</p>}
 {result.suggestion&&<><p>{result.suggestion}</p><button type="button" disabled={disabled} onClick={()=>{onUse(result.suggestion);set(null)}}>Revisar respuesta</button></>}</div>
}

export default function AgentDesk({propertyId,modules,onClose}){
 const [config,set]=useState(null),[busy,lock]=useState(false),[sample,write]=useState(""),[preview,show]=useState(null),[notice,tell]=useState(""),[query,search]=useState("")
 useEffect(()=>{let live=true;request(propertyId,"load").then(r=>{if(live)set(r)}).catch(e=>{if(live)tell(e.message)});return()=>{live=false}},[propertyId])
 function update(patch){set({...config,...patch});show(null);tell("")}
 function patch(i,change){update({rules:config.rules.map((r,j)=>j===i?{...r,...change}:r)})}
 async function run(op){
   if(busy)return
   if(op==="save"&&config.mode!=="off"&&(config.mode==="auto"||config.rules.some(r=>r.enabled&&r.ticket))&&!window.confirm("Los próximos mensajes coincidentes podrán generar tickets o respuestas según las opciones elegidas. ¿Guardar y activar?"))return
   lock(true);tell("");show(null)
   try{
    const data=await request(propertyId,op,{mode:config.mode,sample:op==="preview"?sample:"",rules:config.rules.map(r=>({...r,terms:r.terms.map(t=>t.trim()).filter(Boolean)}))})
    if(op==="save"){set(data);tell("Configuración guardada para este hotel.")}else show(data)
   }catch(e){tell(e.message)}finally{lock(false)}
 }
 return <section className={s.desk}>
 <div className={s.tabs}><button onClick={onClose}>← Conversaciones</button><strong style={{padding:12}}>OlivIA · Flujos</strong></div>
 <p role="status">{notice}</p>
 {config&&<fieldset className={s.agent} disabled={busy}>
 <legend>Canales del hotel</legend>
 <label>Portal del huésped <select value={config.mode} onChange={e=>update({mode:e.target.value})}>
 <option value="off">Apagado</option><option value="suggest">Sugerir respuesta</option>
 <option disabled={!modules.automations} value="auto">Automático</option></select></label>
 <p>Solo el portal admite respuestas. Se aplica el primer flujo activo cuya frase aparezca en el mensaje. En automático se publica la respuesta configurada como máximo una vez cada cinco minutos por conversación. Las siguientes quedan para revisar.</p>
 <div className={s.tools}><b>Flujos de trabajo</b><button className={s.action} disabled={config.rules.length>=20} onClick={()=>{search("");update({rules:[...config.rules,{name:"",terms:[""],enabled:false,ticket:false,reply:"",priority:"normal"}]})}}>＋ Nuevo flujo</button></div>
 <input type="search" placeholder="Buscar flujo" aria-label="Buscar flujo" value={query} onChange={e=>search(e.target.value)}/>
 {config.rules.map((r,i)=>r.name.toLowerCase().includes(query.toLowerCase())&&<article className={s.row} key={i}>
 <label><input type="checkbox" checked={r.enabled} onChange={e=>patch(i,{enabled:e.target.checked})}/> Activo · {i+1}</label>
 <label>Nombre<input value={r.name} maxLength={80} onChange={e=>patch(i,{name:e.target.value})}/></label>
 <label>Frases separadas por comas<input placeholder="aire acondicionado, no enfría" value={r.terms.join(",")} onChange={e=>patch(i,{terms:e.target.value.split(",")})}/></label>
 <label>Respuesta del hotel<textarea rows={3} maxLength={1500} value={r.reply} onChange={e=>patch(i,{reply:e.target.value})}/></label>
 {((modules.maintenance&&modules.automations)||r.ticket)&&<label><input type="checkbox" checked={r.ticket} onChange={e=>patch(i,{ticket:e.target.checked})}/> Crear ticket incluso en modo sugerencia</label>}
 {r.ticket&&<label>Prioridad <select value={r.priority} onChange={e=>patch(i,{priority:e.target.value})}><option value="normal">Normal</option><option value="high">Alta</option><option value="urgent">Urgente</option></select></label>}
 <div className={s.tools}>{i>0&&<button className={s.action} onClick={()=>{const rules=[...config.rules];rules.splice(i-1,0,...rules.splice(i,1));update({rules})}}>Subir prioridad</button>}
 <button className={s.action} onClick={()=>update({rules:config.rules.filter((_,j)=>i!==j)})}>Quitar flujo</button></div>
 </article>)}
 <h3>Simulador · Sin envíos ni tickets</h3>
 <textarea aria-label="Consulta de prueba" rows={2} maxLength={2000} placeholder="Probá una consulta sin datos personales" value={sample} onChange={e=>{write(e.target.value);show(null)}}/>
 <button className={s.action} disabled={!sample.trim()} onClick={()=>run("preview")}>Probar coincidencia</button>
 {preview&&<article className={s.row}><b>{preview.name||"Ningún flujo coincide"}</b>{preview.reply}{preview.ticket&&<small>Acción prevista · Mantenimiento · {preview.priority}</small>}</article>}
 <button className={s.primary} onClick={()=>run("save")}>Guardar configuración</button>
 </fieldset>}
 </section>
}
