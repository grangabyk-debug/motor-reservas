"use client"
import {useEffect,useRef,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import {usePendingChanges,confirmDiscardAsync} from "../../core/SaveChanges"
import {confirmPms} from "../../core/pmsConfirm"
import {initial,answerFor,issue,modes,approved} from "./agentStudio.mjs"
import {Choices,Identity,Flows,Channels} from "./AgentControls"
import Knowledge from "./AgentKnowledge"
import s from "./agentStudio.module.css"

async function request(pid,op,arg={}){
 const {data,error}=await supabase.rpc("hl_agent_studio",{pid,op,arg})
 if(error||!data)throw error||Error()
 return data
}
export function AgentSuggestion({propertyId,messageId,text,onUse,disabled}){
 const [result,set]=useState(null)
 useEffect(()=>{
   let live=true
   set(null)
   if(messageId)request(propertyId,"result",{message:messageId}).then(r=>{
     const hit=r.name?r:text&&r.faqs?answerFor(r.faqs,text,r.tone):null
     if(live&&hit)set({...hit,id:messageId})
   }).catch(()=>{if(live)set({id:messageId,error:true})})
   return()=>{live=false}
 },[propertyId,messageId,text])
 if(!result||result.id!==messageId)return null
 if(result.error)return <small>No se pudo consultar la sugerencia del agente.</small>
 if(!result.name)return null
 return <div className={s.suggestion}><b>{result.name} · {result.outcome==="auto"?"Respuesta automática en el portal":"Sugerencia sin enviar"}</b>
 {result.ticket&&<p>Ticket de mantenimiento vinculado</p>}
 {result.suggestion&&<><p>{result.suggestion}</p><button type="button" disabled={disabled} onClick={()=>{onUse(result.suggestion);set(null)}}>Revisar respuesta</button></>}</div>
}
const pages={agent:"Agente",flows:"Flujos de trabajo",channels:"Canales",knowledge:"Fuentes de conocimiento"}
const errors={"42501":"No tenés acceso a la administración de OlivIA Pro.","P0002":"Hay cambios en otra sesión. Recargá la configuración antes de continuar.","22023":"Revisá el formato de la configuración y el tamaño de las fuentes."}
export default function AgentDesk({propertyId,property,onNavigate}){
 const [state,load]=useState(null),[tab,show]=useState("agent"),[d,edit]=useState(null),[base,keep]=useState(null),[busy,lock]=useState(false)
 const [generate,offer]=useState(false),[error,fail]=useState(""),[notice,tell]=useState(""),[version,refresh]=useState(0)
 const hotel=property?.name||"nuestro hotel",pending=useRef(false)
 const dirty=!!d&&JSON.stringify(d)!==JSON.stringify(base)
 usePendingChanges("integrationmessages",dirty,()=>edit(base))
 function patch(v){edit(old=>({...old,...v}));tell("");fail("")}
 function receive(out){
   const next=initial(out,hotel)
   load(out);edit(next);keep(next)
 }
 function problem(e){
   if(e.code==="42501"){load(null);keep(null);edit(null)}
   fail(errors[e.code]||(e.code==="P0001"?e.message:"No se pudo confirmar la operación. Recargá la configuración para verificarla."))
 }
 useEffect(()=>{
   let live=true
   lock(true);tell("");fail("")
   request(propertyId,"load").then(out=>{if(live)receive(out)}).catch(e=>{if(live)problem(e)}).finally(()=>{if(live)lock(false)})
   return()=>{live=false}
 },[propertyId,version])
 async function reload(){if(!busy&&await confirmDiscardAsync(dirty))refresh(v=>v+1)}
 const mode=d?.channels.portal
 const mayApply=state&&mode!=="off"&&((mode==="auto"&&!state.mayAuto)||(!state.mayTicket&&d.rules.some(r=>r.enabled&&r.ticket)))?false:true
 async function run(op){
   if(busy||pending.current||!state)return
   if(issue(d)){fail(issue(d));return}
   if(op==="apply"){
     if(dirty||!mayApply||state.outdated||!state.revision||state.applied===state.revision)return
     const count=d.rules.filter(r=>r.enabled).length
     const message=mode==="off"?"El agente dejará de intervenir en el portal.":("Modo "+modes[mode]+". "+count+" flujos activos y "+approved(d).length+" respuestas para revisión. "+
       (mode==="auto"?"Los flujos podrán responder automáticamente. ":"")+
       (d.rules.some(r=>r.enabled&&r.ticket)?"Podrán crearse tickets de mantenimiento, incluso en modo sugerencia.":""))
     if(!await confirmPms(message,{title:"¿Aplicar al portal del huésped?",accept:"Aplicar al portal",danger:mode!=="off"}))return
   }
   if(state.outdated&&!await confirmPms("Se conservarán las fuentes y el perfil. Los flujos y el modo de este borrador se reemplazarán por los actuales del portal.",{title:"¿Actualizar el borrador?",accept:"Actualizar",danger:true}))return
   pending.current=true;lock(true);fail("");tell("")
   try{
     const out=await request(propertyId,op,{portalAt:state.portalAt,revision:state.revision,...(op==="save"?{draft:d,rebase:state.outdated}:{confirmed:true})})
     receive(out)
     tell(op==="save"?"Borrador guardado. El portal sigue sin cambios.":"Configuración aplicada al portal del huésped.")
   }catch(e){problem(e)}finally{pending.current=false;lock(false)}
 }
 const shared={d,patch,state,hotel,generate,prepare:()=>{offer(true);show("knowledge")}}
 return <section className={s.studio} aria-label="OlivIA Pro" aria-busy={busy}>
   <header className={s.head}>
     <h2>OlivIA <span>Pro</span></h2>
     {state&&<Choices label="Configuración del agente" items={pages} value={tab} set={k=>{offer(false);show(k);tell("")}}/>}
     <button type="button" disabled={busy} onClick={()=>onNavigate("messages")}>Conversaciones →</button>
   </header>
   {error&&<div role="alert" className={s.between}>{error}<button disabled={busy} onClick={reload}>Recargar configuración</button></div>}
   {!state?busy&&<div className={s.empty}>Cargando agente…</div>:<>
     <fieldset className={s.panel} disabled={busy}>
       {tab==="agent"?<Identity {...shared}/>:tab==="flows"?<Flows {...shared}/>:tab==="channels"?<Channels {...shared}/>:<Knowledge {...shared}/>}
     </fieldset>
     <footer className={s.footer}>
       <div role="status"><b>Portal · {modes[state.mode]}</b><small>{notice||(state.outdated?"El portal cambió. Actualizá el borrador.":dirty?"Cambios sin guardar":state.revision&&state.applied!==state.revision?"Borrador sin aplicar":"Sin cambios pendientes")}</small>
       {!mayApply&&<small>Los permisos actuales solo admiten simular esta automatización.</small>}</div>
       <div className={s.row}>
        {dirty&&<button disabled={busy} onClick={async()=>{if(await confirmDiscardAsync(true)){edit(base);tell("");fail("")}}}>Descartar</button>}
        <button className={s.primary} disabled={busy||(!dirty&&!state.outdated)} onClick={()=>run("save")}>{state.outdated?"Actualizar borrador":"Guardar borrador"}</button>
        <button disabled={busy||dirty||!state.revision||!mayApply||state.applied===state.revision||state.outdated} onClick={()=>run("apply")}>Aplicar al portal</button>
       </div>
     </footer>
   </>}
 </section>
}
