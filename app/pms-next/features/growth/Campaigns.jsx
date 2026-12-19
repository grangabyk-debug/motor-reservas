"use client"
import {useEffect,useRef,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import {usePendingChanges,confirmDiscardAsync} from "../../core/SaveChanges"
import {confirmPms} from "../../core/pmsConfirm"
import PmsIcon from "../../components/shell/PmsIcons"
import CampaignDesign,{Preview,Gallery,Thumb} from "./CampaignDesign"
import {Counts,Audience,Schedule} from "./CampaignAudience"
import {audienceTitle,audience,automated,cleanSearch,createCampaign,design,gallery,issues,kinds,rules,schedule,steps} from "./campaignModel.mjs"
import s from "./campaigns.module.css"

const icons={
  tag:"M3 3h9l9 9-9 9-9-9ZM8 8h.1",speaker:"M3 9h5l12-5v16L8 15H3ZM8 9v6m-2 0 2 6h3l-2-5",
  mail:"M3 6h18v14H3ZM3 6l9 7 9-7",heart:"M12 21 4 13C-2 6 7 0 12 7c5-7 14-1 8 6Z",
  file:"M5 3h10l4 4v14H5ZM14 3v5h5M9 13h6m-6 4h6",case:"M3 7h18v13H3ZM9 7V4h6v3M7 7v13M17 7v13",
  bell:"M2 19h20M4 16a8 8 0 0 1 16 0ZM12 8V5m-2 0h4",award:"m2 9 10-5 10 5-10 5ZM6 11v6l6 3 6-3v-6M3 10v7",
  cake:"M3 13h18v8H3ZM7 9v4m5-4v4m5-4v4M7 4v1m5-1v1m5-1v1M3 17q3 3 6 0 3 3 6 0 3 3 6 0",
  eye:"M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  edit:"m4 16 13-13 4 4-13 13-5 1ZM15 5l4 4"
}
function Icon({name,size=25}){
  return icons[name]?<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d={icons[name]}/></svg>:<PmsIcon name={name} size={size}/>
}
function Tabs({auto,set}){
  return <div className={s.tabs}>{["Únicas","Automatizadas"].map((name,i)=><button key={name} aria-pressed={auto===!!i} onClick={()=>set(!!i)}>{name}</button>)}</div>
}
function ChooseType({auto,set,start,back}){
  return <><div className={s.split}><Tabs {...{auto,set}}/><button onClick={back}>Volver a campañas</button></div>
    <div className={s.tiles}>{Object.entries(kinds).filter(([key])=>automated(key)===auto).map(([key,[label,detail,icon]])=>
      <div className={s.tile} key={key}><button onClick={()=>start(key)}><Icon name={icon} size={32}/><b>{label}</b><small>{detail}</small></button></div>)}</div>
  </>
}
function List({rows,auto,set,create,open,archive}){
  const [q,type]=useState(""),[filter,search]=useState(""),[state,show]=useState("draft"),[desc,sort]=useState(true)
  const results=rows.filter(r=>r.kind==="campaign"&&automated(r.content.type)===auto&&(state==="both"||r.archived===(state==="archive"))&&cleanSearch(r.content.name).includes(cleanSearch(filter)))
    .sort((a,b)=>(Date.parse(b.updated)-Date.parse(a.updated))*(desc?1:-1))
  return <>
    <div className={s.split}><Tabs {...{auto,set}}/><button className={s.primary} onClick={create}>+ Crear campaña</button></div>
    <div className={s.panel}>
      <div className={s.split}><form className={s.row} onSubmit={e=>{e.preventDefault();search(q)}}><input type="search" placeholder="Buscar por nombre" aria-label="Buscar por nombre" value={q} onChange={e=>type(e.target.value)}/>
        <button type="submit">Buscar</button><button type="button" onClick={()=>{search("");type("")}}>Limpiar</button></form>
        <select aria-label="Estado de campaña" value={state} onChange={e=>show(e.target.value)}><option value="both">Todos los estados</option><option value="draft">Borradores</option><option value="archive">Archivadas</option></select></div>
      <div className={s.table}><table>
        <thead><tr><th>Nombre de campaña</th><th>Tipo</th><th>Estado</th><th>Entrega</th><th><button onClick={()=>sort(!desc)}>Actualización {desc?"↓":"↑"}</button></th><th>Acciones</th></tr></thead>
        <tbody>{results.map(r=><tr key={r.id}><td><div className={s.campaignName}><Thumb item={r.content}/><b>{r.content.name}</b></div></td><td>{kinds[r.content.type][0]}</td>
          <td><span className={s.pill}>{r.archived?"Archivada":"Borrador"}</span></td><td>Sin envío</td><td>{new Date(r.updated).toLocaleString("es-AR",{dateStyle:"short",timeStyle:"short"})}</td>
          <td><div className={s.row}>{!r.archived&&<button title="Editar" aria-label={"Editar "+r.content.name} onClick={()=>open(r)}><Icon name="edit" size={15}/></button>}
            <button onClick={()=>open(r,true)}>Duplicar</button><button onClick={()=>archive(r)}>{r.archived?"Restaurar":"Archivar"}</button></div></td></tr>)}</tbody>
      </table></div>
      {!results.length&&<div className={s.empty}><Icon name="mail" size={33}/><h3>{filter?"Sin resultados":state==="archive"?"Sin campañas archivadas":"Todavía no hay campañas "+(auto?"automatizadas":"únicas")}</h3>
        {!filter&&state!=="archive"&&<p>Elegí un tipo de campaña y guardá tu primer borrador.</p>}</div>}
    </div>
  </>
}
function Setup({d,patch}){
  const fields=[
    ["name","Nombre de la campaña","Identificá el borrador dentro del hotel.",100],
    ["subject","Asunto","Lo primero que verá el huésped en su bandeja de entrada.",150],
    ["preview","Línea de vista previa","Una frase corta para acompañar el asunto.",200],
    ["sender","Correo del remitente","Se utiliza solo en la vista previa.",254],
    ["from","Nombre del remitente","Usá el nombre con el que tus huéspedes conocen al hotel.",100]
  ]
  if(d.type==="optin")fields.push(["link","URL de confirmación","Destino previsto para el enlace. No registra suscripciones.",500])
  return <>{fields.map(([k,label,hint,limit])=><label key={k}>{label}<input aria-label={label} type={k==="sender"?"email":k==="link"?"url":"text"} maxLength={limit} value={d[k]} onChange={e=>patch({[k]:e.target.value})}/><small>{hint}</small></label>)}</>
}
function Review({d,data,hotel,go}){
  const sections=[<div key="summary"><b>{d.subject}</b><p>{d.from} · {d.sender}</p><p>{d.preview}</p>{d.link&&<p>{d.link}</p>}</div>,
    <Preview key="preview" {...{d,hotel}} compact/>,<div key="audience"><p>{audienceTitle(d)}</p><Counts d={d} stats={data.stats}/></div>,
    <p key="schedule">{schedule(d)} · {data.zone.replaceAll("_"," ")} · Inactiva</p>]
  return <><h3>Revisá tu campaña</h3><p>El alcance corresponde al segmento actual. No se ejecutan reglas ni se envían mensajes.</p>
    {sections.map((node,i)=><section key={i} className={s.review}><div className={s.split}><b>{steps[i]}</b><button aria-label={"Editar "+steps[i]} onClick={()=>go(i)}><Icon name="edit" size={16}/></button></div>{node}</section>)}
  </>
}
function Simulation({d,hotel,close}){
  const ref=useRef(null),[name,rename]=useState("Alex")
  useEffect(()=>{const el=ref.current;el.showModal();return()=>el.close()},[])
  return <dialog ref={ref} className={s.dialog} aria-label="Simulación de correo" onCancel={close}>
    <div className={s.split}><h2>Simulación de correo</h2><button onClick={close}>Cerrar</button></div>
    <label>Nombre de ejemplo<input maxLength={50} value={name} onChange={e=>rename(e.target.value)}/></label>
    <Preview d={d} hotel={hotel} guest={name}/>
  </dialog>
}
const pages={summary:["Resumen","grid"],segments:["Huéspedes y segmentos","guest"],list:["Lista de campañas","mail"],templates:["Plantillas","file"]}
function Summary({data,show}){
  const cards=[["list","Borradores",data.items.filter(r=>r.kind==="campaign"&&!r.archived).length],["segments","Perfiles",data.stats["all|all"]?.total||0],["segments","Correos con permiso",data.stats["all|all"]?.eligible||0],["templates","Mis plantillas",data.items.filter(r=>r.kind==="template"&&!r.archived).length]]
  return <><div className={s.tiles}>{cards.map(([id,label,n])=><div className={s.tile} key={label}><button onClick={()=>show(id)}><span className={s.glyph}>{n}</span>{label}</button></div>)}</div>
    <div className={s.panel}><h3>Alcance de email en el alojamiento</h3><Counts d={{segment:"all",refine:"all"}} stats={data.stats}/></div></>
}
export default function Campaigns({propertyId,property}){
  const [data,store]=useState(null),[busy,lock]=useState(false),[error,fail]=useState(""),[notice,notify]=useState("")
  const [page,show]=useState("list"),[auto,set]=useState(false),[row,edit]=useState(null),[base,remember]=useState(null),[step,go]=useState(0),[test,simulate]=useState(false)
  const hotel=property?.name||"Mi alojamiento",running=useRef(false),heading=useRef(null),d=row?.content
  const dirty=Boolean(row&&(!row.id||JSON.stringify(row.content)!==JSON.stringify(base)))
  const reset=()=>{edit(null);go(0);remember(null);simulate(false);show("list")}
  usePendingChanges("growth",dirty,reset)
  async function call(op="read",arg={}){
    if(running.current)return
    fail("");notify("");running.current=true;lock(true)
    try{
      const {data:out,error:e}=await supabase.rpc("hl_crm_campaigns",{p_property:propertyId,p_action:op,p_input:arg})
      if(e||!out)throw e||Error()
      if(op==="read")store(out)
      else store(old=>({...old,items:[out,...old.items.filter(r=>r.id!==out.id)]}))
      return out
    }catch(e){
      if(e?.code==="42501"){store(null);reset()}
      fail(e?.code==="42501"?"CRM Marketing no está habilitado para esta cuenta.":e?.code==="P0002"?"El borrador cambió en otra sesión. Actualizá la lista antes de volver a editar.":e?.code==="22023"?"Revisá el contenido y el tamaño del borrador.":"No se pudo confirmar la operación. Actualizá la lista para comprobar el estado.")
    }finally{running.current=false;lock(false)}
  }
  useEffect(()=>{call()},[propertyId])
  useEffect(()=>{if(heading.current)heading.current.scrollIntoView({block:"nearest"})},[step,page,!!row,error,notice])
  function patch(values){edit(old=>({...old,content:{...old.content,...values}}));fail("");notify("")}
  function navigate(p){show(p);notify("");fail("")}
  function open(item,copy=false){
    const content={...createCampaign(item.content.type,hotel,data.sender),...item.content,...(copy?{name:("Copia de "+item.content.name).slice(0,100)}:{})}
    edit({...(!copy&&item.id?{id:item.id,revision:item.revision}:{}),kind:"campaign",content})
    set(automated(content.type));remember(content);go(0);navigate("list")
  }
  function start(type,values={}){open({content:{...createCampaign(type,hotel,data.sender),...values}})}
  async function save(){
    if(!d.name.trim()){go(0);fail("Ingresá un nombre para guardar el borrador.");return}
    if(new TextEncoder().encode(JSON.stringify(row)).length>50000){fail("El borrador supera el máximo de 50 KB. Acortá el contenido.");return}
    const saved=await call("save",{...row,content:{...d,name:d.name.trim()}})
    if(saved){reset();notify("Borrador guardado. No se programó ningún envío.")}
  }
  async function archive(item){
    if(busy||!await confirmPms(item.content.name,{title:item.archived?"¿Restaurar?":"¿Archivar?",accept:item.archived?"Restaurar":"Archivar"}))return
    if(await call(item.archived?"restore":"archive",{id:item.id,revision:item.revision}))notify(item.archived?"Restaurado.":"Archivado.")
  }
  async function saveResource(kind,content,previous){
    const saved=await call("save",{kind,content,...(previous?{id:previous.id,revision:previous.revision}:{})})
    if(saved)notify(kind==="segment"?"Segmento guardado.":"Plantilla guardada.")
    return saved
  }
  async function advance(next){
    const errors=issues(d,data.today),first=errors.findIndex((msg,i)=>msg&&i<next)
    if(next>step&&first!==-1){go(first);fail(errors[first]);return}
    if(next===4&&!await call())return
    go(next);fail("");notify("")
  }
  const reload=()=>call()
  const message=<>{error&&<div className={s.error} role="alert">{error} <button onClick={reload}>Actualizar lista</button></div>}{notice&&<div className={s.notice} role="status">{notice}</div>}</>
  if(!data)return <section className={s.crm}>{message}{!error&&<p>Cargando campañas…</p>}</section>
  const templates=data.items.filter(r=>r.kind==="template"&&!r.archived)
  const shared={data,hotel,busy,reload,saveResource}
  const cancel=async()=>{if(!busy&&await confirmDiscardAsync(dirty)){reset();fail("");notify("")}}
  const archived=data.items.filter(r=>r.archived&&r.kind===(page==="segments"?"segment":"template"))
  return <section aria-label="CRM Marketing" className={s.crm} aria-busy={busy}>
    <div className={s.top} ref={heading}><h2>{d?(row.id?"Editar campaña":"Crear campaña"):page==="create"?"Crear campaña":page==="list"?"Campañas":pages[page][0]}</h2>
      <div className={s.row}><span className={s.pill}>Sin envíos</span>
        {d?<><button disabled={busy} onClick={cancel}>Salir</button>{step<4&&<button disabled={busy} onClick={save}>Guardar y salir</button>}
          {step===4&&<><button onClick={()=>simulate(true)}>Simular prueba</button><button disabled={busy} className={s.primary} onClick={save}>Guardar borrador</button></>}</>:<button disabled={busy} onClick={reload}><Icon name="refresh" size={16}/>Actualizar</button>}
      </div>
    </div>
    {message}
    {!d?<div className={s.layout}>
      <nav aria-label="CRM Marketing" className={s.side}>{Object.entries(pages).map(([id,[name,icon]])=><button key={id} aria-current={(page==="create"?"list":page)===id?"page":undefined} onClick={()=>navigate(id)}><Icon name={icon} size={16}/>{name}</button>)}</nav>
      <div className={s.stack}>
        {page==="summary"&&<Summary data={data} show={navigate}/>}
        {page==="list"&&<List {...{auto,set,open,archive}} rows={data.items} create={()=>navigate("create")}/>}
        {page==="create"&&<ChooseType {...{auto,set,start}} back={()=>navigate("list")}/>}
        {page==="templates"&&<><h3>Mis plantillas</h3>{templates.length?<Gallery items={templates} choose={item=>start("other",design(item))} manage={archive}/>:<p>Guardá un diseño desde una campaña para reutilizarlo.</p>}
          <h3>Galería de plantillas</h3><Gallery items={gallery} choose={item=>start("other",design(item))}/></>}
        {page==="segments"&&<Audience {...shared} manage={archive} select={item=>start("other",rules(item))}/>}
        {["segments","templates"].includes(page)&&archived.length>0&&<details><summary>Archivo ({archived.length})</summary>{archived.map(r=><div className={s.split} key={r.id}>{r.content.name}<button onClick={()=>archive(r)}>Restaurar</button></div>)}</details>}
      </div>
    </div>:<div className={s.wizard}>
      <nav className={s.steps} aria-label="Pasos de campaña">{steps.map((name,i)=><button key={i} aria-label={name} aria-current={step===i?"step":undefined} disabled={busy} onClick={()=>advance(i)}><b>{i<step?"✓":i+1}</b><span>{name}</span></button>)}</nav>
      <fieldset className={s.panel} disabled={busy}>
        <div className={s.split}><h3>{steps[step]}</h3><small>{kinds[d.type][0]} · {automated(d.type)?"Automatizada":"Única"}</small></div>
        {step===0&&<Setup {...{d,patch}}/>}
        {step===1&&<CampaignDesign {...{d,patch,hotel,templates,saveResource,busy}}/>}
        {step===2&&<><div className={s.notice}>Selección · {audienceTitle(d)} · {audience(data.stats,d).eligible} correos con permiso</div>
          <Audience {...shared} initial={d} select={values=>patch(values)}/></>}
        {step===3&&<Schedule {...{d,data,patch}}/>}
        {step===4&&<Review {...{d,data,hotel,go}}/>}
        <div className={s.split}><button onClick={()=>step?advance(step-1):cancel()}>{step?"‹ Anterior":"Cancelar"}</button>
          {step<4?<button className={s.primary} onClick={()=>advance(step+1)}>Siguiente ›</button>:<button className={s.primary} onClick={save}>Guardar y salir</button>}</div>
      </fieldset>
      {test&&<Simulation d={d} hotel={hotel} close={()=>simulate(false)}/>}
    </div>}
  </section>
}
