"use client"
import {useState,useEffect,useRef} from "react"
import {supabase} from "../../../../lib/supabase"
import PmsViewportDialog from "../../components/system/PmsViewportDialog"
import {standard,flags,prettyDay,readAll,formCols} from "./deskModel.mjs"
import {prepareCards} from "./arrivalModel.mjs"
import s from "./deskTools.module.css"

export default function ArrivalCards({pid,day,hotel,rows}){
 const [open,show]=useState(false)
 return <><button type="button" disabled={!rows.length} onClick={()=>show(true)}>Fichas de ingreso</button>
  {open&&(day?<Picker key={pid+day} {...{pid,day,hotel,rows}} close={()=>show(false)}/>:<DailyPicker key={pid} {...{pid,hotel,rows}} close={()=>show(false)}/>)}</>
}
function DailyPicker({pid,hotel,rows,close}){
 const days=[...new Set(rows.map(r=>r.arrival).filter(Boolean))].sort()
 const [chosen,chooseDay]=useState(days[0])
 const day=days.includes(chosen)?chosen:days[0]
 return <Picker key={day} {...{pid,day,hotel,close,days,chooseDay}} rows={rows.filter(r=>r.arrival===day)}/>
}
function Picker({pid,day,hotel,rows,close,days,chooseDay}){
 const [forms,set]=useState(null),[id,choose]=useState(""),[busy,lock]=useState(false),[error,fail]=useState("")
 const [selected,pick]=useState(()=>new Set(rows.map(r=>r.id))),[cards,preview]=useState(null)
 const page=useRef(null),form=forms?.find(f=>f.id===id)||standard
 useEffect(()=>{
  let live=true
  readAll(()=>supabase.from("hl_arrival_forms").select(formCols).eq("property_id",pid).eq("active",true).order("name")).then(data=>{if(live)set(data)}).catch(()=>{if(live)fail("No se pudieron consultar las plantillas.")})
  return()=>{live=false}
 },[pid])
 async function prepare(){
  if(busy)return
  lock(true);fail("")
  try{preview(await prepareCards(supabase,pid,day,rows,selected,form))}
  catch(e){fail(e instanceof Error?e.message:"No se pudieron preparar las fichas. Actualizá el informe.")}
  finally{lock(false)}
 }
 function print(){
  const frame=document.createElement("iframe")
  frame.title="Impresión de fichas de ingreso"
  frame.style.cssText="position:fixed;right:0;bottom:0;width:1px;height:1px;opacity:0;pointer-events:none"
  document.body.appendChild(frame)
  try{
   const doc=frame.contentDocument
   doc.title="Fichas de ingreso "+day
   const style=doc.createElement("style")
   style.textContent="@page{size:A4;margin:15mm}*{box-sizing:border-box}body{margin:0;font:12pt/1.4 Arial;color:#19283d}article{overflow-wrap:anywhere}article+article{break-before:page}article header{border-top:6px solid #182c46;border-bottom:2px solid #e8b351;padding:12px 0}article h2{font-size:18pt;margin:4px 0}article dl{display:grid;grid-template-columns:1fr 1fr;gap:10px}article dt{font-size:10pt;color:#455569}article dd{margin:0;font-weight:bold}article p{white-space:pre-wrap}article footer{break-inside:avoid;padding-top:65px}article footer div{border-top:1px solid;width:65%;padding-top:8px}li,dd,header{break-inside:avoid}"
   doc.head.appendChild(style)
   doc.body.appendChild(doc.importNode(page.current,true))
   frame.contentWindow.onafterprint=()=>setTimeout(()=>frame.remove(),300)
   frame.contentWindow.focus();frame.contentWindow.print()
   setTimeout(()=>frame.remove(),60000)
  }catch{frame.remove();fail("No pudimos abrir la impresión del navegador.")}
 }
 return <PmsViewportDialog width={740} label="Fichas de ingreso" onClose={close} busy={busy}><div className={s.modal}><div className={s.root}>
  <div className={s.row}><h2>Fichas de ingreso</h2><button type="button" disabled={busy} onClick={close}>Cerrar</button></div>
  <div className={s.hero}><span>Llegadas · {prettyDay(day)}</span><b>{cards?form.name:selected.size+" de "+rows.length+(rows.length===1?" reserva visible":" reservas visibles")}</b><small>Una ficha por reserva. Revisá los datos antes de imprimir o guardar como PDF.</small></div>
  {!cards?<>{days?.length>1&&<label>Fecha de llegada<select value={day} disabled={busy} onChange={e=>chooseDay(e.target.value)}>{days.map(d=><option key={d} value={d}>{prettyDay(d)}</option>)}</select></label>}
   <label>Plantilla<select value={id} disabled={!forms||busy} onChange={e=>choose(e.target.value)}>
   <option value="">{standard.name}</option>{forms?.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
   <p>Incluye titular y datos de estadía{Object.keys(flags).filter(k=>form[k]).map(k=>" · "+flags[k])}. Creá plantillas en Configuración → Campos y fichas de ingreso.</p>
   <div className={s.actions}><button type="button" disabled={busy} onClick={()=>pick(new Set(rows.map(r=>r.id)))}>Todas las visibles</button><button type="button" disabled={busy} onClick={()=>pick(new Set())}>Ninguna</button></div>
   <div className={s.scroll}>{rows.map(r=><label className={s.pick} key={r.id}>
    <input type="checkbox" checked={selected.has(r.id)} disabled={busy} onChange={()=>{const next=new Set(selected);if(next.has(r.id))next.delete(r.id);else next.add(r.id);pick(next)}}/>
    <b>{r.guest}</b><small>#{r.reservation} · {r.room}</small>
   </label>)}</div>
   <div className={s.end}><button className={s.gold} type="button" disabled={busy||!forms||!selected.size} onClick={prepare}>{busy?"Preparando…":"Vista previa"}</button></div>
  </>:<>
   <div className={s.end}><button type="button" onClick={()=>preview(null)}>Cambiar selección</button><button className={s.gold} type="button" onClick={print}>Imprimir / PDF · {cards.length}</button></div>
   <div ref={page}>{cards.map(r=><article key={r.id} className={s.paper}>
    <header><b>{hotel}</b><h2>{form.heading}</h2><span>Reserva #{r.number}</span></header>
    <dl>{[["Titular",r.guest],["Habitación",r.room],["Llegada",r.arrival],["Salida",r.departure],["Pasajeros",r.pax],
     ...(form.contact?[["Contacto",r.contact]]:[]),...(form.documents?[["Documento",r.document]]:[]),...r.custom].map(([label,v],i)=><div key={i}><dt>{label}</dt><dd>{v||"—"}</dd></div>)}</dl>
    {form.companions&&r.pax>1&&<><b>Acompañantes</b><ul>{r.occupants.map(([name,doc],i)=><li key={i}>{name}{doc?" · "+doc:""}</li>)}</ul>
     {r.pax-1>r.occupants.length&&<p>Datos de acompañantes por completar ({r.pax-1-r.occupants.length})</p>}</>}
    {form.terms&&<p>{form.terms}</p>}<footer><div>{form.signature}</div></footer>
   </article>)}</div>
  </>}
  {error&&<p role="alert">{error}</p>}
 </div></div></PmsViewportDialog>
}
