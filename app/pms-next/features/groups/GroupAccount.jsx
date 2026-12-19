"use client"
import {useEffect,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import {date,money,totals,routeTargets} from "./groupDesk.mjs"
import s from "./groups.module.css"

export default function GroupAccount({pid,group,onOpen}){
 const [rows,set]=useState(null),[error,fail]=useState(""),[note,status]=useState("")
 const [selected,pick]=useState(new Set()),[confirm,review]=useState(false),[saving,lock]=useState(false),[version,reload]=useState(0)
 const gid=group.id
 useEffect(()=>{
  let live=true
  set(null);fail("");pick(new Set());review(false)
  async function read(){
   const {data,error}=await supabase.rpc("hl_group_statement",{pid,gid})
   if(error||!Array.isArray(data))throw Error()
   if(live)set(data)
  }
  read().catch(()=>{if(live)fail("No pudimos consultar los folios de este grupo. Revisá tus permisos y volvé a intentar.")})
  return()=>{live=false}
 },[pid,gid,version])
 const filtered=rows?.filter(r=>selected.has(r.id))||[]
 function toggle(id){
  const next=new Set(selected)
  if(next.has(id))next.delete(id)
  else next.add(id)
  pick(next);review(false);status("")
 }
 async function apply(){
  if(!confirm||saving)return
  lock(true);fail("");status("")
  try{
   const targets=routeTargets(rows,selected)
   const {data,error}=await supabase.rpc("hl_group_route_lodging",{pid,gid,payer:group.name,targets})
   if(error||data!==targets.length)throw Error(error?.message||"Actualizá para comprobar los folios.")
   status("Alojamiento separado en "+data+(data===1?" reserva.":" reservas.")+" Los extras siguen en sus cuentas de origen.")
   reload(v=>v+1)
   window.dispatchEvent(new CustomEvent("hl:pms-data-updated",{detail:{propertyId:pid,tables:["hotel_folios","hotel_folio_items"]}}))
  }catch(e){fail(e.message||"No se pudo guardar. Actualizá los folios.");review(false)}
  finally{lock(false)}
 }
 return <section className={s.card}>
  <header className={s.heading}><h3>Cuenta grupal</h3><button disabled={saving} type="button" onClick={()=>reload(v=>v+1)}>Actualizar</button></header>
  <p>El grupo paga el alojamiento seleccionado. Los extras quedan con cada huésped. Para registrar un pago, abrí el folio de la reserva.</p>
  {error&&<p role="alert">{error}</p>}{note&&<p role="status">{note}</p>}
  {!rows&&!error?<p>Cargando folios…</p>:rows?.length===0?<p>Vinculá una reserva para ver sus cargos.</p>:rows&&<>
   {totals(rows).map(c=><div key={c.currency} className={s.figures}>
    <div>A cargo del grupo<b>{money(c.company,c.currency)}</b></div>
    <div>Pagos aplicados<b>{money(c.applied,c.currency)}</b></div>
    <div>Saldo del grupo<b>{money(c.balance,c.currency)}</b></div>
   </div>)}
   {rows.map(row=><div key={row.id} className={s.accountLine}>
    <label className={s.guest}>
     <input type="checkbox" disabled={saving||confirm||!row.match?.length||selected.size>=100&&!selected.has(row.id)} checked={selected.has(row.id)} onChange={()=>toggle(row.id)}/>
     <span><b>{row.guest} · #{row.number||row.id}</b><small>{date(row.arrive)} al {date(row.leave)}</small></span>
    </label>
    <div><small>Alojamiento</small><b>{money(row.lodging,row.currency)}</b></div>
    <div><small>Otros cargos</small><b>{row.total==null?"—":money(row.total-row.lodging,row.currency)}</b></div>
    <div><small>{row.company>0?"A cargo del grupo":row.match?.length?"A cargo del huésped":row.mixed?"Revisar monedas":row.total==null?"Sin folio activo":"Revisar folio"}</small>{row.company>0&&<b>{money(row.company,row.currency)}</b>}</div>
    {onOpen&&<button type="button" disabled={saving} onClick={()=>onOpen(row.id)}>Ver reserva</button>}
   </div>)}
   <p>Las reservas con pagos, descuentos, documentos o cuentas protegidas requieren revisión individual.</p>
   {selected.size>0&&<div className={s.review}>
    <strong>{confirm?"Confirmar traslado a "+group.name:"Alojamiento seleccionado"} · {selected.size} {selected.size===1?"reserva":"reservas"}</strong>
    {totals(filtered).map(c=><b key={c.currency}>{money(c.move,c.currency)}</b>)}
    {confirm&&<p>Se creará un folio de empresa en cada reserva seleccionada y se moverán solo sus cargos de alojamiento. No se registra un cobro.</p>}
    <div className={s.actions}>{confirm&&<button type="button" disabled={saving} onClick={()=>review(false)}>Volver</button>}
     <button type="button" className={s.primary} disabled={saving} onClick={()=>confirm?apply():review(true)}>{saving?"Guardando…":confirm?"Confirmar traslado":"Revisar traslado"}</button></div>
   </div>}
  </>}
 </section>
}
