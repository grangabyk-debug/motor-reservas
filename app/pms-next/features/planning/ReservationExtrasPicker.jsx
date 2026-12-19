"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{EXTRA_MODES,EXTRA_CATEGORIES,eligibleExtra,extraMatches,extrasAllowed,extraQuote,catalogAmounts}from"./reservationExtrasModel.mjs"
import s from"./reservationCategory.module.css"
export default function ReservationExtrasPicker({propertyId,draft,setDraft,roomCount,nights,vatRate,saving,onValidity}){
 const[catalog,setCatalog]=useState([]),[status,setStatus]=useState("loading"),[retry,setRetry]=useState(0),[selected,setSelected]=useState("")
 const lines=draft.extraLines||[],allowed=extrasAllowed(draft,roomCount)
 const money=n=>new Intl.NumberFormat("es-AR",{style:"currency",currency:draft.currency||"ARS",minimumFractionDigits:2}).format(n)
 useEffect(()=>{let live=true;setStatus("loading");setCatalog([]);if(!propertyId){setStatus("error");return}
 ;(async()=>{try{const{data,error}=await supabase.from("hotel_charge_catalog").select("id,name,category,amount,charge_mode,active").eq("property_id",propertyId).eq("active",true).order("sort_order").order("name");if(error)throw error;if(live){setCatalog((data||[]).filter(eligibleExtra));setStatus("ready")}}catch{if(live)setStatus("error")}})();return()=>{live=false}},[propertyId,retry])
 let quote=null;try{quote=extraQuote(lines,nights,vatRate)}catch{}
 const stale=lines.some(line=>!extraMatches(line,catalog.find(row=>String(row.id)===String(line.id))))
 const included=Object.values(draft.roomPlans||{}).flatMap(p=>p?.snapshot?.package_items||[]),duplicate=lines.some(x=>included.some(y=>y.id===x.id))
 const valid=!lines.length||(!duplicate&&allowed&&status==="ready"&&!stale&&!!quote)
 useEffect(()=>{onValidity(valid);},[valid,onValidity])
 const change=(id,quantity)=>setDraft(d=>({...d,extraLines:(d.extraLines||[]).map(l=>l.id===id?{...l,quantity}:l)}))
 const remove=id=>setDraft(d=>({...d,extraLines:(d.extraLines||[]).filter(l=>l.id!==id)}))
 function add(){const item=catalog.find(l=>String(l.id)===selected);if(!item||!allowed||lines.length>=30||lines.some(l=>l.id===item.id))return
 const quantity=item.charge_mode.includes("person")?Math.max(1,Math.min(999,Number(draft.guests)||1)):1
 setDraft(d=>({...d,extraLines:[...(d.extraLines||[]),{...item,quantity}]}));setSelected("")}
 if(!allowed&&!lines.length)return <section className={s.extraSection}><b>Servicios adicionales</b><small>En reservas tentativas o provenientes de presupuestos, agregalos desde el folio después de crear la reserva.</small></section>
 return <section className={s.extraSection} aria-label="Servicios adicionales">{!!included.length&&<p>Incluido en el paquete · {[...new Set(included.map(x=>x.name))].join(", ")}</p>}{duplicate&&<p role="alert">Quitá los servicios que ya incluye el plan antes de confirmar.</p>}<div className={s.dailyToolbar}><b>Servicios adicionales (opcional)</b><strong>{quote?money(quote.total):"—"}</strong></div><small>Cargos para toda la estadía, en el folio de la primera habitación. No se realiza ningún cobro.</small>
 {status==="loading"&&<small role="status">Consultando catálogo…</small>}{status==="error"&&<div role="alert">No se pudo consultar el catálogo. <button type="button" onClick={()=>setRetry(x=>x+1)}>Reintentar</button></div>}
 {status==="ready"&&allowed&&<div className={s.extraSelect}><select aria-label="Producto o servicio" value={selected} onChange={e=>setSelected(e.target.value)} disabled={saving}><option value="">Elegí un producto o servicio</option>{catalog.filter(row=>!included.some(x=>x.id===row.id)&&!lines.some(l=>l.id===row.id)).map(row=><option key={row.id} value={row.id}>{row.name} · {EXTRA_MODES[row.charge_mode]} · {money(catalogAmounts(row.amount,1,1,vatRate).unit)}</option>)}</select><button type="button" className={s.addPrimary} disabled={!selected||saving||lines.length>=30} onClick={add}>Agregar</button></div>}
 {status==="ready"&&!catalog.length&&<small>No hay servicios activos con precio positivo.</small>}
 {lines.map(line=>{const calculated=quote?.rows.find(l=>l.id===line.id),changed=status==="ready"&&!extraMatches(line,catalog.find(row=>row.id===line.id));return <div key={line.id} className={s.extraRow}><div><b>{line.name}</b><small>{EXTRA_CATEGORIES[line.category]} · {EXTRA_MODES[line.charge_mode]}{calculated&&calculated.factor>1?" · "+calculated.factor+" noches":""}</small>{changed&&<small role="alert">Cambió el producto. Quitalo y volvé a agregarlo.</small>}</div><label>Cantidad<input aria-label={"Cantidad de "+line.name} type="number" min={1} max={999} value={line.quantity} disabled={saving} onChange={e=>change(line.id,e.target.value)}/></label><strong>{calculated?money(calculated.total):"—"}</strong><button type="button" aria-label={"Quitar "+line.name} disabled={saving} onClick={()=>remove(line.id)}>×</button></div>})}
 {!valid&&<small role="alert">Revisá o quitá los extras antes de confirmar. {allowed?"":"Esta modalidad no admite extras iniciales."}</small>}
 </section>
}
