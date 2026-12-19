"use client"
import {useRef,useState} from "react"
import {confirmPms} from "../../core/pmsConfirm"
import {candidates,accept,clean,validUrl,replaceSource,sections} from "./agentStudio.mjs"
import {Choices,Dialog,dateLabel} from "./AgentControls"
import s from "./agentStudio.module.css"

const uid=()=>crypto.randomUUID()
const label={doc:"Documentos",faq:"Preguntas frecuentes",web:"Sitios web"}
function SourceForm({kind,close,save,item,count}){
 const [r,edit]=useState(item||{kind,id:uid(),title:"",url:"",body:"",private:true}),[error,fail]=useState(""),[busy,lock]=useState(false)
 const doc=kind==="doc",input=useRef(null)
 async function file(f){
   if(!f||busy)return
   if(!/\.(txt|md)$/i.test(f.name)||f.size>80000)return fail("Elegí un archivo TXT o MD de hasta 80 KB.")
   lock(true);fail("")
   try{
     const body=await f.text()
     if(!body.trim()||body.length>20000||/[\u0000\ufffd]/.test(body))return fail("Usá texto UTF-8 con hasta 20.000 caracteres.")
     edit(old=>({...old,title:old.title||f.name.slice(0,100),body}))
   }catch{fail("No se pudo leer el documento. Podés pegar el texto.")}
   finally{lock(false)}
 }
 function submit(e){
   e.preventDefault()
   if(!r.title.trim()||doc&&!r.body.trim())return fail("Completá el nombre y el contenido.")
   if(!doc&&!validUrl(r.url))return fail("Usá una URL HTTPS pública, sin credenciales, parámetros ni fragmentos.")
   save({...r,title:r.title.trim(),url:doc?"":new URL(r.url).href,updated:new Date().toISOString()});close()
 }
 return <Dialog title={item?"Editar fuente":doc?"Cargar documento":"Agregar sitio web"} close={close}>
   <form onSubmit={submit} className={s.stack}>
     <div>Acceso</div><Choices label="Acceso" items={{public:"Público",private:"Privado"}} value={r.private?"private":"public"} set={v=>edit({...r,private:v==="private"})}/>
     <small>{r.private?"Solo para administración. No se usa en respuestas.":"Puede generar respuestas que revisará el hotel."} Evitá datos personales, claves e información de pago.</small>
     <label>Nombre de la fuente<input required maxLength={100} value={r.title} onChange={e=>edit({...r,title:e.target.value})}/></label>
     {doc?<><input ref={input} type="file" hidden accept=".txt,.md" onChange={e=>file(e.target.files[0])}/>
       <button type="button" className={s.drop} disabled={busy} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();file(e.dataTransfer.files[0])}} onClick={()=>input.current.click()}>Elegí un archivo o arrastralo acá · TXT o MD</button></>:
       <label>Dirección web<input type="url" required maxLength={500} placeholder="https://" value={r.url} onChange={e=>edit({...r,url:e.target.value})}/></label>}
     <label>{doc?"Contenido":"Extracto revisado"}<textarea maxLength={20000} value={r.body} onChange={e=>edit({...r,body:e.target.value})} rows={5} placeholder="¿Hay desayuno? Se sirve de 7 a 10."/></label>
     <small>{!doc&&"El enlace queda como referencia, sin visitar la web. "}Para generar respuestas, escribí una pregunta y su respuesta en cada línea. Se guarda solo el texto.</small>
     {!!count&&<div className={s.note}>Editar esta fuente retira {count} respuestas vinculadas del borrador. Podrás generarlas de nuevo. El portal mantendrá su versión anterior hasta que apliques los cambios.</div>}
     {error&&<div role="alert">{error}</div>}
     <div className={s.end}><button type="button" onClick={close}>Cancelar</button><button disabled={busy} className={s.primary}>Guardar fuente</button></div>
   </form>
 </Dialog>
}
function Question({item,close,save}){
 const [r,set]=useState(item||{id:uid(),group:"Hotel",question:"",answer:"",active:false,source:""})
 return <Dialog title={item?"Editar pregunta":"Nueva pregunta"} close={close}>
   <form className={s.stack} onSubmit={e=>{e.preventDefault();save({...r,question:r.question.trim(),answer:r.answer.trim(),active:r.active&&!!r.answer.trim()});close()}}>
    <label>Sección<select value={r.group} onChange={e=>set({...r,group:e.target.value})}>{sections.map(g=><option key={g}>{g}</option>)}</select></label>
    <label>Pregunta<input autoFocus required maxLength={200} value={r.question} onChange={e=>set({...r,question:e.target.value})}/></label>
    <label>Respuesta<textarea rows={5} maxLength={1500} value={r.answer} onChange={e=>set({...r,answer:e.target.value,active:false})}/></label>
    <label className={s.check}><input type="checkbox" disabled={!r.answer.trim()} checked={r.active} onChange={e=>set({...r,active:e.target.checked})}/>Aprobada para sugerir al equipo</label>
    <div className={s.end}><button type="button" onClick={close}>Cancelar</button><button className={s.primary} disabled={r.question.trim().length<3}>Guardar pregunta</button></div>
   </form>
 </Dialog>
}
function Generator({d,patch,close,facts}){
 const rows=candidates(d,facts),[used,mark]=useState([])
 const remaining=rows.filter(r=>!used.includes(r.question))
 function take(list){
   const faqs=accept(d.faqs,list,uid)
   patch({faqs})
   mark([...used,...list.map(r=>r.question)])
 }
 const fits=remaining.filter(r=>!d.faqs.some(f=>clean(f.question)===clean(r.question))).length+d.faqs.length<=100
 return <Dialog title="Generar respuestas" close={close}>
   <p>Revisá los horarios y la ubicación del PMS, y los pares de pregunta y respuesta de las fuentes públicas. Al aceptar, quedan aprobados en el borrador.</p>
   <div className={s.stack}>{remaining.map(r=><div className={s.note} key={r.question}>
     <div className={s.between}><b>{r.question}</b><button disabled={d.faqs.length>=100&&!d.faqs.some(f=>clean(f.question)===clean(r.question))} onClick={()=>take([r])}>Aceptar</button></div>
     <p>{r.answer}</p><small>{r.source==="pms"?"Datos del PMS":d.sources.find(a=>a.id===r.source)?.title}</small></div>)}
    {!remaining.length&&<p>{used.length?"Se incorporaron las respuestas al borrador.":"No hay respuestas nuevas. Revisá los horarios del PMS o agregá una fuente pública con preguntas y respuestas."}</p>}</div>
   <div className={s.end}><button onClick={close}>Cerrar</button>{!!remaining.length&&<button className={s.primary} disabled={!fits} onClick={()=>{take(remaining);close()}}>Aceptar todas</button>}</div>
 </Dialog>
}
export default function Knowledge({state,d,patch,generate}){
 const [tab,open]=useState(generate?"faq":"doc"),[filter,show]=useState("all"),[group,select]=useState("all"),[q,search]=useState(""),[form,edit]=useState(generate?{generate:true}:null)
 const faq=tab==="faq",doc=tab==="doc",close=()=>edit(null)
 const status=r=>!r.answer?"Sin respuesta":r.active?"Aprobada":"En revisión"
 const rows=(faq?d.faqs:d.sources.filter(r=>r.kind===tab)).filter(r=>
    clean(faq?r.question+" "+r.answer:r.title+" "+r.url).includes(clean(q))&&
    (group==="all"||r.group===group)&&(filter==="all"||(faq?status(r):r.private?"Privado":"Público")===filter))
 function go(k){open(k);select("all");search("");show("all")}
 const linked=id=>d.faqs.filter(r=>r.source===id).length
 async function remove(r){
   const count=linked(r.id)
   if(!await confirmPms(count?"Se retirarán también "+count+" respuestas vinculadas del borrador. El portal mantiene su versión hasta aplicar los cambios.":r.title||r.question,{title:"¿Quitar del borrador?",accept:"Quitar",danger:true}))return
   patch(faq?{faqs:d.faqs.filter(a=>a.id!==r.id)}:replaceSource(d,r.id,null))
 }
 const actions=r=><div className={s.row}><button onClick={()=>edit({item:r})}>Editar</button><button aria-label={"Quitar "+(r.title||r.question)} onClick={()=>remove(r)}>×</button></div>
 return <>
   <nav className={s.tabs}>{Object.entries(label).map(([k,v])=><button key={k} aria-pressed={k===tab} onClick={()=>go(k)}>{v}</button>)}</nav>
   <p>{faq?"Las preguntas aprobadas sirven para sugerir respuestas a recepción.":doc?"Solo los documentos públicos pueden aportar respuestas.":"Guardá enlaces del hotel y de las agencias con un extracto revisado."}</p>
   <div className={s.between}>
    <div className={s.row}>
     <input type="search" aria-label="Buscar fuente o pregunta" placeholder={faq?"Buscar preguntas":doc?"Buscar documentos":"Buscar sitios"} value={q} onChange={e=>search(e.target.value)}/>
     <select aria-label="Filtrar por estado" value={filter} onChange={e=>show(e.target.value)}><option value="all">Todos</option>{(faq?["Aprobada","En revisión","Sin respuesta"]:["Público","Privado"]).map(v=><option key={v}>{v}</option>)}</select>
     {faq&&<select aria-label="Filtrar por sección" value={group} onChange={e=>select(e.target.value)}><option value="all">Todas las secciones</option>{sections.map(g=><option key={g}>{g}</option>)}</select>}
    </div>
    <div className={s.row}>{faq&&<button onClick={()=>edit({generate:true})}>✦ Generar respuestas</button>}
    <button className={s.primary} disabled={faq?d.faqs.length>=100:d.sources.length>=24} onClick={()=>edit({})}>{faq?"+ Agregar pregunta":doc?"↑ Cargar documento":"+ Agregar sitio web"}</button></div>
   </div>
   {faq?sections.map(g=>{
     const list=rows.filter(r=>r.group===g)
     return list.length?<details key={g} open className={s.group}><summary>{g} · {list.length}</summary>{list.map(r=><div key={r.id} className={s.faq}>
       <b>{r.question}</b><div>{r.answer||"Pendiente"}<small>{r.source==="pms"?"PMS":d.sources.find(a=>a.id===r.source)?.title||"Manual"}</small></div><span className={s.tag} data-ok={r.active}>{status(r)}</span>{actions(r)}
     </div>)}</details>:null
   }):<div className={s.scroll}><table><thead><tr><th>Nombre</th><th>Acceso</th><th>Estado</th><th>Actualización</th><th>Acciones</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.id}><td><b>{r.title}</b><small>{r.url}</small></td><td>{r.private?"Privado":"Público"}</td><td>{r.body?"Texto cargado":"Solo referencia"}</td><td>{dateLabel(r.updated)}</td><td>{actions(r)}</td></tr>)}</tbody>
   </table></div>}
   {!rows.length&&<div className={s.empty}>{q||filter!=="all"||group!=="all"?"No hay resultados.":faq?"Generá respuestas con los datos del hotel o agregá una pregunta.":"Todavía no agregaste "+label[tab].toLowerCase()+"."}</div>}
   <small>{faq?d.faqs.length+" de 100 preguntas":d.sources.length+" de 24 fuentes entre documentos y sitios web"}</small>
   {form&&(form.generate?<Generator {...{d,patch,close}} facts={state.facts}/>:faq?<Question close={close} item={form.item} save={r=>{patch({faqs:[r,...d.faqs.filter(a=>a.id!==r.id)]});go(tab)}}/>:
     <SourceForm kind={tab} item={form.item} close={close} count={linked(form.item?.id)} save={r=>{patch(replaceSource(d,r.id,r));go(tab)}}/>)}
 </>
}
