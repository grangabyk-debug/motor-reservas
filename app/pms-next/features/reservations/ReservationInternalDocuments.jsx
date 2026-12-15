"use client"
import{useEffect,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{notifyPms}from"../../core/pmsFeedback.mjs"
import{internalXPdf,internalXNumber,internalXFilename,internalXAttachment}from"./internalDocumentPdf.mjs"
import ReservationEmailDialog from"./ReservationEmailDialog"
import PmsViewportDialog from"../../components/system/PmsViewportDialog"
import s from"./internalDocuments.module.css"
import{internalXSelection,matchSelectedXItems}from"./internalXSelection.mjs"
const money=(v,c)=>new Intl.NumberFormat("es-AR",{style:"currency",currency:c||"ARS",minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(v)||0)
function download(doc){const url=URL.createObjectURL(new Blob([internalXPdf(doc)],{type:"application/pdf"})),a=document.createElement("a");a.href=url;a.download=internalXFilename(doc);a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}
function viewPdf(doc){const url=URL.createObjectURL(new Blob([internalXPdf(doc)],{type:"application/pdf"}));window.open(url,"_blank","noopener,noreferrer");setTimeout(()=>URL.revokeObjectURL(url),120000)}
export default function ReservationInternalDocuments({reservation,rooms=[],propertyId,initialItems=null,onClose,onIssued}){
 const[documents,setDocuments]=useState([]),[selected,setSelected]=useState(null),[mail,setMail]=useState(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(""),[draft,setDraft]=useState(null)
 const lock=useRef(false),requestId=useRef(null)
 const ids=new Set((initialItems||[]).map(l=>String(l.id))),selection=internalXSelection(draft,ids)
 const reviewing=Boolean(initialItems)&&!selected
 useEffect(()=>{let active=true;async function load(){try{
   const args={p_property_id:propertyId,p_reservation_id:Number(reservation.id)}
   const result=await supabase.rpc(initialItems?"hl_preview_reservation_internal_x":"hl_list_reservation_internal_x",args)
   if(result.error)throw result.error;if(!active)return
   if(initialItems){if(!matchSelectedXItems(initialItems,result.data.lines))throw Error("Los conceptos cambiaron. Volvé al folio y revisá los importes antes de emitir.");setDraft(result.data)}
   else setDocuments(Array.isArray(result.data)?result.data:[])
 }catch(e){if(active)setError(e.message||"No se pudieron cargar los comprobantes.")}finally{if(active)setLoading(false)}}void load();return()=>{active=false}},[propertyId,reservation.id,initialItems])
 async function issue(){if(lock.current||!draft||!selection.valid)return;lock.current=true;setBusy(true);setError("");try{
   requestId.current=requestId.current||crypto.randomUUID()
   const{data,error}=await supabase.rpc("hl_issue_reservation_internal_x_selected",{p_property_id:propertyId,p_reservation_id:Number(reservation.id),p_request_id:requestId.current,p_item_ids:selection.chosen.map(l=>l.id),p_version:draft.version});if(error)throw error
   setSelected(data);setDraft(null);onIssued?.();notifyPms("Comprobante X emitido.")
 }catch(e){setError(e.message||"No se pudo emitir el comprobante.")}finally{lock.current=false;setBusy(false)}}
 function whatsapp(doc){download(doc);window.open("https://web.whatsapp.com/","_blank","noopener,noreferrer");notifyPms("PDF descargado. Elegí el chat del huésped y adjuntá el archivo.")}
 const snapshot=selected?.snapshot
 return <><PmsViewportDialog label={reviewing?"Revisar comprobante X":"Comprobantes internos X"} busy={busy||Boolean(mail)} onClose={onClose}><section className={s.modal}>
 <header><div><small>FOLIOS · COMPROBANTES INTERNOS</small><h2>{reviewing?"Revisar comprobante X":"Comprobantes X"}</h2></div><button type="button" onClick={onClose} disabled={busy} aria-label="Cerrar">×</button></header>
 <p className={s.notice}>Documento no fiscal. No válido como factura. No registra pagos ni afecta la facturación ARCA.</p>
 {error?<p role="alert" className={s.error}>{error}</p>:null}
 {loading?<p>Cargando conceptos…</p>:null}
 {reviewing&&!loading?<><div className={s.preview}>{selection.chosen.map(line=><div className={s.reviewLine} key={line.id}><span><b>{line.description}</b><small>{[line.folio,line.service_date].filter(Boolean).join(" · ")}</small></span><b>{money(line.total,draft.currency)}</b></div>)}{draft?<><div className={s.totals}>{[["Base sin IVA",selection.subtotal],["IVA",selection.tax],["Total",selection.total]].map(([label,value])=><div key={label}><span>{label}</span><b>{money(value,draft.currency)}</b></div>)}</div>{!selection.full?<small className={s.help}>Comprobante parcial: sólo incluye los cargos elegidos. No informa pagos ni saldo general. Revisá los descuentos correspondientes.</small>:null}</>:null}</div><footer className={s.actions}><button type="button" disabled={busy} onClick={onClose}>Volver al folio</button><button type="button" className={s.primary} disabled={busy||!draft||!selection.valid} onClick={issue}>{busy?"Emitiendo…":"Confirmar y emitir X"}</button></footer></>:null}
 {!initialItems&&!loading?<>{documents.length?<div className={s.history}>{documents.map(doc=><button type="button" key={doc.id} aria-pressed={selected?.id===doc.id} onClick={()=>setSelected(doc)}><span><b>{internalXNumber(doc)}</b><small>{new Date(doc.issued_at).toLocaleString("es-AR")} · {doc.snapshot.scope==="partial"?"Parcial":"Completo"}</small></span><strong>{money(doc.snapshot.total,doc.snapshot.currency)}</strong></button>)}</div>:<p className={s.empty}>Todavía no hay comprobantes emitidos para esta reserva.</p>}</>:null}
 {snapshot?<div className={s.preview}><h3>{internalXNumber(selected)} · {snapshot.guest}{snapshot.scope==="partial"?" · Parcial":""}</h3><p>{snapshot.hotel} · Reserva {snapshot.reservation}</p><div className={s.lines}>{snapshot.lines.map((line,i)=><div key={i}><span>{line.description}</span><b>{money(line.total,snapshot.currency)}</b></div>)}</div><div className={s.totals}>{[["Base sin IVA",snapshot.subtotal],["IVA",snapshot.tax],["Total",snapshot.total],...(snapshot.scope==="partial"?[]:[["Pagos registrados",snapshot.paid],["Pendiente",snapshot.pending],...(Number(snapshot.credit)>0?[["Saldo a favor",snapshot.credit]]:[])])].map(([label,value])=><div key={label}><span>{label}</span><b>{money(value,snapshot.currency)}</b></div>)}</div>
 {snapshot.scope==="partial"?<small className={s.help}>Incluye únicamente los conceptos seleccionados; no informa el saldo general de la reserva.</small>:null}<footer className={s.actions}><button type="button" onClick={()=>download(selected)}>Descargar PDF</button><button type="button" onClick={()=>viewPdf(selected)}>Ver / imprimir</button><button type="button" onClick={()=>setMail(selected)} disabled={!reservation.email_huesped}>Enviar por email</button><button type="button" onClick={()=>whatsapp(selected)}>WhatsApp Web</button></footer><small className={s.help}>WhatsApp descarga el PDF y abre Web; adjuntalo manualmente al chat correcto.</small></div>:null}
 </section></PmsViewportDialog>
 {mail?<ReservationEmailDialog item={reservation} rooms={rooms} propertyId={propertyId} initialAttachment={internalXAttachment(mail)} initialSubject={"Comprobante "+internalXNumber(mail)+" · Reserva "+mail.snapshot.reservation} initialMessage={"Hola "+mail.snapshot.guest+",\n\nTe compartimos adjunto el comprobante interno no fiscal de tu reserva.\n\nSaludos,\n"+mail.snapshot.hotel} onClose={()=>setMail(null)} onSent={message=>notifyPms(message)}/>:null}</>
}
