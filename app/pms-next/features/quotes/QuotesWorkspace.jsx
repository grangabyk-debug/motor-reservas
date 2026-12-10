"use client"

import{useCallback,useEffect,useMemo,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{finalPriceFromNet,normalizeTaxSettings,roundPrice}from"../../core/priceTax"
import useQuoteAvailability from"./useQuoteAvailability"
import prepareReservationFromQuote from"./quoteReservationSeed"
import{addDays,buildQuoteText,dateKey,esc,freshForm,money,nights,effectiveQuoteStatus}from"./quoteUtils"
import s from"./quotes.module.css"

const STATUS={draft:"Borrador",sent:"Enviado",accepted:"Aceptado",rejected:"Cancelado",expired:"Vencido"}
function emit(detail){if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent("hl:pms-toast",{detail}))}
const hasIncludedTax=quoteLines=>(quoteLines||[]).some(line=>line.metadata?.tax_included===true)

export default function QuotesWorkspace({propertyId,property,onNavigate}){
  const[quotes,setQuotes]=useState([]),[groups,setGroups]=useState({}),[lines,setLines]=useState({}),[currency,setCurrency]=useState("ARS"),[taxes,setTaxes]=useState(()=>normalizeTaxSettings())
  const[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState(""),[form,setForm]=useState(()=>freshForm()),[formOpen,setFormOpen]=useState(false),[selected,setSelected]=useState(null),[saving,setSaving]=useState(false)
  const requestSequence=useRef(0),[filter,setFilter]=useState("all"),[query,setQuery]=useState("");
  const[availability,setAvailability]=useState({types:[],rooms:[],occupiedCount:0}),[checking,setChecking]=useState(false)
  const checkAvailability=useQuoteAvailability(propertyId)
  const taxCaption=taxes.enabled&&taxes.vat_rate?`IVA ${taxes.vat_rate}% incluido`:"Precio final"

  const load=useCallback(async()=>{
    if(!propertyId)return
    setLoading(true);setError("")
    try{
      const[qRes,gRes,setRes]=await Promise.all([
        supabase.from("hotel_group_quotes").select("id,group_id,version,quote_number,status,valid_until,currency,accommodation_total,food_total,extras_total,taxes_total,discount_total,total,deposit_percent,deposit_due_date,terms,internal_notes,sent_at,accepted_at,created_at,updated_at").eq("property_id",propertyId).order("created_at",{ascending:false}).limit(100),
        supabase.from("hotel_groups").select("id,name,status,arrival_date,departure_date,contact_name,contact_email,contact_phone,room_block,estimated_pax,sales_stage,budget_currency,budget_total,notes").eq("property_id",propertyId).order("created_at",{ascending:false}).limit(150),
        supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle(),
      ])
      for(const result of[qRes,gRes,setRes])if(result.error)throw result.error
      const qs=qRes.data||[],ids=qs.map(q=>q.id)
      let quoteLines=[]
      if(ids.length){const{data,error:lineError}=await supabase.from("hotel_group_quote_lines").select("id,quote_id,category,description,quantity,unit_price,total,sort_order,metadata").eq("property_id",propertyId).in("quote_id",ids).order("sort_order");if(lineError)throw lineError;quoteLines=data||[]}
      const settings=setRes.data?.settings||{}
      setQuotes(qs);setGroups(Object.fromEntries((gRes.data||[]).map(g=>[g.id,g])));setLines(quoteLines.reduce((acc,line)=>{(acc[line.quote_id]??=[]).push(line);return acc},{}));setCurrency(String(settings?.pricing?.rate_currency||settings?.preferences?.currency||"ARS").toUpperCase()==="USD"?"USD":"ARS");setTaxes(normalizeTaxSettings(settings?.taxes||{}))
    }catch(err){setError(err?.message||"No se pudieron cargar los presupuestos.")}
    finally{setLoading(false)}
  },[propertyId])
  useEffect(()=>{load()},[load])

  async function refreshAvailability(nextForm=form,options={}){
    const seq=++requestSequence.current;if(!nextForm.start||!nextForm.end||nextForm.end<=nextForm.start){setAvailability({types:[],rooms:[],occupiedCount:0});setChecking(false);return}
    setChecking(true);setError("");setAvailability({types:[],rooms:[],occupiedCount:0});
    try{const value=await checkAvailability(nextForm.start,nextForm.end,options);if(seq===requestSequence.current)setAvailability(value)}catch(err){if(seq===requestSequence.current)setError(err?.message||"No se pudo comprobar la disponibilidad.")}finally{if(seq===requestSequence.current)setChecking(false)}
  }
  function openNew(){const next=freshForm(currency);setForm(next);setNotice("");setError("");setFormOpen(true);refreshAvailability(next)}
  function patch(values){setForm(current=>({...current,...values}))}
  function changeDates(values){setForm(current=>{const adjusted=values.start?{...values,end:addDays(values.start,1)}:values,next={...current,...adjusted,selection:{}};window.setTimeout(()=>refreshAvailability(next),0);return next})}
  function setQty(type,qty){const max=availability.types.find(x=>x.name===type)?.available||0;const safe=Math.max(0,Math.min(max,Math.floor(Number(qty)||0)));setForm(current=>({...current,selection:{...current.selection,[type]:safe}}))}
  const selectedRooms=useMemo(()=>Object.values(form.selection||{}).reduce((sum,value)=>sum+(Number(value)||0),0),[form.selection])
  const selectedCapacity=useMemo(()=>availability.types.reduce((sum,type)=>sum+type.freeRooms.slice(0,Number(form.selection?.[type.name])||0).reduce((n,r)=>n+Math.max(1,Number(r.capacidad)||1),0),0),[availability.types,form.selection])
  const estimate=useMemo(()=>availability.types.reduce((sum,type)=>sum+type.freeRooms.slice(0,Number(form.selection?.[type.name])||0).reduce((sum,r)=>sum+finalPriceFromNet(r.quoteRate*nights(form.start,form.end),taxes),0),0),[availability.types,form.selection,form.start,form.end,taxes])

  async function openReservationFromQuote(quote,groupOverride=null,quoteLinesOverride=null){
    const group=groupOverride||groups[quote.group_id],quoteLines=quoteLinesOverride||(lines[quote.id]||[])
    await prepareReservationFromQuote({propertyId,quote,group,quoteLines,checkAvailability,currency,onNavigate})
    setFormOpen(false);setSelected(null)
    emit({title:"Reserva preparada",message:`${quote.quote_number} · completá o revisá los datos y confirmá la reserva.`})
  }

  async function createQuote(mode="send"){
    if(saving||checking)return;
    if(!form.validUntil||form.validUntil<dateKey(new Date()))return setError("Ingresá un vencimiento válido.");
    if(!Number.isInteger(Number(form.pax))||Number(form.pax)<1)return setError("Ingresá una cantidad válida de huéspedes.");
    if(!form.name.trim())return setError("Ingresá el nombre del huésped, familia o grupo.")
    if(form.end<=form.start)return setError("La salida debe ser posterior a la entrada.")
    if(selectedRooms<1)return setError("Seleccioná al menos una habitación disponible.")
    if(Number(form.pax)>selectedCapacity)return setError("La capacidad seleccionada es menor que la cantidad de huéspedes.")
    setSaving(true);setError("");setNotice("");let groupId=null,quoteCreated=false
    try{
      const latest=await checkAvailability(form.start,form.end)
      for(const[type,qty]of Object.entries(form.selection)){if(Number(qty)>0&&(latest.types.find(x=>x.name===type)?.available||0)<Number(qty))throw new Error(`Cambió la disponibilidad de ${type}. Volvé a seleccionar las habitaciones.`)}
      const stayNights=nights(form.start,form.end),quoteLines=latest.types.flatMap(type=>{const qty=Number(form.selection[type.name])||0;if(!qty)return[];const selected=type.freeRooms.slice(0,qty),net=selected.reduce((n,r)=>n+r.quoteRate*stayNights,0),final=finalPriceFromNet(net,taxes),nightlyNet=net/(qty*stayNights);return[{category:"room",description:type.name,quantity:qty,unit_price:final/qty,sort_order:0,metadata:{room_type:type.name,nights:stayNights,nightly_rate:nightlyNet,nightly_rate_final:final/(qty*stayNights),vat_rate:taxes.enabled?taxes.vat_rate:0,tax_included:Boolean(taxes.enabled&&taxes.vat_rate)}}]}),quoteTotal=roundPrice(quoteLines.reduce((sum,line)=>sum+Number(line.quantity)*Number(line.unit_price),0));if(Math.abs(quoteTotal-estimate)>.05)throw Error("Las tarifas cambiaron desde la búsqueda. Actualizá disponibilidad y revisá el nuevo importe.");
      const groupPayload={property_id:propertyId,name:form.name.trim(),kind:"group",status:"prospect",arrival_date:form.start,departure_date:form.end,contact_name:form.name.trim(),contact_email:form.email.trim()||null,contact_phone:form.phone.trim()||null,room_block:selectedRooms,estimated_pax:Math.max(1,Number(form.pax)||1),sales_stage:"quoted",budget_currency:form.currency||currency,budget_total:quoteTotal,notes:form.notes.trim()||null}
      const{data:group,error:groupError}=await supabase.from("hotel_groups").insert(groupPayload).select("id").single();if(groupError)throw groupError;groupId=group.id
      const quoteNumber=`PRE-${dateKey(new Date()).replaceAll("-","")}-${String(Date.now()).slice(-5)}`
      const{data:quote,error:quoteError}=await supabase.rpc("hl_group_create_quote_atomic",{p_property_id:propertyId,p_group_id:groupId,p_version:1,p_quote_number:quoteNumber,p_status:"draft",p_currency:form.currency||currency,p_valid_until:form.validUntil||null,p_deposit_percent:0,p_deposit_due_date:null,p_terms:form.terms.trim()||null,p_internal_notes:form.notes.trim()||null,p_lines:quoteLines});if(quoteError)throw quoteError
      quoteCreated=true
      const groupRecord={...groupPayload,id:group.id}
      if(mode==="reservation")return await openReservationFromQuote(quote,groupRecord,quoteLines)
      emit({title:"Presupuesto preparado",message:`${quote.quote_number} · ya podés enviarlo por email, WhatsApp o convertirlo en reserva.`});setFormOpen(false);await load();setSelected(quote)
    }catch(err){if(groupId&&!quoteCreated)await supabase.from("hotel_groups").delete().eq("id",groupId).eq("property_id",propertyId);setError(quoteCreated?`El presupuesto quedó guardado, pero no pudimos abrir la reserva: ${err?.message||"revisá la disponibilidad."}`:err?.message||"No se pudo procesar el presupuesto.")}
    finally{setSaving(false)}
  }

  async function markQuote(quote,status){setSaving(true);setError("");try{const{error:rpcError}=await supabase.rpc("hl_group_mark_quote_atomic",{p_property_id:propertyId,p_quote_id:quote.id,p_status:status});if(rpcError)throw rpcError;emit({title:status==="rejected"?"Presupuesto cancelado":"Presupuesto actualizado",message:`${quote.quote_number} · ${STATUS[status]||status}.`});await load();setSelected(null)}catch(err){setError(err?.message||"No se pudo actualizar el presupuesto.")}finally{setSaving(false)}}
  async function convertToReservation(quote){setSaving(true);setError("");try{await openReservationFromQuote(quote)}catch(err){setError(err?.message||"No se pudo preparar la reserva desde el presupuesto.")}finally{setSaving(false)}}
  function quoteText(quote){return buildQuoteText({quote,group:groups[quote.group_id],quoteLines:lines[quote.id]||[],propertyName:property?.name||"Hotel"})}
  function sendQuoteEmail(quote){const group=groups[quote.group_id];if(!group?.contact_email)return emit({tone:"error",title:"Falta email",message:"Este presupuesto no tiene un email cargado."});const subject=`${property?.name||"Hotel"} · Presupuesto ${quote.quote_number}`;window.location.href=`mailto:${encodeURIComponent(group.contact_email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(quoteText(quote))}`}
  function sendQuoteWhatsApp(quote){const group=groups[quote.group_id],phone=String(group?.contact_phone||"").replace(/\D/g,""),text=encodeURIComponent(quoteText(quote)),url=phone?`https://wa.me/${phone}?text=${text}`:`https://api.whatsapp.com/send?text=${text}`;window.open(url,"_blank","noopener,noreferrer")}
  function printQuote(quote){
    const group=groups[quote.group_id],quoteLines=lines[quote.id]||[],taxIncluded=hasIncludedTax(quoteLines),win=window.open("","_blank","width=900,height=760");if(!win)return setError("El navegador bloqueó la ventana de impresión.")
    const rows=quoteLines.map(line=>`<tr><td>${esc(line.description)}</td><td>${esc(line.quantity)}</td><td>${esc(money(line.unit_price,quote.currency))}</td><td>${esc(money(line.total,quote.currency))}</td></tr>`).join("")
    win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(quote.quote_number)}</title><style>body{font-family:Arial,sans-serif;color:#17233b;padding:44px;line-height:1.4}header{display:flex;justify-content:space-between;gap:30px;border-bottom:3px solid #4967db;padding-bottom:20px}h1{margin:0;color:#3154c8}small{color:#6b7890}table{width:100%;border-collapse:collapse;margin:30px 0}th,td{text-align:left;padding:11px;border-bottom:1px solid #dfe5f0}th{color:#3154c8}.total{text-align:right;font-size:24px;font-weight:700}.tax{text-align:right;color:#6b7890;font-size:13px}.terms{margin-top:28px;padding:18px;background:#f4f7ff;border-radius:14px}@media print{body{padding:10mm}}</style></head><body><header><div><small>HABITACIÓN LLENA</small><h1>${esc(property?.name||"Hotel")}</h1></div><div><b>${esc(quote.quote_number)}</b><br><small>Válido hasta ${esc(quote.valid_until||"—")}</small></div></header><h2>Presupuesto para ${esc(group?.contact_name||group?.name||"Huésped")}</h2><p>${esc(group?.arrival_date)} → ${esc(group?.departure_date)} · ${esc(group?.estimated_pax||0)} huéspedes</p><table><thead><tr><th>Concepto</th><th>Cantidad</th><th>Precio final / hab.</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table><div class="total">Precio final: ${esc(money(quote.total,quote.currency))}</div>${taxIncluded?`<div class="tax">IVA incluido</div>`:""}${quote.terms?`<div class="terms"><b>Condiciones</b><p>${esc(quote.terms)}</p></div>`:""}<script>window.onload=()=>window.print()<\/script></body></html>`);win.document.close()
  }

  const visibleQuotes=quotes.filter(q=>(filter==="all"||effectiveQuoteStatus(q)===filter)&&(!query.trim()||[q.quote_number,groups[q.group_id]?.contact_name,groups[q.group_id]?.contact_email].some(v=>String(v||"").toLowerCase().includes(query.trim().toLowerCase()))));
  const selectedGroup=selected?groups[selected.group_id]:null,selectedLines=selected?(lines[selected.id]||[]):[],selectedTaxIncluded=hasIncludedTax(selectedLines)
  return <section className={s.page}>
    <header className={s.header}><div><small>RESERVAS · PRESUPUESTOS</small><h1>Presupuestos</h1><p>{property?.name||"Propiedad activa"} · disponibilidad real, varias habitaciones y conversión a reserva.</p></div><button className={s.primary} onClick={openNew}>＋ Nuevo presupuesto</button></header>
    {error&&<div role="alert" className={s.error}>{error}</div>}{notice&&<div className={s.notice}>{notice}</div>}
    <div className={s.infoStrip}><span>◇ El presupuesto no ocupa habitaciones</span><span>✓ La disponibilidad se vuelve a validar al confirmar</span><span>↗ Un clic lo lleva a Crear reserva con los datos cargados</span></div>
    <div className={s.filters}><input aria-label="Buscar presupuesto" placeholder="Buscar nombre o número" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Estado" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Todos</option>{Object.entries(STATUS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><span>{visibleQuotes.length} presupuestos</span></div>
    {loading?<div className={s.notice}>Cargando presupuestos…</div>:<div className={s.list}>{visibleQuotes.length?visibleQuotes.map(quote=>{const group=groups[quote.group_id];return <button type="button" key={quote.id} className={s.quoteRow} onClick={()=>setSelected(quote)}><div><small>{quote.quote_number||"SIN NÚMERO"}</small><b>{group?.contact_name||group?.name||"Sin contacto"}</b></div><span>{group?.arrival_date||"—"} → {group?.departure_date||"—"}</span><span>{group?.room_block||0} hab. · {group?.estimated_pax||0} pax</span><strong>{money(quote.total,quote.currency)}</strong><em data-status={effectiveQuoteStatus(quote)}>{STATUS[effectiveQuoteStatus(quote)]||quote.status}</em><i>›</i></button>}):<div className={s.empty}><b>Todavía no hay presupuestos</b><span>Creá uno desde una llamada o consulta sin alterar la disponibilidad del Planning.</span></div>}</div>}
    {formOpen&&<div className={s.backdrop} onMouseDown={e=>e.target===e.currentTarget&&setFormOpen(false)}><div className={s.modal}><button className={s.close} onClick={()=>setFormOpen(false)} aria-label="Cerrar">×</button><small>NUEVO PRESUPUESTO</small><h2>Buscar disponibilidad y cotizar</h2><div className={s.formGrid}><label>Nombre / grupo<input autoFocus value={form.name} onChange={e=>patch({name:e.target.value})} placeholder="Familia Fernández / Empresa"/></label><label>Huéspedes<input type="number" min="1" value={form.pax} onChange={e=>patch({pax:e.target.value})}/></label><label>Email<input type="email" value={form.email} onChange={e=>patch({email:e.target.value})}/></label><label>Teléfono<input value={form.phone} onChange={e=>patch({phone:e.target.value})}/></label><label>Entrada<input type="date" value={form.start} onChange={e=>changeDates({start:e.target.value})}/></label><label>Salida<input type="date" min={addDays(form.start,1)} value={form.end} onChange={e=>changeDates({end:e.target.value})}/></label><label>Moneda<input readOnly value={form.currency}/></label><label>Válido hasta<input type="date" value={form.validUntil} onChange={e=>patch({validUntil:e.target.value})}/></label></div><div className={s.availabilityHead}><div><h3>Habitaciones disponibles</h3><p>{checking?"Comprobando Planning…":`${availability.types.reduce((sum,t)=>sum+t.available,0)} disponibles para ${nights(form.start,form.end)} noche${nights(form.start,form.end)===1?"":"s"}`}</p></div><button type="button" onClick={()=>refreshAvailability()}>Actualizar</button></div><div className={s.typeList}>{availability.types.map(type=><article key={type.name}><div><b>{type.name}</b><small>{type.available} disponibles · hasta {type.capacity} pax · desde {money(finalPriceFromNet(type.basePrice,taxes),form.currency)}/noche · {taxCaption}</small></div><div className={s.stepper}><button type="button" onClick={()=>setQty(type.name,(form.selection[type.name]||0)-1)}>−</button><input type="number" min="0" max={type.available} value={form.selection[type.name]||0} onChange={e=>setQty(type.name,e.target.value)}/><button type="button" onClick={()=>setQty(type.name,(form.selection[type.name]||0)+1)}>＋</button></div></article>)}{!checking&&!availability.types.length&&<div className={s.noAvailability}>No hay inventario disponible para esas fechas.</div>}</div><div className={s.quoteSummary}><div><span>Habitaciones</span><b>{selectedRooms}</b></div><div><span>Capacidad seleccionada</span><b>{selectedCapacity} pax</b></div><div><span>Precio final · {taxCaption}</span><b>{money(estimate,form.currency)}</b></div></div><label className={s.fullLabel}>Condiciones<textarea rows="3" value={form.terms} onChange={e=>patch({terms:e.target.value})}/></label><label className={s.fullLabel}>Notas internas<textarea rows="2" value={form.notes} onChange={e=>patch({notes:e.target.value})}/></label>{selectedCapacity>0&&Number(form.pax)>selectedCapacity&&<div className={s.warning}>La capacidad seleccionada es menor que la cantidad de huéspedes.</div>}<footer><button onClick={()=>setFormOpen(false)}>Cancelar</button><button className={s.primary} disabled={saving||checking||selectedRooms<1} onClick={()=>createQuote("send")}>{saving?"Procesando…":"Preparar para enviar"}</button><button disabled={saving||checking||selectedRooms<1} onClick={()=>createQuote("reservation")}>{saving?"Preparando…":"Crear reserva"}</button></footer></div></div>}
    {selected&&<div className={s.backdrop} onMouseDown={e=>e.target===e.currentTarget&&setSelected(null)}><div className={`${s.modal} ${s.detailModal}`}><button className={s.close} onClick={()=>setSelected(null)}>×</button><small>{selected.quote_number}</small><h2>{selectedGroup?.contact_name||selectedGroup?.name}</h2><div className={s.detailMeta}><span><small>Estadía</small><b>{selectedGroup?.arrival_date} → {selectedGroup?.departure_date}</b></span><span><small>Huéspedes</small><b>{selectedGroup?.estimated_pax||0}</b></span><span><small>Estado</small><b>{STATUS[effectiveQuoteStatus(selected)]||selected.status}</b></span><span><small>{selectedTaxIncluded?"Precio final · IVA incluido":"Total"}</small><b>{money(selected.total,selected.currency)}</b></span></div><div className={s.detailLines}>{selectedLines.map(line=><div key={line.id}><span><b>{line.description}</b><small>{line.quantity} × {money(line.unit_price,selected.currency)}{line.metadata?.tax_included?" · IVA incluido":""}</small></span><strong>{money(line.total,selected.currency)}</strong></div>)}</div>{selected.terms&&<div className={s.terms}><b>Condiciones</b><p>{selected.terms}</p></div>}<footer className={s.detailActions}><button onClick={()=>sendQuoteEmail(selected)}>✉ Email</button><button onClick={()=>sendQuoteWhatsApp(selected)}>WhatsApp</button><button onClick={()=>printQuote(selected)}>Imprimir / PDF</button>{["draft","sent"].includes(effectiveQuoteStatus(selected))&&<button className={s.primary} disabled={saving} onClick={()=>convertToReservation(selected)}>{saving?"Preparando…":"Crear reserva"}</button>}{selected.status==="draft"&&<button disabled={saving} onClick={()=>markQuote(selected,"sent")}>Marcar como enviado</button>}{!["accepted","rejected"].includes(selected.status)&&<button className={s.reject} disabled={saving} onClick={()=>markQuote(selected,"rejected")}>Cancelar presupuesto</button>}</footer></div></div>}
  </section>
}