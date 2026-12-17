"use client"
import{useEffect,useRef,useState}from"react"
import PmsViewportDialog from"../../components/system/PmsViewportDialog"
import{changePlanningRoom,readStayWindow}from"./planningStayData"
import{firstCut,lastNight,freeSegmentRooms,stayParts}from"./planningStayModel.mjs"
import s from"./planningStayEditor.module.css"

const label=d=>d?d.split("-").reverse().join("/"):"—"
const nights=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000)
const price=(v,c)=>new Intl.NumberFormat("es-AR",{style:"currency",currency:c||"ARS"}).format(v)

export default function PlanningStayEditor({action,item,propertyId,inventory,onDone,onClose,stale}){
 const split=action==="split",transfer=action==="transfer",title=transfer?"Confirmar traslado":split?"Dividir estadía":"Desasignar habitación"
 const {fecha_entrada:start,fecha_salida:end,habitacion_id:source}=item
 const origin=inventory.find(r=>Number(r.id)===Number(source))
 const [rows,setRows]=useState(()=>[{start,room:source},{start:firstCut(start),room:""}])
 const [reason,setReason]=useState(""),[stock,setStock]=useState(null),[error,setError]=useState(""),[saving,setSaving]=useState(false),[refresh,setRefresh]=useState(0)
 const lock=useRef(false)
 useEffect(()=>{
  if(!split)return
  let active=true
  setStock(null);setError("")
  readStayWindow(propertyId,start,end).then(result=>{if(active)setStock(result)}).catch(()=>{if(active)setError("No se pudo consultar disponibilidad para todas las noches.")})
  return()=>{active=false}
 },[propertyId,split,start,end,refresh])
 const parts=split?stayParts(start,end,rows):null
 const choices=rows.map((row,i)=>!i||!stock?[]:freeSegmentRooms(inventory,stock.reservations,stock.blocks,item,row.start,rows[i+1]?.start??end).filter(r=>!rows.some((x,j)=>j!==i&&String(x.room)===String(r.id))))
 const valid=!stale&&(transfer||reason.trim().length>=3)&&(!split||parts&&parts.every(({room},i)=>!i||choices[i].some(r=>Number(r.id)===room)))
 const change=(i,patch)=>{setError("");setRows(prev=>prev.map((row,j)=>i===j?{...row,...patch}:row))}
 async function save(e){
  e.preventDefault()
  if(!valid||lock.current)return
  lock.current=true;setSaving(true);setError("")
  try{
   await changePlanningRoom(propertyId,item,action,source,parts,null,reason)
   window.dispatchEvent(new CustomEvent("hl:pms-reservation-updated",{detail:{reservationId:item.id,propertyId}}))
   window.dispatchEvent(new CustomEvent("hl:pms-toast",{detail:{tone:"success",title:transfer?"Traslado confirmado":split?"Estadía dividida":"Habitación desasignada",message:transfer?"Se registró el ingreso al tramo programado.":split?parts.length+" tramos · Se conserva el total pactado.":"La unidad quedó en Sin asignar. Se conserva el cupo de la categoría."}}))
   onDone()
  }catch(e){setError(e.message||"Actualizá el Planning y revisá la reserva.");lock.current=false;setSaving(false)}
 }
 return <PmsViewportDialog width={split?690:450} label={title} busy={saving} onClose={onClose}>
  <form className={s.editor} onSubmit={save}>
   <header><div><h2>{title}</h2><small>{item.nombre_huesped} · {item.numero_reserva||item.id}</small></div><button type="button" disabled={saving} onClick={onClose} aria-label="Cerrar">×</button></header>
   <div className={s.body}>
    <b>{label(start)} → {label(end)} · Hab. {origin?.nombre} · {origin?.tipo}</b>
    {transfer?<p>Se registrará el ingreso a la habitación {origin?.nombre}. La anterior quedará pendiente de limpieza. Confirmá cuando se realice el traslado.</p>:split?<><p>Elegí la primera noche de cada cambio. La habitación inicial se mantiene hasta el primer traslado.</p>
    {!stock&&!error?<p role="status">Consultando habitaciones…</p>:null}
    {rows.map(({room,start:a},i)=>{
     const b=rows[i+1]?.start??end,count=nights(a,b),current=inventory.find(r=>String(r.id)===String(room)),available=choices[i].some(r=>String(r.id)===String(room))
     const limit=rows[i+1]?.start||end
     return <fieldset key={i} disabled={saving} className={s.part}>
      <legend>Tramo {i+1} · {count>0?count+(count===1?" noche":" noches"):"Revisá la fecha"}</legend>
      <label>Desde<input type="date" required value={a} disabled={!i} min={i&&rows[i-1].start?firstCut(rows[i-1].start):start} max={lastNight(limit)} onChange={e=>change(i,{start:e.target.value})}/></label>
      <label>Salida<output>{label(b)}</output></label>
      <label>Habitación{i?<select value={available?room:""} required onChange={e=>change(i,{room:e.target.value})}><option value="">{choices[i].length?"Elegir habitación":"Sin opciones libres"}</option>{choices[i].map(r=><option key={r.id} value={r.id}>{r.nombre} · {r.tipo}</option>)}</select>:<output>{origin?.nombre} · {origin?.tipo}</output>}</label>
      {i&&rows.length>2?<button type="button" aria-label={"Quitar tramo "+(i+1)} onClick={()=>setRows(rows.filter((_,j)=>i!==j))}>Quitar</button>:null}
      {i&&current&&available&&current.tipo!==origin?.tipo?<small>El cambio a {current.tipo} conserva la tarifa pactada.</small>:null}
     </fieldset>
    })}
    <div className={s.actions}><button type="button" disabled={saving||!rows.at(-1).start||rows.at(-1).start>=lastNight(end)} onClick={()=>setRows([...rows,{room:"",start:firstCut(rows.at(-1).start)}])}>+ Agregar tramo</button><button type="button" disabled={saving} onClick={()=>setRefresh(n=>n+1)}>Actualizar disponibilidad</button></div></>:<p>La habitación queda libre y la reserva pasa a <b>Sin asignar</b>. Se mantiene el cupo de {origin?.tipo} hasta que elijas otra habitación. Asignala antes del ingreso.</p>}
    <div className={s.amount}><span>Total de reserva sin cambios</span><strong>{price(item.precio_total,item.moneda)}</strong></div>
    {!transfer?<label>Motivo<input required minLength={3} maxLength={240} placeholder="Escribí el motivo para el historial" disabled={saving} value={reason} onChange={e=>setReason(e.target.value)}/></label>:null}
    {stale||error?<p role="alert">{stale?"La reserva cambió. Cerrá este panel y volvé a abrirla.":error}</p>:null}
   </div>
   <footer><button type="button" disabled={saving} onClick={onClose}>Cancelar</button><button disabled={!valid||saving} type="submit">{saving?"Guardando…":transfer?"Registrar traslado":split?"Guardar tramos":"Confirmar desasignación"}</button></footer>
  </form>
 </PmsViewportDialog>
}
