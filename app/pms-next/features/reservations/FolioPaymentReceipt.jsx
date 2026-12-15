"use client"
import{useEffect,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{money,fmtDateTime}from"./folioDisplayUtils.mjs"
import s from"./folioLedger.module.css"
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c])
function printReceipt(receipt){
 const data=receipt.snapshot,popup=window.open("","_blank","width=760,height=650");if(!popup)throw Error("El navegador bloqueó la impresión.");popup.opener=null
 const historical=Number(receipt.current_refunded)>0||!["confirmado","aprobado"].includes(receipt.current_status)
 const rows=(data.allocations||[]).map(a=>"<tr><td>"+esc(a.label)+"</td><td>"+esc(money(a.amount,a.currency))+"</td></tr>").join("")
 popup.document.write("<!doctype html><html lang='es'><head><meta charset='utf-8'><title>Constancia "+esc(receipt.number)+"</title><style>body{font:14px Arial,sans-serif;color:#172b42;padding:32px}h1{font-size:24px}table{width:100%;border-collapse:collapse;margin:20px 0}td{padding:10px;border-bottom:1px solid #ddd}td:last-child{text-align:right}strong{font-size:22px}</style></head><body><h1>"+esc(data.property_name)+"</h1><h2>Constancia interna "+esc(receipt.number)+"</h2><p>Emisión: "+esc(fmtDateTime(receipt.issued_at))+"</p><p>Reserva "+esc(data.reservation_number)+" · "+esc(data.guest)+"</p><p>Pago #"+esc(data.payment_id)+" · "+esc(data.method)+" · "+esc(fmtDateTime(data.registered_at))+"</p><p>Referencia: "+esc(data.reference||"—")+"</p><strong>"+esc(money(data.amount,data.currency))+"</strong><p>Recibido: "+esc(money(data.received_amount,data.received_currency))+" · TC "+esc(data.fx_rate)+"</p><table><tbody>"+rows+"</tbody></table>"+(historical?"<p><b>Constancia histórica. Estado actual: "+esc(receipt.current_status)+" · Devuelto: "+esc(money(receipt.current_refunded,data.currency))+".</b></p>":"")+"<p>No es factura fiscal ni comprobante de la pasarela. Reproduce los datos al emitir; no genera un nuevo pago.</p></body></html>");popup.document.close();popup.focus();popup.print()
}
export default function FolioPaymentReceipt({paymentId,eligible}){
 const[receipt,setReceipt]=useState(null),[busy,setBusy]=useState(true),[error,setError]=useState(""),[prepared,setPrepared]=useState(false)
 const lock=useRef(false)
 useEffect(()=>{let active=true;(async()=>{try{const r=await supabase.rpc("hl_payment_receipt_v2",{p_payment_id:Number(paymentId),p_issue:false});if(r.error)throw r.error;if(active)setReceipt(r.data)}catch(e){if(active)setError(e.message||"No se pudo consultar la constancia.")}finally{if(active)setBusy(false)}})();return()=>{active=false}},[paymentId])
 async function prepare(){if(lock.current)return;lock.current=true;setBusy(true);setError("");try{const r=await supabase.rpc("hl_payment_receipt_v2",{p_payment_id:Number(paymentId),p_issue:true});if(r.error)throw r.error;if(!r.data)throw Error("Constancia no disponible");setReceipt(r.data);setPrepared(true)}catch(e){setError(e.message||"No se pudo preparar la constancia.")}finally{lock.current=false;setBusy(false)}}
 if(!eligible&&!receipt&&!error)return null
 return <section className={s.summaryCard}><div className={s.summaryBody}><h4>Constancia de pago no fiscal</h4>{receipt&&<p><b>{receipt.number}</b> · {fmtDateTime(receipt.issued_at)}. Registro original conservado.</p>}{(eligible||receipt)&&<button type="button" disabled={busy} onClick={prepare}>{busy?"Consultando…":receipt?"Preparar copia":"Emitir constancia numerada"}</button>}{prepared&&receipt&&<button type="button" disabled={busy} onClick={()=>{try{printReceipt(receipt);setPrepared(false)}catch(e){setError(e.message)}}}>Imprimir constancia</button>}{error&&<p role="alert">{error}</p>}</div></section>
}
