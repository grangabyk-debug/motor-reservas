"use client"
import { watchRefresh } from "../../../../lib/watchRefresh"
import{useCallback,useEffect,useLayoutEffect,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{useSupportAttachment,uploadSupportImage,discardSupportImage,ImagePicker,ImageDraft,SupportImage}from"./SupportImages"
import s from"./hotelSupportDock.module.css"
const empty={count:0,threads:[],latest:null}
const fmt=v=>new Date(v).toLocaleString("es-AR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false})
const closed=t=>["closed","resolved"].includes(t?.status)
export function useHotelSupportAlerts(propertyId,userId,enabled){
 const scope=enabled&&propertyId&&userId?propertyId+":"+userId:""
 const[state,setState]=useState({scope:"",data:empty,alert:null})
 const again=useRef(false),audio=useRef(null),seen=useRef(""),generation=useRef(0),running=useRef(false)
 const key="hl:support:last:"+scope
 useEffect(()=>{
  if(!scope)return
  const unlock=()=>{try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;if(!audio.current)audio.current=new C();if(audio.current.state==="suspended")audio.current.resume().catch(()=>{})}catch{}}
  window.addEventListener("pointerdown",unlock);window.addEventListener("keydown",unlock)
  return()=>{window.removeEventListener("pointerdown",unlock);window.removeEventListener("keydown",unlock);audio.current?.close().catch(()=>{});audio.current=null}
 },[scope])
 function play(){try{const ctx=audio.current;if(!ctx||ctx.state!=="running"||document.visibilityState!=="visible")return;for(const [i,f] of [659.25,880,1046.5].entries()){const o=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime+i*.115;o.type="sine";o.frequency.value=f;g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(.075,t+.035);g.gain.exponentialRampToValueAtTime(.001,t+.20);o.connect(g);g.connect(ctx.destination);o.start(t);o.stop(t+.22)}}catch{}}
 const refresh=useCallback(async()=>{
  if(!scope)return;if(running.current){again.current=true;return}
  const n=generation.current;running.current=true
  try{
   const {data,error}=await supabase.rpc("hl_hotel_support_unread",{p_property_id:propertyId})
   if(n!==generation.current||error||!data)return
   const latest=data.latest,stamp=latest?latest.created_at+"|"+latest.id:""
   let newer=false
   if(stamp&&stamp>seen.current){seen.current=stamp;newer=true;try{const old=localStorage.getItem(key)||"";if(stamp>old){localStorage.setItem(key,stamp);play()}}catch{play()}}
   setState(prev=>({scope,data,alert:newer?latest:prev.scope===scope?prev.alert:null}))
  }catch{}finally{if(n===generation.current){running.current=false;if(again.current){again.current=false;void refresh()}}}
 },[scope,propertyId,key])
 useEffect(()=>{generation.current++;running.current=false;again.current=false;seen.current="";setState({scope,data:empty,alert:null});if(!scope)return;refresh();const tick=()=>refresh();const stop=watchRefresh("support:"+propertyId,tick,5000,30000);window.addEventListener("hl:hotel-support-read",tick);return()=>{generation.current++;running.current=false;stop();window.removeEventListener("hl:hotel-support-read",tick)}},[scope,refresh,propertyId])
 const data=state.scope===scope?state.data:empty
 return{...data,alert:state.scope===scope?state.alert:null,refresh}
}
export async function markHotelSupportRead(propertyId,messages){
 const ids=messages.filter(m=>m.sender_kind==="support").map(m=>m.id)
 if(!ids.length)return
 for(let i=0;i<ids.length;i+=200){const {error}=await supabase.rpc("hl_hotel_support_mark_read",{p_property_id:propertyId,p_message_ids:ids.slice(i,i+200)});if(error)throw error}
 window.dispatchEvent(new Event("hl:hotel-support-read"))
}
async function notify(propertyId,threadId,messageId){try{const{data:{session}}=await supabase.auth.getSession();if(session?.access_token)await fetch("/api/hotel/support-notify",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({propertyId,threadId,messageId}),keepalive:true})}catch{}}
// Dashboard overlays may be mounted in a portal or in a retained workspace.
function useOverlayOpen(enabled){
 const[blocked,setBlocked]=useState(false)
 useLayoutEffect(()=>{
  if(!enabled){setBlocked(false);return}
  const selector='dialog[open],[role="dialog"],[role="alertdialog"],[aria-modal="true"],[data-pms-overlay],[class*="backdrop" i],[class*="overlay" i],[class*="shade" i],[class*="scrim" i],[class*="drawer" i],[class*="modal" i]'
  let frame=0
  function scan(){
   frame=0
   const found=Array.from(document.querySelectorAll(selector)).some(el=>{
    if(el.closest('[data-hl-support-dock],[hidden],[aria-hidden="true"]')||!el.getClientRects().length)return false
    const style=getComputedStyle(el)
    if(style.display==="none"||style.visibility==="hidden"||style.pointerEvents==="none")return false
    if(el.matches('dialog[open],[role="dialog"],[role="alertdialog"],[aria-modal="true"],[data-pms-overlay]'))return true
    if(style.position!=="fixed")return false
    const r=el.getBoundingClientRect()
    return r.height>=window.innerHeight*.6&&r.width>=Math.min(200,window.innerWidth*.6)&&r.right>0&&r.left<window.innerWidth
   })
   setBlocked(found)
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(scan)}
  scan()
  const observer=new MutationObserver(schedule)
  observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:["class","style","hidden","aria-hidden","aria-modal","role","open"]})
  window.addEventListener("resize",schedule)
  return()=>{observer.disconnect();window.removeEventListener("resize",schedule);if(frame)cancelAnimationFrame(frame)}
 },[enabled])
 return blocked
}
export default function HotelSupportDock({propertyId,alerts,active:dashboardActive,onExpand}){
 const overlayOpen=useOverlayOpen(dashboardActive),active=dashboardActive&&!overlayOpen
 const [open,setOpen]=useState(false),[threads,setThreads]=useState([]),[selected,setSelected]=useState(""),[messages,setMessages]=useState([]),[draft,setDraft]=useState(""),[error,setError]=useState(""),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false)
 const attachment=useSupportAttachment(),serial=useRef(0),sending=useRef(false),handled=useRef(""),last=useRef(null)
 const thread=threads.find(t=>t.id===selected),counts=new Map(alerts.threads.map(t=>[t.id,t.count])),unread=counts.get(selected)||0
 useEffect(()=>{if(!active||!alerts.alert||!alerts.count||handled.current===alerts.alert.id)return;handled.current=alerts.alert.id;setOpen(true);if(!draft.trim()&&!attachment.file&&!attachment.checking&&!sending.current){setSelected(alerts.alert.thread_id);setMessages([])}},[alerts.alert,alerts.count,active,draft,attachment.file,attachment.checking])
 const refresh=useCallback(async()=>{
  const n=++serial.current
  try{
   const t=await supabase.from("hotel_support_threads").select("id,subject,status,last_message_at").eq("property_id",propertyId).order("last_message_at",{ascending:false}).limit(100)
   if(n!==serial.current)return;if(t.error)throw Error("No se pudieron cargar las consultas.")
   const rows=t.data||[];setThreads(rows)
   if(selected){const m=await supabase.from("hotel_support_messages").select("id,sender_kind,body,created_at,attachment_path").eq("property_id",propertyId).eq("thread_id",selected).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(150);if(n!==serial.current)return;if(m.error)throw Error("No se pudo cargar el chat.");setMessages((m.data||[]).reverse())}
   setError("")
  }catch(e){if(n===serial.current)setError(e.message)}
  finally{if(n===serial.current)setLoading(false)}
 },[propertyId,selected])
 useEffect(()=>{if(!active||!open)return;setLoading(true);refresh();const tick=()=>{if(!sending.current)return refresh()};const stop=watchRefresh("support:"+propertyId,tick,5000,30000);return()=>{serial.current++;stop()}},[active,open,refresh,propertyId])
 useEffect(()=>{if(open&&!selected&&threads.length)setSelected(alerts.latest?.thread_id||threads[0].id)},[open,selected,threads,alerts.latest])
 useEffect(()=>{if(open&&active)last.current?.scrollIntoView({block:"nearest"})},[open,active,messages.at(-1)?.id])
 function choose(id){if(sending.current||id===selected)return;if((draft.trim()||attachment.file)&&!window.confirm("¿Descartar el borrador de esta consulta?"))return;serial.current++;setSelected(id);setMessages([]);setDraft("");attachment.clear()}
 async function read(){if(document.visibilityState!=="visible"||!selected||!messages.length)return;try{await markHotelSupportRead(propertyId,messages);alerts.refresh()}catch{setError("No se pudo marcar como leído.")}}
 async function send(e){e.preventDefault();if(sending.current||!thread||closed(thread)||attachment.checking||(!draft.trim()&&!attachment.file))return;sending.current=true;setBusy(true);setError("");let path=null,committed=false;try{const{data:{user}}=await supabase.auth.getUser();if(!user)throw Error("Sesión vencida.");path=await uploadSupportImage(attachment.file,propertyId,selected,user.id);const{data,error}=await supabase.from("hotel_support_messages").insert({thread_id:selected,property_id:propertyId,sender_user_id:user.id,sender_kind:"hotel",body:draft.trim(),attachment_path:path}).select("id").single();if(error)throw error;committed=true;setDraft("");attachment.clear();notify(propertyId,selected,data.id);await read();await refresh()}catch{if(path&&!committed)await discardSupportImage(path);setError("No se pudo enviar. Tu borrador sigue disponible.")}finally{sending.current=false;setBusy(false)}}
 function expand(){if(sending.current)return;if((draft.trim()||attachment.file)&&!window.confirm("¿Abrir ayuda completa y descartar este borrador?"))return;setDraft("");attachment.clear();setOpen(false);onExpand(selected||alerts.latest?.thread_id||null)}
 if(!active)return null
 return <aside data-hl-support-dock="" className={s.dock} data-open={open} data-unread={alerts.count>0} aria-label="Chat de ayuda del hotel">
 <button type="button" className={s.bar} onClick={()=>setOpen(v=>!v)} aria-expanded={open}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M4 4h16v13H9l-5 4V4Z M8 9h8M8 13h5"/></svg><b>{alerts.count?"Respuesta de soporte":"Ayuda y soporte"}</b>{alerts.count>0&&<span className={s.badge} aria-label={alerts.count+" mensajes sin leer"}>{alerts.count>99?"99+":alerts.count}</span>}<span aria-hidden="true">{open?"⌄":"⌃"}</span></button>
 {open&&<div className={s.body}><div className={s.top}><select aria-label="Elegir consulta" value={selected} disabled={busy} onChange={e=>choose(e.target.value)}>{!threads.length&&<option value="">Sin consultas</option>}{selected&&!thread&&<option value={selected}>Cargando consulta…</option>}{threads.map(t=><option value={t.id} key={t.id}>{counts.get(t.id)?"● ":""}{t.subject}{counts.get(t.id)?" ("+counts.get(t.id)+")":""}</option>)}</select><button type="button" onClick={expand} title="Abrir ayuda completa" aria-label="Abrir ayuda completa">↗</button></div>{unread>0&&<div className={s.notice}><span>{unread} {unread===1?"respuesta nueva":"respuestas nuevas"}</span><button type="button" disabled={loading||!messages.length} onClick={read}>Marcar leído</button></div>}
 <div className={s.messages} role="log" aria-live="polite">{loading&&!messages.length?<p className={s.empty}>Cargando…</p>:!thread?<p className={s.empty}>¿Necesitás ayuda? Abrí una consulta desde ayuda completa.</p>:messages.map(m=><article key={m.id} data-mine={m.sender_kind==="hotel"}><small>{m.sender_kind==="hotel"?"Tu hotel":"Soporte Habitación Llena"} · {fmt(m.created_at)}</small>{m.body&&<p>{m.body}</p>}{m.attachment_path&&<SupportImage path={m.attachment_path}/>}</article>)}<div ref={last}/></div>
 {error&&<p role="alert" className={s.error}>{error}</p>}{thread&&!closed(thread)?<><ImageDraft attachment={attachment} disabled={busy}/><form className={s.compose} onSubmit={send}><ImagePicker attachment={attachment} disabled={busy}/><textarea aria-label="Mensaje al soporte" rows={2} maxLength={12000} placeholder="Responder a soporte…" value={draft} disabled={busy} onChange={e=>setDraft(e.target.value)} onPaste={attachment.paste}/><button type="submit" disabled={busy||attachment.checking||(!draft.trim()&&!attachment.file)} aria-label="Enviar mensaje a soporte">➤</button></form></>:<button type="button" className={s.expand} onClick={expand}>Abrir ayuda completa</button>}</div>}
 </aside>
}
