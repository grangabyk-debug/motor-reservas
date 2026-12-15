"use client"
import{notifyPms}from"../../core/pmsFeedback.mjs"

import{useEffect,useMemo,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{commercialPriceFromNet,finalPriceFromNet,normalizeTaxSettings}from"../../core/priceTax"
import s from"./reservationChargePanel.module.css"

const MODE_LABEL={per_stay:"Por estadía",per_night:"Por noche",per_unit:"Por unidad",per_person:"Por persona",per_person_night:"Por persona/noche"}
const CATEGORY_LABEL={parking:"Cochera",pet:"Mascotas",extra:"Extra",service:"Servicio",fee:"Cargo"}
const money=(value,currency="ARS")=>new Intl.NumberFormat("es-AR",{style:"currency",currency:currency||"ARS",maximumFractionDigits:2}).format(Number(value)||0)
const dateKey=value=>String(value||"").slice(0,10)
const diffDays=(from,to)=>Math.max(1,Math.round((new Date(`${to}T12:00:00`)-new Date(`${from}T12:00:00`))/86400000)||1)
const roundMoney=value=>Math.round((Number(value)||0)*100)/100

export default function ReservationChargePanel({reservation,propertyId,initialFolioId=null,onClose,onSaved,onOpenCatalog}){
  const[catalog,setCatalog]=useState([]),[folios,setFolios]=useState([]),[settings,setSettings]=useState({}),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState("")
  const[selectedId,setSelectedId]=useState(""),[folioId,setFolioId]=useState(""),[quantity,setQuantity]=useState(1),[from,setFrom]=useState(dateKey(reservation.fecha_entrada)),[to,setTo]=useState(dateKey(reservation.fecha_salida)),[wholeStay,setWholeStay]=useState(true),[note,setNote]=useState("")
  const[search,setSearch]=useState(""),[category,setCategory]=useState("all"),[rules,setRules]=useState({}),[useRule,setUseRule]=useState(!initialFolioId)
  const currency=reservation.moneda||settings.preferences?.currency||"ARS",stayStart=dateKey(reservation.fecha_entrada),stayEnd=dateKey(reservation.fecha_salida),stayNights=Math.max(1,Number(reservation.noches)||diffDays(stayStart,stayEnd))
  const taxes=normalizeTaxSettings({...settings.taxes,enabled:typeof reservation.impuestos_desglosados==="boolean"?reservation.impuestos_desglosados:settings.taxes?.enabled,vat_rate:reservation.impuestos_desglosados?Number(reservation.iva_porcentaje??settings.taxes?.vat_rate??21):settings.taxes?.vat_rate})

  useEffect(()=>{let cancelled=false;(async()=>{setLoading(true);setError("");try{
    const ensured=await supabase.rpc("hl_ensure_reservation_folios",{p_reservation_id:Number(reservation.id)});if(ensured.error)throw ensured.error
    const[catalogRes,folioRes,settingsRes,ruleRes]=await Promise.all([
      supabase.from("hotel_charge_catalog").select("id,name,category,amount,charge_mode,active,sort_order").eq("property_id",propertyId).eq("active",true).order("sort_order").order("name"),
      supabase.from("hotel_folios").select("id,room_id,folio_type,label,payer_type,status,sort_order").eq("property_id",propertyId).eq("reservation_id",Number(reservation.id)).eq("status","open").order("sort_order").order("created_at"),
      supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle(),
      supabase.rpc("hl_folio_rules_v2",{p_reservation_id:Number(reservation.id),p_rules:null}),
    ]);if(catalogRes.error)throw catalogRes.error;if(folioRes.error)throw folioRes.error;if(settingsRes.error)throw settingsRes.error;if(cancelled)return
    const rows=catalogRes.data||[],folioRows=folioRes.data||[];setCatalog(rows);setFolios(folioRows);setSettings(settingsRes.data?.settings||{});setRules(ruleRes.error?{}:ruleRes.data?.rules||{});if(rows.length)setSelectedId(rows[0].id);const preferred=initialFolioId?folioRows.find(row=>row.id===initialFolioId):folioRows.find(row=>row.folio_type==="room")||folioRows.find(row=>row.folio_type==="master")||folioRows[0];setFolioId(preferred?.id||"");if(initialFolioId&&!preferred){setError("El folio seleccionado ya no está abierto. Cerrá y actualizá la reserva.")}
  }catch(err){if(!cancelled)setError(err?.message||"No se pudieron cargar los cargos del hotel.")}finally{if(!cancelled)setLoading(false)}})();return()=>{cancelled=true}},[propertyId,reservation.id,initialFolioId])

  const normalize=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase()
  const categories=[...new Set(catalog.map(row=>row.category).filter(Boolean))]
  const matchingCatalog=catalog.filter(row=>(category==="all"||row.category===category)&&normalize(row.name+" "+(CATEGORY_LABEL[row.category]||row.category||"")).includes(normalize(search)))
  const selected=matchingCatalog.find(row=>String(row.id)===String(selectedId))||null
  const selectedFolio=useMemo(()=>folios.find(row=>row.id===folioId)||null,[folios,folioId])
  const ruleFolio=selected?folios.find(f=>f.id===rules[selected.category]):null
  useEffect(()=>{if(!useRule)return;const preferred=ruleFolio||folios.find(f=>f.id===initialFolioId)||folios.find(f=>f.folio_type==="room")||folios[0];if(preferred)setFolioId(preferred.id)},[useRule,ruleFolio?.id,selected?.category,folios,initialFolioId])
  const timed=selected?.charge_mode==="per_night"||selected?.charge_mode==="per_person_night"
  const units=Math.max(1,Number(quantity)||1)
  const chargedNights=timed?diffDays(from,to):1
  const unitPrice=Number(selected?.amount)||0
  const total=selected?unitPrice*units*(timed?chargedNights:1):0
  const shownUnitPrice=finalPriceFromNet(unitPrice,taxes),finalTotal=finalPriceFromNet(total,taxes)
  const unitLabel=selected?.category==="parking"?"Vehículos":selected?.charge_mode?.includes("person")?"Personas":"Cantidad"

  useEffect(()=>{if(!selected)return;const defaultQty=selected.charge_mode==="per_person"||selected.charge_mode==="per_person_night"?Math.max(1,Number(reservation.cantidad_huespedes)||1):1;setQuantity(defaultQty);setWholeStay(true);setFrom(stayStart);setTo(stayEnd);setNote("")},[selectedId])
  function toggleWholeStay(checked){setWholeStay(checked);if(checked){setFrom(stayStart);setTo(stayEnd)}}
  function changeFrom(value){const next=value<stayStart?stayStart:value>=stayEnd?stayStart:value;setFrom(next);if(to<=next)setTo(nextDayWithin(next,stayEnd));setWholeStay(next===stayStart&&to===stayEnd)}
  function changeTo(value){const next=value>stayEnd?stayEnd:value<=from?nextDayWithin(from,stayEnd):value;setTo(next);setWholeStay(from===stayStart&&next===stayEnd)}

  async function addCharge(){
    if(!selected||saving)return
    if(timed&&(!from||!to||from<stayStart||to>stayEnd||to<=from)){setError("Elegí un período válido dentro de la estadía.");return}
    if(!selectedFolio){setError("Elegí el folio donde querés cargar el consumo.");return}
    setSaving(true);setError("")
    try{
      const{data:current,error:readError}=await supabase.from("reservas").select("id,property_id,servicios,precio_total,subtotal,precio_sin_impuestos_nacionales,impuestos_desglosados,iva_porcentaje,iva_importe,moneda").eq("id",reservation.id).eq("property_id",propertyId).single();if(readError)throw readError
      const detailParts=[]
      if(selected.category==="parking")detailParts.push(`${units} vehículo${units===1?"":"s"}`);else if(units>1||selected.charge_mode?.includes("person"))detailParts.push(`${units} ${selected.charge_mode?.includes("person")?"persona":"unidad"}${units===1?"":"s"}`)
      if(timed)detailParts.push(`${chargedNights} noche${chargedNights===1?"":"s"} · ${from} → ${to}`)
      if(selectedFolio)detailParts.push(selectedFolio.label)
      if(note.trim())detailParts.push(note.trim())
      const charge={id:`charge-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,catalog_id:selected.id,nombre:selected.name,categoria:selected.category,modo_cobro:selected.charge_mode,precio:unitPrice,precio_comercial:commercialPriceFromNet(unitPrice,taxes),cantidad:units,noches:timed?chargedNights:null,desde:timed?from:null,hasta:timed?to:null,toda_estadia:timed?wholeStay:null,folio_id:selectedFolio?.id||null,habitacion_id:selectedFolio?.room_id||null,detalle:detailParts.join(" · "),total,total_final:finalTotal,price_tax_mode:taxes.price_tax_mode,created_at:new Date().toISOString()}
      const nextServices=[...(Array.isArray(current.servicios)?current.servicios:[]),charge]
      const taxEnabled=Boolean(current.impuestos_desglosados),vatRate=taxEnabled?Math.max(0,Number(current.iva_porcentaje)||0):0
      const currentNet=Math.max(0,Number(current.precio_sin_impuestos_nacionales??(Number(current.precio_total||0)-Number(current.iva_importe||0)))||0),nextNet=roundMoney(currentNet+total)
      const oldVat=Math.max(0,Number(current.iva_importe)||0),nextVat=taxEnabled?roundMoney(oldVat+roundMoney(total*vatRate/100)):oldVat
      const nextTotal=roundMoney((Number(current.precio_total)||0)+(taxEnabled?nextNet-currentNet+nextVat-oldVat:total))
      const patch=taxEnabled?{servicios:nextServices,subtotal:nextNet,precio_sin_impuestos_nacionales:nextNet,iva_importe:nextVat,precio_total:nextTotal}:{servicios:nextServices,precio_total:nextTotal}
      const{data:updated,error:updateError}=await supabase.from("reservas").update(patch).eq("id",reservation.id).eq("property_id",propertyId).select("id,servicios,precio_total,subtotal,precio_sin_impuestos_nacionales,impuestos_desglosados,iva_porcentaje,iva_importe,moneda").single();if(updateError)throw updateError
      const{data:event}=await supabase.from("hotel_reservation_events").insert({property_id:propertyId,reservation_id:reservation.id,event_type:"charge",title:`Cargo agregado · ${selected.name}`,detail:`${detailParts.length?`${detailParts.join(" · ")} · `:""}${money(taxEnabled?finalPriceFromNet(total,{enabled:true,vat_rate:vatRate,price_tax_mode:taxes.price_tax_mode}):total,currency)}`,payload:{catalog_id:selected.id,name:selected.name,category:selected.category,charge_mode:selected.charge_mode,unit_price:unitPrice,quantity:units,nights:timed?chargedNights:null,from:timed?from:null,to:timed?to:null,folio_id:selectedFolio?.id||null,room_id:selectedFolio?.room_id||null,total,currency}}).select("id,event_type,title,detail,payload,actor_name,created_at").maybeSingle()
      Object.assign(reservation,updated)
      if(typeof window!=="undefined"){window.dispatchEvent(new CustomEvent("hl:pms-reservation-updated",{detail:{reservationId:Number(reservation.id)}}));window.dispatchEvent(new CustomEvent("hl:pms-data-updated",{detail:{propertyId,tables:["reservas","hotel_folio_items"]}}))}
      notifyPms("Cargo registrado en la reserva.");onSaved?.({reservation:updated,event:event||null,charge})
      onClose?.()
    }catch(err){notifyPms(err?.message||"No se pudo agregar el cargo a la reserva.",{tone:"error"});setError(err?.message||"No se pudo agregar el cargo a la reserva.")}
    finally{setSaving(false)}
  }

  return <div className={s.backdrop} onMouseDown={event=>!saving&&event.target===event.currentTarget&&onClose?.()}><section className={s.modal} role="dialog" aria-modal="true" aria-label="Agregar cargo a la reserva">
    <button type="button" className={s.close} onClick={onClose} disabled={saving} aria-label="Cerrar cargo">×</button><small className={s.eyebrow}>CARGOS · NUEVO CARGO</small><h2>Agregar cargo a {reservation.nombre_huesped}</h2><p className={s.intro}>Elegí el cargo y el folio donde debe quedar registrado. En grupos podés separar consumos por habitación, empresa o pasajero.</p>
    {error?<div className={s.error}>{error}</div>:null}
    {loading?<div className={s.empty}>Cargando cargos disponibles…</div>:!catalog.length?<div className={s.empty}>No hay servicios o extras activos. {onOpenCatalog?<button type="button" onClick={onOpenCatalog}>Ir a Servicios y extras</button>:<>Pedile a un responsable que configure el catálogo.</>}</div>:<>
      <div style={{margin:"0 0 10px",padding:"8px 10px",border:"1px solid var(--line)",borderRadius:10,fontSize:10,color:"var(--muted)"}}><b style={{color:"var(--text)"}}>Precios finales</b> · Importes que se cobrarán al huésped.</div>
      <div className={s.catalogFilters}><label>Buscar producto o servicio<input type="search" placeholder="Ej. desayuno, cochera…" value={search} disabled={saving} onChange={event=>setSearch(event.target.value)}/></label><label>Categoría<select value={category} disabled={saving} onChange={event=>setCategory(event.target.value)}><option value="all">Todas</option>{categories.map(key=><option key={key} value={key}>{CATEGORY_LABEL[key]||key}</option>)}</select></label><small role="status">{matchingCatalog.length} de {catalog.length} productos y servicios</small></div>
      <label className={s.picker}><span>Cargo</span><div className={s.selectShell}><select value={selected?.id||""} disabled={saving||!matchingCatalog.length} onChange={event=>setSelectedId(event.target.value)}><option value="" disabled>Elegí un cargo</option>{matchingCatalog.map(row=><option key={row.id} value={row.id}>{row.name} · {money(finalPriceFromNet(row.amount,taxes),currency)} · {MODE_LABEL[row.charge_mode]||row.charge_mode}</option>)}</select></div>{selected?<small>{CATEGORY_LABEL[selected.category]||selected.category} · {MODE_LABEL[selected.charge_mode]||selected.charge_mode} · {money(shownUnitPrice,currency)}</small>:null}</label>
      {folios.length?<label className={s.picker}><span>Cargar en folio</span><div className={s.selectShell}><select value={folioId} disabled={saving} onChange={event=>{setUseRule(false);setFolioId(event.target.value)}}>{folios.map(folio=><option key={folio.id} value={folio.id}>{folio.label}{folio.payer_type&&folio.payer_type!=="guest"?` · ${folio.payer_type}`:""}</option>)}</select></div>{ruleFolio&&<small><label><input type="checkbox" checked={useRule} disabled={saving} onChange={e=>{setUseRule(e.target.checked);if(e.target.checked)setFolioId(ruleFolio.id)}}/> Usar regla: {ruleFolio.label}</label></small>}<small>{folios.length>1?"Este cargo quedará sólo en la cuenta elegida.":"Folio de la habitación."}</small></label>:null}
      {selected?<div className={s.form}><label>{unitLabel}<input type="number" min="1" max="99" value={quantity} onChange={event=>setQuantity(Math.max(1,Number(event.target.value)||1))}/></label>{timed?<><label className={s.check}><input type="checkbox" checked={wholeStay} onChange={event=>toggleWholeStay(event.target.checked)}/><span>Toda la estadía ({stayNights} noche{stayNights===1?"":"s"})</span></label><label>Desde<input type="date" min={stayStart} max={stayEnd} value={from} disabled={wholeStay} onChange={event=>changeFrom(event.target.value)}/></label><label>Hasta<input type="date" min={stayStart} max={stayEnd} value={to} disabled={wholeStay} onChange={event=>changeTo(event.target.value)}/></label></>:null}<label className={s.wide}>Detalle opcional<input value={note} onChange={event=>setNote(event.target.value)} placeholder={selected.category==="parking"?"Ej. patente, cochera 2, vehículo adicional…":"Observación del cargo"}/></label></div>:null}
      <div className={s.summary}><div><small>Cálculo</small><b>{timed?`${units} × ${chargedNights} noche${chargedNights===1?"":"s"} × ${money(shownUnitPrice,currency)}`:`${units} × ${money(shownUnitPrice,currency)}`}</b></div><div><small>{selectedFolio?`${selectedFolio.label} · total final`:"Total final"}</small><strong>{money(finalTotal,currency)}</strong></div></div>
    </>}
    <footer><button type="button" disabled={saving} onClick={onClose}>Cancelar</button><button type="button" className={s.primary} disabled={saving||loading||!selected||!selectedFolio||total<=0} onClick={addCharge}>{saving?"Agregando…":"Agregar cargo"}</button></footer>
  </section></div>
}

function nextDayWithin(value,max){const date=new Date(`${value}T12:00:00`);date.setDate(date.getDate()+1);const next=date.toLocaleDateString("en-CA");return next>max?max:next}
