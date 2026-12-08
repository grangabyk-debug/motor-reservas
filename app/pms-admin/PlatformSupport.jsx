"use client"
import{useEffect,useRef,useState}from"react"
import{supabase}from"../../lib/supabase"

const threadLabels={open:"Abierta",waiting_support:"Pendiente de soporte",waiting_hotel:"Esperando hotel",resolved:"Resuelta",closed:"Cerrada"}
const ideaLabels={received:"Recibida",reviewing:"Evaluando",planned:"Planificada",in_progress:"En desarrollo",shipped:"Publicada",declined:"No planificada"}
const priorityLabels={low:"Baja",normal:"Normal",high:"Alta",urgent:"Urgente"}
const btn={border:"1px solid #dedbe8",borderRadius:9,background:"#fff",padding:"10px 13px",color:"#39334f",fontWeight:750,cursor:"pointer"}
const primary={...btn,background:"#203f50",borderColor:"#203f50",color:"#fff"}
const field={border:"1px solid #dedbe8",borderRadius:9,padding:10,width:"100%",boxSizing:"border-box",font:"inherit",background:"#fff",color:"#201d2b"}
const panel={border:"1px solid #e4e2ec",borderRadius:14,padding:16,background:"#fff",minWidth:0}
const fmt=v=>v?new Date(v).toLocaleString("es-AR"):"—"
export default function PlatformSupport({properties=[]}){
 const[allowed,setAllowed]=useState(false),[tab,setTab]=useState("threads"),[threads,setThreads]=useState([]),[ideas,setIdeas]=useState([]),[selected,setSelected]=useState(null),[messages,setMessages]=useState([]),[reply,setReply]=useState(""),[note,setNote]=useState(""),[status,setStatus]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[q,setQ]=useState(""),[onlyOpen,setOnlyOpen]=useState(true)
 const request=useRef(0)
 const propertyName=id=>properties.find(p=>String(p.id)===String(id))?.name||id
 async function load(){
  setError("")
  const{data:admin,error:authError}=await supabase.rpc("hl_is_platform_admin");if(authError||admin!==true){setAllowed(false);setThreads([]);setIdeas([]);setError("No se pudo verificar el acceso a soporte.");return}
  setAllowed(true)
  const[t,i]=await Promise.all([supabase.from("hotel_support_threads").select("*").order("last_message_at",{ascending:false}).limit(500),supabase.from("hotel_product_feedback").select("*").order("created_at",{ascending:false}).limit(500)])
  if(t.error||i.error){setError("No se pudo cargar soporte. Volvé a intentar.");return}setThreads(t.data||[]);setIdeas(i.data||[])
 }
 useEffect(()=>{load()},[])
 async function choose(row,kind=tab){
  const n=++request.current;setSelected(row);setStatus(row.status);setNote(row.support_note||"");setReply("");setMessages([]);setNotice("");setError("")
  if(kind==="threads"){const{data,error:e}=await supabase.from("hotel_support_messages").select("id,sender_kind,body,created_at").eq("thread_id",row.id).eq("property_id",row.property_id).order("created_at");if(n!==request.current)return;if(e)setError("No se pudo cargar la conversación.");else setMessages(data||[])}
 }
 function changeTab(value){request.current++;setTab(value);setSelected(null);setMessages([]);setNotice("");setError("");setQ("");setOnlyOpen(true)}
 async function send(){
  if(busy||!selected||!reply.trim())return;setBusy(true);setError("")
  try{const{data:{user}}=await supabase.auth.getUser();if(!user)throw Error("Sesión vencida");const{error:e}=await supabase.from("hotel_support_messages").insert({thread_id:selected.id,property_id:selected.property_id,sender_user_id:user.id,sender_kind:"support",body:reply.trim()});if(e)throw e;await load();await choose({...selected,status:"waiting_hotel"});setNotice("Respuesta guardada. El hotel puede verla en su conversación.")}catch{setError("No se pudo enviar la respuesta.")}finally{setBusy(false)}
 }
 async function save(){
  if(!selected||busy)return;setBusy(true);setError("")
  try{const patch={status,updated_at:new Date().toISOString()};if(tab==="ideas")patch.support_note=note.trim()||null;const{data,error:e}=await supabase.from(tab==="threads"?"hotel_support_threads":"hotel_product_feedback").update(patch).eq("id",selected.id).eq("property_id",selected.property_id).select("*").single();if(e)throw e;await load();await choose(data);setNotice("Estado actualizado.")}catch{setError("No se pudo guardar el cambio.")}finally{setBusy(false)}
 }
 if(!allowed)return error?<p role="alert">{error}</p>:<p role="status">Cargando soporte…</p>
 const open=threads.filter(t=>!["closed","resolved"].includes(t.status)).length,pending=ideas.filter(i=>["received","reviewing"].includes(i.status)).length,labels=tab==="threads"?threadLabels:ideaLabels
 const rows=(tab==="threads"?threads:ideas).filter(x=>(!onlyOpen||(tab==="threads"?!["closed","resolved"].includes(x.status):!["shipped","declined"].includes(x.status)))&&[propertyName(x.property_id),x.subject,x.title,x.status].join(" ").toLowerCase().includes(q.trim().toLowerCase()))
 return <section style={{...panel,marginTop:20}}><header style={{display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:10}}><div><small style={{fontWeight:900,color:"#6252dc",letterSpacing:1}}>ATENCIÓN A CLIENTES</small><h2 style={{margin:"5px 0"}}>Soporte e ideas</h2><p style={{margin:0,color:"#706b80",fontSize:13}}>Consultas y propuestas de todos los hoteles.</p></div><button style={btn} disabled={busy} onClick={async()=>{await load();if(selected)await choose(selected)}}>Actualizar soporte</button></header>
 <div style={{display:"flex",gap:8,flexWrap:"wrap",margin:"15px 0"}}><button style={tab==="threads"?primary:btn} disabled={busy} onClick={()=>changeTab("threads")}>Consultas · {open} abiertas</button><button style={tab==="ideas"?primary:btn} disabled={busy} onClick={()=>changeTab("ideas")}>Ideas · {pending} por evaluar</button></div>
 {error&&<p role="alert" style={{color:"#b42343"}}>{error}</p>}{notice&&<p role="status" style={{color:"#176b3a"}}>{notice}</p>}
 <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,360px),1fr))",gap:12}}>
 <div style={{...panel,background:"#f8f8fb"}}><input style={field} placeholder="Buscar hotel o asunto…" value={q} onChange={e=>setQ(e.target.value)}/><label style={{display:"flex",gap:7,margin:"10px 0",fontSize:13}}><input type="checkbox" checked={onlyOpen} onChange={e=>setOnlyOpen(e.target.checked)}/> Ocultar finalizadas</label><div style={{maxHeight:420,overflow:"auto",display:"grid",gap:6}}>{rows.map(row=><button key={row.id} style={{...btn,textAlign:"left",borderColor:selected?.id===row.id?"#6252dc":"#dedbe8"}} disabled={busy} onClick={()=>choose(row)}><small style={{display:"block",color:"#706b80",marginBottom:5}}>{propertyName(row.property_id)} · {fmt(row.created_at)}</small><b style={{overflowWrap:"anywhere"}}>{row.subject||row.title}</b><small style={{display:"block",marginTop:5,color:"#6252dc"}}>{labels[row.status]}{row.priority?" · "+priorityLabels[row.priority]:""}</small></button>)}{!rows.length&&<p style={{fontSize:13,color:"#706b80"}}>No hay registros para mostrar.</p>}</div></div>
 <div style={panel}>{selected?<><small style={{color:"#706b80"}}>{propertyName(selected.property_id)}</small><h3 style={{overflowWrap:"anywhere"}}>{selected.subject||selected.title}</h3>{tab==="threads"?<><div style={{maxHeight:310,overflow:"auto",display:"grid",gap:8,marginBottom:10}}>{messages.map(m=><div key={m.id} style={{padding:10,borderRadius:10,background:m.sender_kind==="support"?"#f0edff":"#f4f5f8"}}><small>{m.sender_kind==="support"?"Soporte":"Hotel"} · {fmt(m.created_at)}</small><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",fontSize:13}}>{m.body}</p></div>)}</div>{!["closed","resolved"].includes(selected.status)&&<><textarea style={field} rows={4} maxLength={12000} placeholder="Responder al hotel…" value={reply} onChange={e=>setReply(e.target.value)}/><button style={{...primary,marginTop:6}} disabled={busy||!reply.trim()} onClick={send}>Enviar respuesta</button></>}</>:<><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{selected.body}</p><label style={{display:"grid",gap:5}}>Respuesta visible para el hotel<textarea style={field} maxLength={6000} rows={4} value={note} onChange={e=>setNote(e.target.value)}/></label></>}
 <div style={{display:"flex",alignItems:"end",gap:8,flexWrap:"wrap",marginTop:15}}><label style={{flex:"1 1 180px",fontSize:13,fontWeight:750}}>Estado<select style={field} value={status} onChange={e=>setStatus(e.target.value)}>{Object.entries(labels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><button style={btn} disabled={busy} onClick={save}>Guardar estado</button></div></>:<p style={{color:"#706b80",fontSize:14}}>Seleccioná una consulta o propuesta para gestionarla.</p>}</div></div></section>
}
