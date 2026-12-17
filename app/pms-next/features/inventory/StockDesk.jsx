"use client"
import {useState,useEffect} from "react"
import {supabase} from "../../../../lib/supabase"
import InventoryWorkspace from "./InventoryWorkspace"
import s from "./desk.module.css"

const labels={purchase:"Compra",in:"Ingreso",out:"Consumo"}
export default function StockDesk(props){return <Stock key={props.propertyId} {...props}/>}
function Stock({propertyId}){
 const [desk,setDesk]=useState({}),[busy,setBusy]=useState(true),[note,setNote]=useState(""),[kind,setKind]=useState("purchase"),[controls,setControls]=useState(false)
 const items=desk.items||[]
 useEffect(()=>{let live=true
  supabase.rpc("hl_stock_desk",{pid:propertyId,op:"list",payload:{}}).then(({data,error})=>{if(live){setBusy(false);if(error)setNote(error.message);else setDesk(data)}})
  return()=>{live=false}
 },[propertyId])
 async function submit(event,op){
  event.preventDefault()
  const form=event.currentTarget,payload=Object.fromEntries(new FormData(form))
  payload.request=form.dataset.request||crypto.randomUUID()
  form.dataset.request=payload.request
  setBusy(true);setNote("")
  try{
   const {data,error}=await supabase.rpc("hl_stock_desk",{pid:propertyId,op,payload})
   if(error)throw error
   setDesk(data);form.reset();delete form.dataset.request;setNote("Registro guardado.")
  }catch(e){setNote(e.message)}finally{setBusy(false)}
 }
 return <div className={s.desk}>
  <div className={s.row}><button aria-pressed={!controls} onClick={()=>setControls(false)}>Stock y compras</button><button aria-pressed={controls} onClick={()=>setControls(true)}>Controles de habitaciones</button></div>
  {controls?<InventoryWorkspace propertyId={propertyId}/>:<>
   <div role="status">{busy?"Actualizando…":note}</div>
   <section><h3>Existencias</h3>
   {items.map(i=><div className={s.line} key={i.id}><b>{i.name}</b><span>{i.qty} {i.unit}</span><span>Mínimo {i.minimum}</span>{i.qty<=i.minimum&&<strong>Reponer</strong>}</div>)}
   {!busy&&!items.length&&<p>Creá el primer artículo y registrá el stock inicial como ingreso.</p>}
   <form onSubmit={e=>submit(e,"create")} onChange={e=>delete e.currentTarget.dataset.request}>
   <label>Artículo<input name="name" required maxLength={120}/></label><label>Unidad<input name="unit" required placeholder="Ej. litros" maxLength={20}/></label><label>Mínimo<input type="number" min="0" step="0.001" required defaultValue="0" name="minimum"/></label><button disabled={busy}>Crear artículo</button></form></section>
   {items.length>0&&<section><h3>Nuevo movimiento</h3><p>La compra suma stock. El gasto se registra por separado en Finanzas.</p>
   <form onSubmit={e=>submit(e,kind)} onChange={e=>delete e.currentTarget.dataset.request}>
   <label>Artículo<select name="item">{items.map(i=><option key={i.id} value={i.id}>{i.name} · {i.unit}</option>)}</select></label>
   <label>Movimiento<select value={kind} onChange={e=>setKind(e.target.value)}>{Object.entries(labels).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
   <label>Cantidad<input type="number" name="qty" step="0.001" min="0.001" required/></label>
   {kind==="purchase"&&<><label>Proveedor<input name="vendor" required maxLength={160}/></label><label>Total en ARS<input type="number" required name="cost" step="0.01" min="0"/></label></>}
   <button disabled={busy}>Registrar</button></form></section>}
   {!!desk.moves?.length&&<section><h3>Últimos movimientos</h3>{desk.moves.map((m,i)=><div key={i} className={s.line}><span>{new Date(m.created_at).toLocaleString("es-AR")}</span><b>{items.find(x=>x.id===m.item_id)?.name}</b><span>{labels[m.kind]} · {m.qty}</span>{m.vendor&&<span>{m.vendor} · ARS {m.cost}</span>}</div>)}</section>}
  </>}
 </div>
}
