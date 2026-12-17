"use client"

import{useState}from"react"
import{supabase}from"../../../../lib/supabase"

import s from "./messages.module.css"

const replies=[
  ["Recepción","¡Hola! Gracias por escribirnos. ¿En qué podemos ayudarte?"],
  ["Solicitud","Recibimos tu solicitud. Vamos a revisarla y te avisamos por acá."],
  ["Llegada","¿Nos podrías indicar tu hora estimada de llegada?"],
  ["Cierre","¡Gracias por comunicarte! Si necesitás algo más, estamos a disposición."]
]

export default function GuestPortalComposer({propertyId,conversationId,reservationId,onSent}){
  const[text,setText]=useState(""),[sending,setSending]=useState(false),[status,setStatus]=useState("")
  async function submit(event){event.preventDefault();const value=text.trim();if(!value||sending)return;setSending(true);setStatus("");try{const{data,error}=await supabase.rpc("hl_guest_portal_reply",{p_property_id:propertyId,p_conversation_id:conversationId,p_text:value});if(error||!data?.ok)throw error||new Error(data?.error||"No se pudo enviar");setText("");setStatus("Enviado al portal del huésped");await onSent?.()}catch(err){setStatus(err?.message||"No se pudo enviar el mensaje.")}finally{setSending(false)}}
  const[kind,setKind]=useState("arrival"),[language,setLanguage]=useState("es")
  const[busy,setBusy]=useState(false),[draft,setDraft]=useState("")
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
    <div className={s.tools}>
      <select aria-label="Respuesta rápida" value="" disabled={sending||busy} onChange={e=>{setDraft(e.target.value);setStatus("")}}>
        <option value="" disabled>Respuestas rápidas</option>
        {replies.map(([label,value])=><option key={label} value={value}>{label}</option>)}
      </select>
      {reservationId?<details><summary>✦ OlivIA</summary>
        <div className={s.tools}>
          <select aria-label="Motivo del mensaje" value={kind} disabled={busy} onChange={e=>setKind(e.target.value)}>
            <option value="arrival">Llegada</option><option value="confirmation">Confirmación</option><option value="payment">Pago</option><option value="thanks">Agradecimiento</option>
          </select>
          <select aria-label="Idioma" value={language} disabled={busy} onChange={e=>setLanguage(e.target.value)}>
            <option value="es">Español</option><option value="en">Inglés</option><option value="pt">Portugués</option>
          </select>
          <button type="button" disabled={busy||sending} onClick={suggest}>{busy?"Redactando…":"Generar borrador"}</button>
        </div>
      </details>:null}
    </div>
    {draft&&<div className={s.preview}>
      <b>Borrador para revisar</b><p>{draft}</p>
      <button type="button" disabled={busy||sending||draft.length>2000} onClick={()=>{setText(draft);setDraft("");setStatus("")}}>{text?"Reemplazar mi texto":"Usar y editar"}</button>
      <button type="button" onClick={()=>setDraft("")}>Descartar</button>
    </div>}
    <textarea aria-label="Respuesta al huésped" disabled={sending} value={text} onChange={e=>{setText(e.target.value);setStatus("")}} maxLength={2000} rows={3} placeholder="Escribí tu respuesta…"/>
    <div className={s.send}><small role="status">{status||text.length+" / 2000"}</small><button type="submit" disabled={sending||busy||!text.trim()||!!draft}>{sending?"Enviando…":"Enviar al portal"}</button></div>
  </form>
}
