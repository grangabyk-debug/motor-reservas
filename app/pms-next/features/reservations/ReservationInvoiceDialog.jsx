"use client"

import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import s from"./reservationFolioBilling.module.css"
import{defaultInvoiceTax,lineAmounts}from"./invoiceTax.mjs"

const money=(value,currency="ARS")=>new Intl.NumberFormat("es-AR",{style:"currency",currency:currency||"ARS",maximumFractionDigits:2}).format(Number(value)||0)
const fmtDateTime=value=>value?new Intl.DateTimeFormat("es-AR",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"}).format(new Date(value)).replace(".",""):"—"
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())
const TAX_CONDITIONS=[["consumidor_final","Consumidor final"],["responsable_inscripto","Responsable inscripto"],["monotributo","Monotributo"],["exento","Exento"],["cliente_exterior","Cliente del exterior"],["no_categorizado","No categorizado"]]
const taxRateFor=(_condition,reservation,taxConfig)=>defaultInvoiceTax(reservation,taxConfig)
const blankLine=(reservation,condition,taxConfig)=>({folio_item_id:null,service_date:today(),description:"",quantity:1,unit_price:0,tax_rate:taxRateFor(condition,reservation,taxConfig)})

export default function ReservationInvoiceDialog({
  open,selected,reservation,canRequestTaxException,formError,invoiceMode,changeInvoiceMode,checkedInvoiceItems,invoiceableItems,
  invoicePaymentId,chooseInvoicePayment,folioPayments,folioAllocations,billingName,setBillingName,
  billingEmail,setBillingEmail,billingPhone,setBillingPhone,billingDueAt,setBillingDueAt,
  billingCurrency,setBillingCurrency,billingStatus,setBillingStatus,invoiceLines,setInvoiceLines,
  updateInvoiceLine,billingNotes,setBillingNotes,invoiceCalc,saving,prepareInvoice,onClose,
}){
  const[taxCondition,setTaxCondition]=useState("consumidor_final"),[taxExceptionReason,setTaxExceptionReason]=useState("")
  const[taxConfig,setTaxConfig]=useState({enabled:true,rate:21})
  useEffect(()=>{
    if(!open)return
    let cancelled=false
    setTaxExceptionReason("")
    async function loadTax(){
      let next={enabled:true,rate:21}
      try{
        const propertyId=reservation?.property_id
        if(propertyId){
          const{data}=await supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle()
          const taxes=data?.settings?.taxes||{}
          next={enabled:taxes.enabled!==false,rate:Math.max(0,Number(taxes.vat_rate??21))}
        }
      }catch{}
      if(cancelled)return
      const initial=reservation?.condicion_iva_huesped||"consumidor_final",rate=taxRateFor(initial,reservation,next)
      setTaxConfig(next);setTaxCondition(initial)
    }
    loadTax()
    return()=>{cancelled=true}
  },[open,reservation?.id,reservation?.property_id])
  if(!open||!selected)return null
  function changeTaxCondition(value){setTaxCondition(value)}
  const defaultTaxRate=defaultInvoiceTax(reservation,taxConfig),manualOverride=invoiceLines.some(line=>!line.folio_item_id&&line.source_type!=="payment"&&Number(line.tax_rate)!==defaultTaxRate),locked=line=>Boolean(line.folio_item_id)||line.source_type==="payment"
  return <div className={s.overlay} onMouseDown={event=>event.target===event.currentTarget&&onClose()}>
    <div className={`${s.modal} ${s.invoiceModal}`}>
      <button className={s.close} onClick={onClose}>×</button>
      <small>NUEVO DOCUMENTO</small>
      <h2>Crear factura / documento</h2>

      <div className={s.formGrid}>
        <label className={s.full}><span>Vincular reserva</span><input value={`${reservation.numero_reserva||`#${reservation.id}`} · ${reservation.nombre_huesped||"Huésped"} · ${selected.label}`} readOnly/></label>
      </div>

      <div className={s.invoiceScope}>
        <div><span>Qué facturar</span><small>El comprobante queda vinculado a esta reserva y a {selected.label}.</small></div>
        <div className={s.scopeButtons}>
          <button type="button" className={invoiceMode==="folio"?s.scopeActive:""} onClick={()=>changeInvoiceMode("folio")}>Cargos del folio</button>
          <button type="button" className={invoiceMode==="payment"?s.scopeActive:""} onClick={()=>changeInvoiceMode("payment")}>Pago registrado</button>
        </div>
      </div>

      {invoiceMode==="payment"?<label className={s.paymentPicker}><span>Pago a facturar</span><select value={invoicePaymentId} onChange={event=>chooseInvoicePayment(event.target.value)}><option value="">Elegir pago…</option>{folioPayments.map(payment=>{const alloc=folioAllocations.find(row=>Number(row.payment_id)===Number(payment.id));return <option key={payment.id} value={payment.id}>{payment.metodo||"Pago"} · {money(alloc?.amount||0,payment.moneda||selected.currency)} · {fmtDateTime(payment.created_at)}</option>})}</select></label>:null}

      <div className={s.formGrid}>
        <label><span>Cliente</span><input value={billingName} onChange={event=>setBillingName(event.target.value)}/></label>
        <label><span>Email</span><input type="email" value={billingEmail} onChange={event=>setBillingEmail(event.target.value)}/></label>
        <label><span>Teléfono</span><input value={billingPhone} onChange={event=>setBillingPhone(event.target.value)}/></label>
        <label><span>Vencimiento</span><input type="date" value={billingDueAt} onChange={event=>setBillingDueAt(event.target.value)}/></label>
        <label><span>Moneda</span><select disabled={invoiceMode==="payment"||invoiceLines.some(line=>line.folio_item_id)} value={billingCurrency} onChange={event=>setBillingCurrency(event.target.value)}><option value="ARS">ARS</option><option value="USD">USD</option></select></label>
        <label><span>Condición IVA</span><select value={taxCondition} onChange={event=>changeTaxCondition(event.target.value)}>{TAX_CONDITIONS.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
        <label><span>Estado inicial</span><select value={billingStatus} onChange={event=>setBillingStatus(event.target.value)}><option value="draft">Borrador</option><option value="issued" disabled={invoiceMode==="payment"||manualOverride}>Emitido</option></select></label>
      </div>

      <div className={s.invoiceLines}>
        <header><h3>Conceptos</h3>{invoiceMode!=="payment"&&<button type="button" onClick={()=>setInvoiceLines(current=>[...current,blankLine(reservation,taxCondition,taxConfig)])}>＋ Agregar línea</button>}</header>
        {invoiceLines.length?<div style={{overflowX:"auto",paddingBottom:2}}><div style={{minWidth:930}}><div style={{display:"grid",gridTemplateColumns:"105px minmax(180px,2fr) 70px 105px 105px 88px 105px 105px 38px",gap:7,alignItems:"end",padding:"10px 0 2px",fontSize:9.5,fontWeight:850,color:"var(--muted)"}}><span>Fecha</span><span>Descripción</span><span style={{textAlign:"right"}}>Unidades</span><span style={{textAlign:"right"}}>Precio neto</span><span style={{textAlign:"right"}}>Subtotal</span><span style={{textAlign:"right"}}>Impuestos</span><span style={{textAlign:"right"}}>IVA</span><span style={{textAlign:"right"}}>Total</span><span></span></div>{invoiceLines.map((line,index)=>{const {subtotal,tax,total}=lineAmounts(line);return <div key={`${line.folio_item_id||"manual"}-${index}`} data-discount={line.source_type==="discount"?"true":"false"} style={{display:"grid",gridTemplateColumns:"105px minmax(180px,2fr) 70px 105px 105px 88px 105px 105px 38px",gap:7,alignItems:"center",marginTop:7}}>
          <input aria-label="Fecha" type="date" value={line.service_date||reservation.fecha_entrada||today()} onChange={event=>updateInvoiceLine(index,"service_date",event.target.value)}/>
          <input aria-label="Descripción" placeholder="Descripción" value={line.description} onChange={event=>updateInvoiceLine(index,"description",event.target.value)}/>
          <input aria-label="Cantidad" readOnly={locked(line)} type="number" min="0" step="1" value={line.quantity} onChange={event=>updateInvoiceLine(index,"quantity",event.target.value)}/>
          <input aria-label="Precio unitario neto" readOnly={locked(line)} type="number" step="0.01" value={line.unit_price} onChange={event=>updateInvoiceLine(index,"unit_price",event.target.value)}/>
          <div style={{height:42,display:"flex",alignItems:"center",justifyContent:"flex-end",padding:"0 8px",border:"1px solid var(--line)",borderRadius:10,background:"color-mix(in srgb,var(--panelSolid) 72%,transparent)",fontSize:10,fontWeight:800}}>{money(subtotal,billingCurrency)}</div>
          <input aria-label="IVA porcentaje" readOnly={locked(line)||!canRequestTaxException} title="Alícuota IVA" type="number" min="0" max="100" step="0.01" value={line.tax_rate} onChange={event=>updateInvoiceLine(index,"tax_rate",event.target.value)}/>
          <div style={{height:42,display:"flex",alignItems:"center",justifyContent:"flex-end",padding:"0 8px",border:"1px solid var(--line)",borderRadius:10,background:"color-mix(in srgb,var(--panelSolid) 72%,transparent)",fontSize:10,fontWeight:800}}>{money(tax,billingCurrency)}</div>
          <div style={{height:42,display:"flex",alignItems:"center",justifyContent:"flex-end",padding:"0 8px",border:"1px solid color-mix(in srgb,var(--accent) 18%,var(--line))",borderRadius:10,background:"color-mix(in srgb,var(--accent) 4%,var(--panelSolid))",fontSize:10,fontWeight:900}}>{money(total,billingCurrency)}</div>
          <button type="button" aria-label="Quitar línea" disabled={invoiceMode==="payment"} style={{height:42,padding:0}} onClick={()=>setInvoiceLines(current=>current.filter((_,i)=>i!==index))}>×</button>
        </div>})}</div></div>:<div className={s.invoiceEmpty}>No hay conceptos cargados todavía.</div>}
      </div>

      <p style={{fontSize:12,color:"var(--muted)"}}>Los cargos del folio conservan su neto, IVA y total originales. La condición IVA del cliente no modifica esos importes.</p>{invoiceMode==="payment"&&<p style={{fontSize:12,color:"var(--muted)"}}>El pago es un importe final, no una base imponible. Se guarda sólo como borrador; para discriminar IVA, facturá los cargos del folio.</p>}{manualOverride&&<label className={s.notes}><span>Motivo de excepción fiscal (borrador sujeto a revisión)</span><textarea value={taxExceptionReason} onChange={event=>setTaxExceptionReason(event.target.value)} placeholder="Motivo y respaldo de la excepción"/></label>}
      <label className={s.notes}><span>Nota interna</span><textarea value={billingNotes} onChange={event=>setBillingNotes(event.target.value)} placeholder={`Factura vinculada a ${selected.label}`}/></label>
      <div className={s.invoiceTotals}><span>Precio sin impuestos nacionales <b>{money(invoiceCalc.subtotal,billingCurrency)}</b></span><span>IVA / impuestos <b>{money(invoiceCalc.tax,billingCurrency)}</b></span><strong>Total {money(invoiceCalc.total,billingCurrency)}</strong></div>
      {formError&&<p role="alert" style={{color:"var(--red)",fontSize:12}}>{formError}</p>}
      <div className={s.documentActions}><button className={s.primary} type="button" onClick={()=>prepareInvoice({taxCondition,taxExceptionReason,defaultTaxRate})} disabled={saving||(invoiceMode==="payment"&&(!invoicePaymentId||billingStatus!=="draft"))||(manualOverride&&(!canRequestTaxException||taxExceptionReason.trim().length<8||billingStatus!=="draft"))}>{saving?"Guardando…":"Crear documento"}</button></div>
    </div>
  </div>
}