"use client"
import{useEffect,useMemo,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{notifyPms}from"../../core/pmsFeedback.mjs"
import{catalogAmounts}from"../planning/reservationExtrasModel.mjs"
import{money,typeLabels}from"./folioDisplayUtils.mjs"
import s from"./folioLedger.module.css"
const modes={per_unit:"Por unidad",per_stay:"Por estadía",per_night:"Por noche",per_person:"Por persona",per_person_night:"Por persona/noche"}
const round=n=>Math.round((Number(n)+Number.EPSILON)*100)/100
const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()
export default function FolioProducts({selected,folios,reservation,operationalDate,onClose,onSaved}){
 const[items,setItems]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[saving,setSaving]=useState(false),[query,setQuery]=useState(""),[category,setCategory]=useState("all"),[cart,setCart]=useState({}),[folioId,setFolioId]=useState(selected.id),[note,setNote]=useState(""),[serviceDate,setServiceDate]=useState("")
 const request=useRef(null),lock=useRef(false),[retry,setRetry]=useState(false)
 const currency=selected.currency,propertyId=reservation.property_id,vat=reservation.impuestos_desglosados?Number(reservation.iva_porcentaje||0):0
 const nights=Math.max(1,Math.round((new Date(reservation.fecha_salida+"T12:00:00")-new Date(reservation.fecha_entrada+"T12:00:00"))/86400000)||1)
 const amounts=(item,qty)=>catalogAmounts(item.amount,qty,item.charge_mode.includes("night")?nights:1,vat)
 useEffect(()=>{let active=true;(async()=>{try{const{data,error}=await supabase.from("hotel_charge_catalog").select("id,name,category,amount,charge_mode").eq("property_id",propertyId).eq("active",true).order("sort_order").order("name");if(error)throw error;if(active)setItems((data||[]).filter(i=>Number(i.amount)>0&&modes[i.charge_mode]&&["parking","pet","service","extra","fee"].includes(i.category)))}catch(e){if(active)setError(e.message||"No se pudo consultar el catálogo.")}finally{if(active)setLoading(false)}})();return()=>{active=false}},[propertyId])
 const categories=[...new Set(items.map(i=>i.category))],shown=items.filter(i=>(category==="all"||i.category===category)&&norm(i.name).includes(norm(query)))
 const chosen=items.filter(i=>cart[i.id]>0).map(i=>({...i,qty:cart[i.id],...amounts(i,cart[i.id])})),total=round(chosen.reduce((n,i)=>n+i.total,0))
 const scheduleAllowed=!!operationalDate&&chosen.length>0&&chosen.every(i=>["per_unit","per_stay","per_person"].includes(i.charge_mode))
 const validDate=!serviceDate||(scheduleAllowed&&serviceDate>operationalDate&&serviceDate>=reservation.fecha_entrada&&serviceDate<=reservation.fecha_salida)
 function setQty(id,qty){if(saving||retry)return;setCart(old=>({...old,[id]:Math.max(0,Math.min(999,Math.floor(Number(qty)||0)))}))}
 async function save(){
 if(lock.current||(!retry&&(!chosen.length||chosen.length>30||total<=0||!folioId||!validDate)))return
 lock.current=true;setSaving(true);setError("")
 try{
 if(!request.current)request.current={p_folio_id:folioId,p_batch_id:crypto.randomUUID(),p_lines:chosen.map(i=>({catalog_id:i.id,quantity:i.qty})),p_expected_total:total,p_note:note.trim(),...(serviceDate?{p_service_date:serviceDate}:{})}
 const{error}=await supabase.rpc(request.current.p_service_date?"hl_schedule_folio_products_v2":"hl_add_folio_products_v2",request.current);if(error)throw error
 notifyPms("Productos registrados en el folio.");window.dispatchEvent(new CustomEvent("hl:pms-reservation-updated",{detail:{reservationId:Number(reservation.id)}}));window.dispatchEvent(new CustomEvent("hl:pms-data-updated",{detail:{propertyId,tables:["reservas","hotel_folio_items"]}}));await onSaved?.();onClose()
 }catch(e){setError(e?.message||"No se pudo verificar la operación.");setRetry(true)}finally{lock.current=false;setSaving(false)}
 }
 const disabled=saving||retry
 return <div className={s.filterOverlay}><section className={s.productsShell} role="dialog" aria-modal="true" aria-label="Añadir varios productos"><header><h3>Añadir varios productos</h3><button type="button" disabled={saving} onClick={onClose} aria-label="Cerrar">×</button></header><div className={s.productsGrid}>
 <aside className={s.productNav}><input type="search" aria-label="Buscar producto" placeholder="Buscar producto" value={query} onChange={e=>setQuery(e.target.value)}/><button type="button" aria-pressed={category==="all"} onClick={()=>setCategory("all")}>Todas las categorías</button>{categories.map(c=><button type="button" key={c} aria-pressed={category===c} onClick={()=>setCategory(c)}>{typeLabels[c]||c}</button>)}</aside>
 <main className={s.productList}>{loading?<p>Consultando catálogo…</p>:shown.length?shown.map(i=><div key={i.id} className={s.productRow}><div><b>{i.name}</b><small>{modes[i.charge_mode]}{i.charge_mode.includes("night")?" · "+nights+" noches":""}</small><small>{money(amounts(i,1).unit,currency)} por unidad</small></div><button type="button" disabled={disabled||cart[i.id]>=999} aria-label={"Añadir "+i.name} onClick={()=>setQty(i.id,(cart[i.id]||0)+1)}>＋</button></div>):<p>No hay productos disponibles.</p>}</main>
 <aside className={s.productSummary}><h3>{reservation.nombre_huesped}</h3><label>Folio<select disabled={disabled} value={folioId} onChange={e=>setFolioId(e.target.value)}>{folios.filter(f=>f.status==="open"&&f.currency===currency).map(f=><option key={f.id} value={f.id}>{f.label}</option>)}</select></label><p className={s.caption}>Registrar cargos sin cobrar. Los servicios por noche abarcan toda la estadía.</p><h4>Resumen</h4>{chosen.map(i=><div key={i.id} className={s.cartRow}><div><b>{i.name}</b><small>{money(i.total,currency)} final</small></div><input type="number" aria-label={"Cantidad de "+i.name} min="1" max="999" value={i.qty} disabled={disabled} onChange={e=>setQty(i.id,e.target.value)}/><button type="button" aria-label={"Quitar "+i.name} disabled={disabled} onClick={()=>setQty(i.id,0)}>×</button></div>)}<div className={s.totalRow}><span>Total</span><b>{money(total,currency)}</b></div><label>Fecha de consumo (opcional)<input type="date" value={serviceDate} min={reservation.fecha_entrada} max={reservation.fecha_salida} disabled={disabled||!scheduleAllowed} onChange={e=>setServiceDate(e.target.value)}/></label>{serviceDate&&<button type="button" disabled={disabled} onClick={()=>setServiceDate("")}>Quitar programación</button>}<p className={s.caption}>{serviceDate?"Se incluye en el saldo ahora y se devenga en la fecha de servicio.":scheduleAllowed?"Sin fecha: cargo inmediato. Elegí una fecha operativa futura para programarlo.":"La programación admite productos de consumo único, no cargos por noche."}</p>{!validDate&&<p role="status" className={s.error}>Revisá la fecha futura y los tipos de productos seleccionados.</p>}<label>Notas<textarea value={note} maxLength={500} disabled={disabled} onChange={e=>setNote(e.target.value)} rows={3}/></label>{error&&<p role="alert" className={s.error}>{error}{retry?" Podés reintentar exactamente el mismo lote sin duplicarlo. Si cambió el precio, cerrá y revisá el folio antes de abrir otro lote.":""}</p>}</aside>
 </div><footer><small>{chosen.length} conceptos · {money(total,currency)}</small><button type="button" disabled={saving} onClick={onClose}>Cancelar</button><button type="button" disabled={saving||(!retry&&(!chosen.length||chosen.length>30||total<=0||!validDate))} className={s.primary} onClick={save}>{saving?"Guardando…":retry?"Reintentar":serviceDate?"Programar productos":"Guardar productos"}</button></footer></section></div>
}
