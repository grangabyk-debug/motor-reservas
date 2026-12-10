"use client"
import{useCallback,useEffect,useRef,useState}from"react"
import{supabase}from"../../lib/supabase"
import{AdminSignature,useAdminTeam}from"./AdminTeam"
const time=v=>new Date(v).toLocaleString("es-AR",{timeZone:"America/Argentina/Buenos_Aires",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false})
export function useTeamChat(open){
 const{current_user_id:uid,members}=useAdminTeam()
 const[rows,setRows]=useState([]),[unread,setUnread]=useState(0),[error,setError]=useState(""),[loading,setLoading]=useState(true)
 const running=useRef(false),alive=useRef(false)
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
 const refresh=useCallback(async()=>{
  if(!uid||running.current)return
  running.current=true
  try{
   const [r,n]=await Promise.all([supabase.from("hl_admin_internal_messages").select("id,sender_id,body,created_at,read_at").order("created_at",{ascending:false}).order("id",{ascending:false}).limit(100),supabase.from("hl_admin_internal_messages").select("id",{head:true,count:"exact"}).neq("sender_id",uid).is("read_at",null)])
   if(!alive.current)return
   if(r.error||n.error)throw Error("No se pudo consultar el chat privado.")
   const next=(r.data||[]).reverse();setRows(next);setUnread(n.count||0);setError("")
   if(open&&document.visibilityState==="visible"&&document.hasFocus()){
    const ids=next.filter(m=>m.sender_id!==uid&&!m.read_at).map(m=>m.id)
    if(ids.length){const mark=await supabase.rpc("hl_admin_internal_read",{p_ids:ids});if(!mark.error&&alive.current)setUnread(Math.max(0,(n.count||0)-(mark.data||0)))}
   }
  }catch(e){if(alive.current)setError(e.message||"No se pudo actualizar.")}
  finally{running.current=false;if(alive.current)setLoading(false)}
 },[uid,open])
 useEffect(()=>{if(!uid)return;refresh();const timer=setInterval(refresh,open?3000:7000);window.addEventListener("focus",refresh);document.addEventListener("visibilitychange",refresh);return()=>{clearInterval(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh)}},[uid,open,refresh])
 return{uid,members,rows,unread,error,loading,refresh}
}
export default function TeamChat({chat}){
 const[draft,setDraft]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("")
 const last=useRef(null),sending=useRef(false)
 useEffect(()=>{last.current?.scrollIntoView({block:"nearest"})},[chat.rows.at(-1)?.id])
 async function send(e){e.preventDefault();if(sending.current||!draft.trim()||!chat.uid)return;sending.current=true;setBusy(true);setError("");try{const{error}=await supabase.from("hl_admin_internal_messages").insert({body:draft.trim()});if(error)throw error;setDraft("");await chat.refresh()}catch{setError("No se pudo enviar. El mensaje quedó en el borrador.")}finally{sending.current=false;setBusy(false)}}
 const other=chat.members.find(m=>m.id!==chat.uid)
 return <div className="hl-team-chat"><div className="hl-chat-subhead"><span className="hl-chat-private-dot"/> Conversación privada con {other?.name||"el equipo"}</div><div className="hl-chat-messages" role="log" aria-live="polite">{chat.loading&&!chat.rows.length?<p className="hl-admin-empty">Cargando conversación…</p>:!chat.rows.length?<p className="hl-admin-empty">Todavía no hay mensajes. Escribí para coordinar el trabajo del día.</p>:chat.rows.map(m=><article key={m.id} className="hl-chat-message" data-mine={m.sender_id===chat.uid}><div><AdminSignature id={m.sender_id}/><small>{time(m.created_at)}</small></div><p>{m.body}</p>{m.sender_id===chat.uid&&<small className="hl-chat-receipt">{m.read_at?"Leído":"Enviado"}</small>}</article>)}<div ref={last}/></div>{(error||chat.error)&&<p role="alert" className="hl-chat-error">{error||chat.error}</p>}<form className="hl-chat-compose" onSubmit={send}><textarea aria-label="Mensaje privado" rows={2} maxLength={4000} placeholder="Escribí un mensaje…" value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send(e)}}}/><button type="submit" className="hl-admin-primary" disabled={busy||!draft.trim()||!chat.uid} aria-label="Enviar mensaje privado">➤</button></form></div>
}
