"use client"
import{useCallback,useEffect,useRef,useState}from"react"
import{supabase}from"../../lib/supabase"
import{useCommercialRequestInbox}from"./CommercialRequestInbox"
import{useSharedTemplates}from"./AdminWorkTools"
import{AdminSignature}from"./AdminTeam"
import{useSupportAttachment,uploadSupportImage,discardSupportImage,ImagePicker,ImageDraft,SupportImage}from"../pms-next/features/support/SupportImages"
const pending=t=>["open","waiting_support"].includes(t.status)
const time=v=>new Date(v).toLocaleString("es-AR",{timeZone:"America/Argentina/Buenos_Aires",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false})
export default function CustomerChatDock(){
 const inbox=useCommercialRequestInbox()
 const attachment=useSupportAttachment()
 const[open,setOpen]=useState(false),[threads,setThreads]=useState([]),[selected,setSelected]=useState(""),[messages,setMessages]=useState([]),[draft,setDraft]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[loading,setLoading]=useState(false),[newAlert,setNewAlert]=useState(false)
 const handled=useRef(null),request=useRef(0),last=useRef(null),sending=useRef(false),current=useRef(null)
 const {templates}=useSharedTemplates(open)
 const active=threads.find(t=>t.id===selected)
 const refresh=useCallback(async()=>{
  const n=++request.current
  try{
   const{data,error}=await supabase.rpc("hl_admin_support_inbox")
   if(n!==request.current)return
   if(error)throw Error("No se pudo consultar soporte.")
   const rows=data||[];setThreads(rows)
   if(selected){
    const t=rows.find(r=>r.id===selected)
    if(!t){setMessages([]);current.current=null;return}
    const m=await supabase.from("hotel_support_messages").select("id,sender_user_id,sender_kind,body,created_at,attachment_path").eq("thread_id",t.id).eq("property_id",t.property_id).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(150)
    if(n!==request.current)return
    if(m.error)throw Error("No se pudo cargar la conversación.")
    setMessages((m.data||[]).reverse());current.current={id:t.id,stamp:t.last_message_at}
   }
   setError("")
  }catch(e){if(n===request.current){current.current=null;setError(e.message||"No se pudo actualizar soporte.")}}
  finally{if(n===request.current)setLoading(false)}
 },[selected])
 useEffect(()=>{if(!open)return;setLoading(true);refresh();const tick=()=>{if(!sending.current)refresh()};const timer=setInterval(tick,4000);window.addEventListener("focus",tick);window.addEventListener("hl:admin-support-changed",tick);return()=>{request.current++;clearInterval(timer);window.removeEventListener("focus",tick);window.removeEventListener("hl:admin-support-changed",tick)}},[open,refresh])
 useEffect(()=>{const a=inbox?.supportNotice;if(!a||handled.current===a)return;handled.current=a;setNewAlert(true);setOpen(true);if(!draft.trim()&&!attachment.file&&!attachment.checking&&!sending.current&&a.threadId&&selected!==a.threadId){setMessages([]);current.current=null;setSelected(a.threadId);setDraft("")}},[inbox?.supportNotice,open,draft,selected,attachment.file,attachment.checking])
 useEffect(()=>{if(!open||loading||selected||!threads.length)return;setSelected(threads[0].id)},[open,loading,selected,threads])
 useEffect(()=>{last.current?.scrollIntoView({block:"nearest"})},[messages.at(-1)?.id])
 useEffect(()=>{if(new URLSearchParams(window.location.search).get("support")==="1")setOpen(true)},[])
 function choose(id){if(sending.current||id===selected)return;if((draft.trim()||attachment.file)&&!window.confirm("¿Descartar el borrador de esta conversación?"))return;request.current++;current.current=null;setMessages([]);setSelected(id);setDraft("");attachment.clear();setError("");setNewAlert(false)}
 function toggle(){setOpen(v=>!v);setNewAlert(false)}
 async function send(e){e.preventDefault();if(sending.current||(!draft.trim()&&!attachment.file)||attachment.checking||!active||current.current?.id!==active.id||current.current?.stamp!==active.last_message_at)return;sending.current=true;setBusy(true);setError("");let path=null,committed=false;try{const{data:{user}}=await supabase.auth.getUser();if(!user)throw Error("Sesión vencida");path=await uploadSupportImage(attachment.file,active.property_id,active.id,user.id);const{error}=await supabase.rpc("hl_admin_support_reply_image",{p_thread_id:active.id,p_expected_last_message_at:current.current.stamp,p_body:draft.trim(),p_attachment_path:path});if(error)throw error;committed=true;setDraft("");attachment.clear();await refresh();window.dispatchEvent(new Event("hl:admin-support-changed"));inbox?.refresh()}catch(e){if(path&&!committed)await discardSupportImage(path);await refresh();setError(e?.code==="40001"?"Hay mensajes nuevos. Revisalos antes de volver a enviar.":"No se pudo enviar. Tu borrador sigue guardado.")}finally{sending.current=false;setBusy(false)}}
 const count=inbox?.support?.pending||0
 return <aside className="hl-customer-dock" data-open={open} aria-label="Chat de soporte a hoteles">
 <button type="button" className="hl-customer-dock-bar" aria-expanded={open} onClick={toggle}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 4h16v13H9l-5 4V4Z M8 9h8M8 13h5"/></svg><b>Chat con hoteles</b>{count>0&&<span className="hl-customer-count">{count>99?"99+":count}</span>}<span className="hl-customer-expand" aria-hidden="true">{open?"⌄":"⌃"}</span></button>
 {open&&<div className="hl-customer-dock-body">
 <div className="hl-customer-dock-top"><select aria-label="Elegir conversación de hotel" value={selected} onChange={e=>choose(e.target.value)} disabled={busy}>{!threads.length&&<option value="">Sin conversaciones abiertas</option>}{selected&&!active&&<option value={selected}>Conversación finalizada</option>}{threads.map(t=><option key={t.id} value={t.id}>{pending(t)?"● ":""}{t.property_name} · {t.subject}</option>)}</select><a href="/pms-admin#soporte" title="Abrir soporte completo" aria-label="Abrir soporte completo">↗</a></div>
 {active&&<div className="hl-customer-conversation"><b>{active.property_name}</b><small>{active.subject} · {pending(active)?"Requiere respuesta":"Esperando hotel"}</small></div>}
 {newAlert&&<p className="hl-customer-notice" role="status">Nuevo mensaje de un hotel. Revisá las conversaciones pendientes.</p>}
 <div className="hl-chat-messages" role="log" aria-live="polite">{loading&&!messages.length?<p className="hl-admin-empty">Cargando conversación…</p>:!active?<p className="hl-admin-empty">{threads.length?"Elegí una conversación.":"No hay conversaciones abiertas."}</p>:messages.map(m=><article className="hl-chat-message" data-mine={m.sender_kind==="support"} key={m.id}><div>{m.sender_kind==="support"?<AdminSignature id={m.sender_user_id} fallback="Soporte"/>:<b>{active.property_name}</b>}<small>{time(m.created_at)}</small></div>{m.body&&<p>{m.body}</p>}{m.attachment_path&&<SupportImage path={m.attachment_path}/>}</article>)}<div ref={last}/></div>
 {error&&<p className="hl-chat-error" role="alert">{error}</p>}
 {active&&<><div className="hl-customer-templates"><select aria-label="Insertar plantilla de respuesta" value="" disabled={busy} onChange={e=>{const t=templates.find(x=>x.id===e.target.value);if(t)setDraft(d=>((d.trim()?d+"\n\n":"")+t.body).slice(0,12000))}}><option value="">Respuesta predeterminada…</option>{templates.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select></div><ImageDraft attachment={attachment} disabled={busy}/><form className="hl-chat-compose" onSubmit={send}><ImagePicker attachment={attachment} disabled={busy}/><textarea onPaste={attachment.paste} aria-label="Respuesta al hotel" rows={2} maxLength={12000} value={draft} placeholder="Responder al hotel…" disabled={busy} onChange={e=>setDraft(e.target.value)}/><button type="submit" className="hl-admin-primary" disabled={busy||loading||attachment.checking||(!draft.trim()&&!attachment.file)||!active||current.current?.id!==active.id||current.current?.stamp!==active.last_message_at} aria-label="Enviar respuesta al hotel">➤</button></form></>}
 </div>}
 </aside>
}
