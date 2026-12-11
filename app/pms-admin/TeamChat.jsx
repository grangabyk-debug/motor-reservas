"use client"
import{useCallback,useEffect,useRef,useState}from"react"
import{supabase}from"../../lib/supabase"
import{AdminSignature,useAdminTeam}from"./AdminTeam"
import{collectIncomingUnread}from"./teamChatArrivals.mjs"
import{useSupportAttachment,ImagePicker,ImageDraft,SupportImage}from"../pms-next/features/support/SupportImages"
const internalBucket="hl-admin-internal-images",extensions={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}
const time=v=>new Date(v).toLocaleString("es-AR",{timeZone:"America/Argentina/Buenos_Aires",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false})
export function useTeamChat(open,onIncoming){
 const{current_user_id:uid,members}=useAdminTeam()
 const[rows,setRows]=useState([]),[unread,setUnread]=useState(0),[error,setError]=useState(""),[loading,setLoading]=useState(true)
 const running=useRef(false),alive=useRef(false),seen=useRef({uid:null,ids:new Set()}),incomingHandler=useRef(onIncoming),openRef=useRef(open)
 useEffect(()=>{incomingHandler.current=onIncoming;openRef.current=open},[onIncoming,open])
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
 const refresh=useCallback(async()=>{
  if(!uid||running.current)return
  running.current=true
  try{
   const [r,n]=await Promise.all([supabase.from("hl_admin_internal_messages").select("id,sender_id,body,created_at,read_at,attachment_path").order("created_at",{ascending:false}).order("id",{ascending:false}).limit(100),supabase.from("hl_admin_internal_messages").select("id",{head:true,count:"exact"}).neq("sender_id",uid).is("read_at",null)])
   if(!alive.current)return
   if(r.error||n.error)throw Error("No se pudo consultar el chat privado.")
   const next=(r.data||[]).reverse();if(seen.current.uid!==uid)seen.current={uid,ids:new Set()};const incoming=collectIncomingUnread(next,uid,seen.current.ids);setRows(next);setUnread(n.count||0);setError("");if(incoming.length)incomingHandler.current?.(incoming)
   if(openRef.current&&document.visibilityState==="visible"&&document.hasFocus()){
    const ids=next.filter(m=>m.sender_id!==uid&&!m.read_at).map(m=>m.id)
    if(ids.length){const mark=await supabase.rpc("hl_admin_internal_read",{p_ids:ids});if(!mark.error&&alive.current)setUnread(Math.max(0,(n.count||0)-(mark.data||0)))}
   }
  }catch(e){if(alive.current)setError(e.message||"No se pudo actualizar.")}
  finally{running.current=false;if(alive.current)setLoading(false)}
 },[uid])
 useEffect(()=>{if(!uid)return;refresh();const timer=setInterval(refresh,open?3000:4000);window.addEventListener("focus",refresh);document.addEventListener("visibilitychange",refresh);return()=>{clearInterval(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh)}},[uid,open,refresh])
 return{uid,members,rows,unread,error,loading,refresh}
}
export default function TeamChat({chat,active=true}){
 const[draft,setDraft]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("")
 const last=useRef(null),sending=useRef(false),attachment=useSupportAttachment()
 useEffect(()=>{if(active)last.current?.scrollIntoView({block:"nearest"})},[chat.rows.at(-1)?.id,active])
 async function send(e){e.preventDefault();if(sending.current||(!draft.trim()&&!attachment.file)||attachment.checking||!chat.uid)return;sending.current=true;setBusy(true);setError("");let path=null,uploaded=false,committed=false,stage="session";try{const {data,error:authError}=await supabase.auth.getUser();if(authError||data?.user?.id!==chat.uid)throw Error("Sesión vencida");if(attachment.file){stage="upload";path=chat.uid+"/"+crypto.randomUUID()+"."+extensions[attachment.file.type];const result=await supabase.storage.from(internalBucket).upload(path,attachment.file,{contentType:attachment.file.type,cacheControl:"60",upsert:false});if(result.error)throw result.error;uploaded=true}stage="message";const{error}=await supabase.from("hl_admin_internal_messages").insert({body:draft.trim(),attachment_path:path});if(error)throw error;committed=true;setDraft("");attachment.clear();await chat.refresh()}catch(err){if(uploaded&&!committed)try{await supabase.storage.from(internalBucket).remove([path])}catch{}console.warn("Internal chat send failed",{stage,code:err?.code||err?.statusCode||err?.status||null});setError((stage==="upload"?"No se pudo subir la imagen.":stage==="session"?"No se pudo verificar tu sesión.":"No se pudo guardar el mensaje.")+" El borrador se conservó. Intentá nuevamente.")}finally{sending.current=false;setBusy(false)}}
 const other=chat.members.find(m=>m.id!==chat.uid)
 return <div className="hl-team-chat"><div className="hl-chat-subhead"><span className="hl-chat-private-dot"/> Conversación privada con {other?.name||"el equipo"}</div><div className="hl-chat-messages" role="log" aria-live="polite">{chat.loading&&!chat.rows.length?<p className="hl-admin-empty">Cargando conversación…</p>:!chat.rows.length?<p className="hl-admin-empty">Todavía no hay mensajes. Escribí para coordinar el trabajo del día.</p>:chat.rows.map(m=><article key={m.id} className="hl-chat-message" data-mine={m.sender_id===chat.uid}><div><AdminSignature id={m.sender_id}/><small>{time(m.created_at)}</small></div>{m.body&&<p>{m.body}</p>}{m.attachment_path&&<SupportImage path={m.attachment_path} storageBucket={internalBucket}/>}{m.sender_id===chat.uid&&<small className="hl-chat-receipt">{m.read_at?"Leído":"Enviado"}</small>}</article>)}<div ref={last}/></div>{(error||chat.error)&&<p role="alert" className="hl-chat-error">{error||chat.error}</p>}<ImageDraft attachment={attachment} disabled={busy}/><form className="hl-chat-compose" onSubmit={send}><ImagePicker attachment={attachment} disabled={busy}/><textarea onPaste={attachment.paste} disabled={busy} aria-label="Mensaje privado" rows={2} maxLength={4000} placeholder="Escribí un mensaje…" value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send(e)}}}/><button type="submit" className="hl-admin-primary" disabled={busy||attachment.checking||(!draft.trim()&&!attachment.file)||!chat.uid} aria-label="Enviar mensaje privado"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13"/></svg></button></form></div>
}
