"use client"

import{useState}from"react"
import{supabase}from"../../../../lib/supabase"

import {AgentSuggestion} from "./AgentDesk"
import {desk} from "./InboxDesk"
import s from "./messages.module.css"

const replies=[
  ["Recepción","¡Hola! Gracias por escribirnos. ¿En qué podemos ayudarte?"],
  ["Solicitud","Recibimos tu solicitud. Vamos a revisarla y te avisamos por acá."],
  ["Llegada","¿Nos podrías indicar tu hora estimada de llegada?"],
  ["Cierre","¡Gracias por comunicarte! Si necesitás algo más, estamos a disposición."]
]

export default function GuestPortalComposer({agentMessage,agentText,initialDraft="",guestName,propertyId,conversationId,reservationId,onSent}){
  const[text,setText]=useState(""),[sending,setSending]=useState(false),[status,setStatus]=useState("")
  const [due,setDue]=useState("")
  async function commit(action,value){
    if(!value.trim()||value.length>2000||sending||busy)return
    setSending(true);setStatus("")
    try{
      const params={p_thread:conversationId,p_body:value.trim()}
      if(action==="schedule")params.p_due=new Date(due).toISOString()
      const result=await desk(propertyId,action,params)
      if(!result.ok)throw Error("No se pudo guardar el mensaje.")
      setText("");setDraft("");setDue("")
      setStatus(action==="schedule"?"Agendado para revisión. No se envió.":"Enviado al portal del huésped")
      if(action==="reply")await onSent?.()
    }catch(err){setStatus(err.message)}finally{setSending(false)}
  }
  function submit(event){event.preventDefault();if(!draft&&!due)commit("reply",text)}
  const[kind,setKind]=useState("arrival"),[language,setLanguage]=useState("es")
  const[busy,setBusy]=useState(false),[draft,setDraft]=useState(initialDraft)
  async function suggest(){
    if(!reservationId||busy||sending)return
    setBusy(true);setStatus("")
    try{
      const {data}=await supabase.auth.getSession()
      if(!data.session?.access_token)throw Error("Volvé a iniciar sesión.")
      const response=await fetch("/api/starter-ai",{
        method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+data.session.access_token},
        body:JSON.stringify({mode:"message",propertyId,reservationId,kind,language})
      })
      const result=await response.json()
      if(!response.ok||!result.answer?.trim())throw Error(result.error||"No se pudo generar el borrador.")
      setDraft(result.answer.trim())
    }catch(err){setStatus(err.message)}finally{setBusy(false)}
  }
  return <form className={s.reply} onSubmit={submit}>
    {agentMessage&&<AgentSuggestion text={agentText} propertyId={propertyId} messageId={agentMessage} onUse={setDraft} disabled={busy||sending||!!draft}/>}
    <div className={s.tools}>
      <select aria-label="Respuesta rápida" value="" disabled={sending||busy||!!draft} onChange={e=>{setDraft(e.target.value);setStatus("")}}>
        <option value="" disabled>Respuestas rápidas</option>
        {replies.map(([label,value])=><option key={label} value={value}>{label}</option>)}
      </select>
      {guestName&&<button type="button" disabled={busy||sending||!!draft||text.length+guestName.length>2000} onClick={()=>setText(text+guestName)}>＋ Nombre</button>}
      {reservationId?<details><summary>✦ OlivIA</summary>
        <div className={s.tools}>
          <select aria-label="Motivo del mensaje" value={kind} disabled={busy} onChange={e=>setKind(e.target.value)}>
            <option value="arrival">Llegada</option><option value="confirmation">Confirmación</option><option value="payment">Pago</option><option value="thanks">Agradecimiento</option>
          </select>
          <select aria-label="Idioma" value={language} disabled={busy} onChange={e=>setLanguage(e.target.value)}>
            <option value="es">Español</option><option value="en">Inglés</option><option value="pt">Portugués</option>
          </select>
          <button type="button" disabled={busy||sending||!!draft} onClick={suggest}>{busy?"Redactando…":"Generar borrador"}</button>
        </div>
      </details>:null}
    </div>
    {draft&&<div className={s.preview}>
      <b>Respuesta sugerida · Sin enviar</b><p>{draft}</p>
      <button type="button" disabled={busy||sending||draft.length>2000} onClick={()=>{setText(draft);setDraft("");setStatus("")}}>{text?"Reemplazar mi texto":"Usar y editar"}</button>
      {!text&&!due&&<button type="button" disabled={busy||sending||draft.length>2000} onClick={()=>commit("reply",draft)}>Aprobar y enviar al portal</button>}<button type="button" disabled={sending} onClick={()=>setDraft("")}>Descartar</button>
    </div>}
    <textarea aria-label="Respuesta al huésped" disabled={sending||!!draft||busy} value={text} onChange={e=>{setText(e.target.value);setStatus("")}} maxLength={2000} rows={3} placeholder="Escribí tu respuesta…"/>
    {!draft&&<details><summary>Agendar revisión sin envío automático</summary>
      <input aria-label="Fecha y hora local de revisión" type="datetime-local" disabled={sending} value={due} onChange={e=>setDue(e.target.value)}/>
      <button type="button" disabled={sending||!due||busy||!text.trim()} onClick={()=>commit("schedule",text)}>Agendar revisión</button>
      {due&&<button type="button" disabled={sending} onClick={()=>setDue("")}>Cancelar fecha</button>}
    </details>}
    <div className={s.send}><small role="status">{status||text.length+" / 2000"}</small><button type="submit" disabled={sending||busy||!text.trim()||!!draft||!!due}>{sending?"Enviando…":"Enviar al portal"}</button></div>
  </form>
}
