"use client"
import {useEffect,useRef,useState} from "react"
import {confirmPms} from "../../core/pmsConfirm"
import {channels,modes,tones,simulate,approved,clean,move,ruleGroups,priorities,ruleIssue} from "./agentStudio.mjs"
import s from "./agentStudio.module.css"

export function Dialog({title,close,children}){
 const ref=useRef()
 useEffect(()=>{const el=ref.current;el.showModal();return()=>el.close()},[])
 return <dialog className={s.dialog} ref={ref} aria-label={title} onCancel={close}>
   <div className={s.between}><h3>{title}</h3><button aria-label="Cerrar" type="button" onClick={close}>×</button></div>
   {children}
 </dialog>
}
export function Choices({items,value,set,label}){
 return <div className={s.choices} role="group" aria-label={label}>{Object.entries(items).map(([k,v])=>
   <button type="button" key={k} aria-pressed={value===k} onClick={()=>set(k)}>{v}</button>)}</div>
}
export const dateLabel=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleDateString("es-AR",{dateStyle:"medium"}):"—"
export function Identity({d,patch,hotel,prepare}){
 const [text,write]=useState(""),[history,log]=useState([]),end=useRef(null)
 useEffect(()=>{if(history.length)end.current.scrollTop=end.current.scrollHeight},[history])
 function send(q){
   if(!q.trim())return
   log([...history.slice(-14),q.trim()]);write("")
 }
 const questions=[...new Set([...approved(d).slice(0,3).map(f=>f.question),"¿A qué hora es el check-in?","¿Hay estacionamiento?","¿Aceptan mascotas?"])].slice(0,3)
 return <>
  <p>Definí cómo se presenta tu agente. Probá las respuestas sin enviar mensajes ni crear tickets.</p>
  <div className={s.split}>
    <div className={s.stack}>
      <label className={s.box}>Nombre<input value={d.name} maxLength={60} onChange={e=>patch({name:e.target.value})}/></label>
      <label className={s.box}>Tono<select aria-label="Tono" value={d.tone} onChange={e=>patch({tone:e.target.value})}>{Object.entries(tones).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>
      <label className={s.box}>Mensaje de bienvenida<textarea rows={3} maxLength={600} value={d.welcome} onChange={e=>patch({welcome:e.target.value})}/></label>
      <label className={s.box}>Instrucciones<textarea rows={6} maxLength={3000} placeholder="Indicá al equipo cómo orientar al huésped y cuándo consultar a recepción." value={d.instructions} onChange={e=>patch({instructions:e.target.value})}/><small>{d.instructions.length} / 3000</small></label>
      <small>La bienvenida se muestra en la prueba. Las instrucciones son una guía interna. Solo los flujos y las respuestas aprobadas generan coincidencias.</small>
    </div>
    <section className={s.chat} aria-label="Simulador">
      <header className={s.between}><div className={s.row}><span className={s.spark}>✦</span><div><strong>{d.name||"OlivIA"}</strong><small>Vista previa · Sin envíos</small></div></div><button onClick={()=>{log([]);write("")}}>↻ Reiniciar</button></header>
      <div ref={end} className={s.chatlog} role="log">
        <div>{d.welcome.replace(/\{\{(agente|hotel)\}\}/g,(_,k)=>k==="hotel"?hotel:d.name)}</div>
        {!approved(d).length&&!history.length&&<div className={s.setup}><small>Prepará las primeras respuestas con los horarios y la ubicación del PMS.</small><button onClick={prepare}>✦ Preparar respuestas</button></div>}
        {!history.length&&<div className={s.prompts}>{questions.map(q=><button key={q} onClick={()=>send(q)}>{q}</button>)}</div>}
        {history.map((q,i)=>{
          const answer=simulate(d,q)
          return <div className={s.exchange} key={i}><div className={s.mine}>{q}</div>
            <small>{answer.kind}{answer.name&&" · "+answer.name}</small>
            <div>{answer.reply}</div>
            {answer.ticket&&<div className={s.note}><strong>Ticket de mantenimiento · Simulación</strong><div>{answer.name} · Prioridad {answer.ticket.toLowerCase()}</div></div>}
          </div>
        })}
      </div>
      <form className={s.composer} onSubmit={e=>{e.preventDefault();send(text)}}>
        <input aria-label="Consulta de prueba" value={text} maxLength={2000} placeholder="Escribí una consulta de prueba" onChange={e=>write(e.target.value)}/><button className={s.primary} disabled={!text.trim()}>Probar</button>
      </form>
    </section>
  </div>
 </>
}
export function Channels({d,patch,state}){
 return <>
   <p>Elegí cómo respondería el agente. Solo el portal admite aplicación. Los demás canales quedan como preferencias de prueba, sin conexión ni envíos.</p>
   <div className={s.note}><b>Apagado</b> · Sin intervención. <b>Sugerir</b> · Recepción revisa el texto. <b>Automático</b> · Solo los flujos del portal pueden publicar respuestas.</div>
   {[["Canales directos",["chat","portal","sms","whatsapp","email","telegram"]],["Agencias de viaje en línea",["airbnb","booking","expedia"]]].map(([label,keys])=>
     <section className={s.group} key={label}><h4>{label}</h4>{keys.map(k=><div className={s.channel} key={k}>
      <div className={s.row}><span aria-hidden className={s.logo} data-id={k}>{({chat:"••",portal:"HL",sms:"S",whatsapp:"W",email:"@",telegram:"T",booking:"B.",expedia:"E",airbnb:"A"})[k]}</span><b>{channels[k]}</b>
        <small>{k==="portal"?"Actual · "+modes[state.mode]:"Sin conexión"}</small></div>
      <Choices label={channels[k]} items={modes} value={d.channels[k]||"off"} set={v=>patch({channels:{...d.channels,[k]:v}})}/>
     </div>)}</section>)}
    <small>El portal limita las respuestas automáticas a una cada cinco minutos por conversación. Las preguntas frecuentes siempre quedan para revisión. Los flujos de mantenimiento pueden crear tickets incluso en modo sugerencia.</small>
 </>
}
const blank={name:"",terms:[],enabled:false,reply:"",category:"Información",ticket:false,priority:"normal"}
function FlowForm({value,close,save,state}){
 const [r,edit]=useState(value||blank),[terms,write]=useState(r.terms.join(", ")),[error,fail]=useState("")
 function patch(v){edit({...r,...v})}
 function submit(e){
  e.preventDefault()
  const next={...r,category:r.category||"Información",terms:[...new Set(terms.split(",").map(t=>t.trim()).filter(Boolean))],updated:new Date().toISOString()}
  if(ruleIssue(next))return fail(ruleIssue(next))
  save(next);close()
 }
 return <Dialog title={value?"Editar flujo":"Nuevo flujo"} close={close}>
  <form className={s.stack} onSubmit={submit}>
   <label>Nombre del flujo<input autoFocus required maxLength={80} value={r.name} onChange={e=>patch({name:e.target.value})}/></label>
   <label>Categoría<select value={r.category||"Información"} onChange={e=>patch({category:e.target.value})}>{ruleGroups.map(v=><option key={v}>{v}</option>)}</select></label>
   <label>Frases que inician el flujo<input required maxLength={1100} placeholder="aire acondicionado, no enfría" value={terms} onChange={e=>write(e.target.value)}/></label>
   <small>Separalas con comas. Se aplica el primer flujo activo que encuentre una frase literal.</small>
   <label>Respuesta del hotel<textarea required maxLength={1500} rows={3} value={r.reply} onChange={e=>patch({reply:e.target.value})}/></label>
   <label className={s.check}><input type="checkbox" checked={r.ticket} onChange={e=>patch({ticket:e.target.checked})}/>Crear ticket de mantenimiento</label>
   {r.ticket&&<><label>Prioridad<select aria-label="Prioridad" value={r.priority} onChange={e=>patch({priority:e.target.value})}>{Object.entries(priorities).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    <small>{state.mayTicket?"También puede crear tickets en modo sugerencia.":"Solo disponible para simulación con los permisos actuales."}</small></>}
   <label className={s.check}><input type="checkbox" checked={r.enabled} onChange={e=>patch({enabled:e.target.checked})}/>Activo en el borrador</label>
   {error&&<div role="alert">{error}</div>}
   <div className={s.end}><button type="button" onClick={close}>Cancelar</button><button className={s.primary}>Guardar flujo</button></div>
  </form>
 </Dialog>
}
export function Flows({d,patch,state}){
 const [idx,pick]=useState(null),[q,search]=useState("")
 const rules=d.rules,set=rules=>patch({rules}),change=(i,v)=>set(rules.map((r,n)=>i===n?v:r))
 const rows=rules.map((r,i)=>[r,i]).filter(([r])=>clean([r.name,r.category,...r.terms].join(" ")).includes(clean(q)))
 async function remove(r,i){
  if(await confirmPms(r.name,{title:"¿Quitar el flujo del borrador?",accept:"Quitar",danger:true}))set(rules.filter((_,n)=>n!==i))
 }
 return <>
   <div className={s.between}><input type="search" placeholder="Buscar flujos" aria-label="Buscar flujos" value={q} onChange={e=>search(e.target.value)}/>
   <button className={s.primary} disabled={rules.length>=20} onClick={()=>pick(-1)}>+ Nuevo flujo</button></div>
   <div className={s.scroll}><table><thead><tr><th>Activo</th><th>Nombre</th><th>Categoría</th><th>Pasos</th><th>Actualización</th><th>Acciones</th></tr></thead>
   <tbody>{rows.map(([r,i])=><tr key={i}>
    <td><button role="switch" aria-label={"Activar "+r.name} aria-checked={r.enabled} className={s.toggle} onClick={()=>change(i,{...r,enabled:!r.enabled,updated:new Date().toISOString()})}><span/></button></td>
    <td><b>{i+1}. {r.name}</b><small>{r.terms.join(", ")}</small></td><td>{r.category||"Información"}</td>
    <td>{r.ticket?"2 · Respuesta y ticket":"1 · Respuesta"}</td><td>{dateLabel(r.updated)}</td>
    <td><div className={s.row}><button onClick={()=>pick(i)}>Editar</button>
    <button disabled={!i} aria-label={"Subir "+r.name} onClick={()=>set(move(rules,i,-1))}>↑</button>
    <button disabled={i===rules.length-1} aria-label={"Bajar "+r.name} onClick={()=>set(move(rules,i,1))}>↓</button>
    <button aria-label={"Quitar "+r.name} onClick={()=>remove(r,i)}>×</button></div></td>
   </tr>)}</tbody></table></div>
   {!rows.length&&<div className={s.empty}>{q?"No hay resultados.":"Creá un flujo para responder una consulta o derivar un pedido a mantenimiento."}</div>}
   <small>Se usa la primera coincidencia activa, de arriba hacia abajo. {rules.length} de 20 flujos. Probá la respuesta en Agente antes de aplicarla.</small>
   {idx!==null&&<FlowForm state={state} value={rules[idx]} close={()=>pick(null)} save={v=>{if(idx<0)set([...rules,v]);else change(idx,v);search("")}}/>}
 </>
}
