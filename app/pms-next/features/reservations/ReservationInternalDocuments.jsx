"use client"
import{useEffect,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{notifyPms}from"../../core/pmsFeedback.mjs"
import{confirmPms}from"../../core/pmsConfirm"
import{internalXPdf,internalXNumber,internalXFilename,internalXAttachment}from"./internalDocumentPdf.mjs"
import ReservationEmailDialog from"./ReservationEmailDialog"
import PmsViewportDialog from"../../components/system/PmsViewportDialog"
import s from"./internalDocuments.module.css"
const money=(v,c)=>new Intl.NumberFormat("es-AR",{style:"currency",currency:c||"ARS",minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(v)||0)
function download(doc){const url=URL.createObjectURL(new Blob([internalXPdf(doc)],{type:"application/pdf"})),a=document.createElement("a");a.href=url;a.download=internalXFilename(doc);a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}
function viewPdf(doc){const url=URL.createObjectURL(new Blob([internalXPdf(doc)],{type:"application/pdf"}));window.open(url,"_blank","noopener,noreferrer");setTimeout(()=>URL.revokeObjectURL(url),120000)}
export default function ReservationInternalDocuments({reservation,rooms=[],propertyId}){
 const[documents,setDocuments]=useState([]),[open,setOpen]=useState(false),[selected,setSelected]=useState(null),[mail,setMail]=useState(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(false),[error,setError]=useState("")
 const lock=useRef(false),requestId=useRef(null)
 async function load(){setLoading(true);setError("");try{const{data,error}=await supabase.rpc("hl_list_reservation_internal_x",{p_property_id:propertyId,p_reservation_id:Number(reservation.id)});if(error)throw error;setDocuments(Array.isArray(data)?data:[])}catch(e){setError(e.message||"No se pudieron cargar los comprobantes.")}finally{setLoading(false)}}
 function show(){setSelected(null);setOpen(true);void load()}
 async function issue(){if(lock.current)return;lock.current=true;setBusy(true);setError("");try{
   if(!await confirmPms("Se guardará un estado de cuenta con los importes actuales. No es una factura ni registra un cobro.",{title:"Emitir comprobante X",accept:"Emitir comprobante"}))return
   requestId.current=requestId.current||crypto.randomUUID()
   const{data,error}=await supabase.rpc("hl_issue_reservation_internal_x",{p_property_id:propertyId,p_reservation_id:Number(reservation.id),p_request_id:requestId.current});if(error)throw error
   requestId.current=null;setDocuments(rows=>[data,...rows.filter(row=>row.id!==data.id)]);setSelected(data);notifyPms("Comprobante X emitido.")
 }catch(e){setError(e.message||"No se pudo emitir el comprobante.")}finally{lock.current=false;setBusy(false)}}
 function whatsapp(doc){download(doc);window.open("https://web.whatsapp.com/","_blank","noopener,noreferrer");notifyPms("PDF descargado. Elegí el chat del huésped y adjuntá el archivo.")}
 useEffect(()=>{setDocuments([]);setSelected(null);setOpen(false);setMail(null);requestId.current=null},[reservation.id,propertyId])
 const snapshot=selected?.snapshot
 return <><button type="button" className={s.trigger} onClick={show}>Comprobantes X</button>
 {open?<PmsViewportDialog label="Comprobantes internos X" busy={busy||Boolean(mail)} onClose={()=>setOpen(false)}><section className={s.modal}>
 <header><div><small>RESERVA · COMPROBANTES INTERNOS</small><h2>Comprobantes X</h2></div><button type="button" onClick={()=>setOpen(false)} disabled={busy} aria-label="Cerrar">×</button></header>
 <p className={s.notice}>Estado de cuenta no fiscal. No válido como factura. No registra pagos ni afecta la facturación ARCA.</p>
 {error?<p role="alert" className={s.error}>{error}</p>:null}
 <div className={s.actions}><button type="button" className={s.primary} onClick={issue} disabled={busy||loading||["cancelada","fusionada"].includes(reservation.estado)}>{busy?"Emitiendo…":"＋ Emitir comprobante X"}</button><button type="button" onClick={load} disabled={busy||loading}>Actualizar</button></div>
 {loading?<p>Cargando comprobantes…</p>:documents.length?<div className={s.history}>{documents.map(doc=><button type="button" key={doc.id} aria-pressed={selected?.id===doc.id} onClick={()=>setSelected(doc)}><span><b>{internalXNumber(doc)}</b><small>{new Date(doc.issued_at).toLocaleString("es-AR")}</small></span><strong>{money(doc.snapshot.total,doc.snapshot.currency)}</strong></button>)}</div>:<p className={s.empty}>Todavía no hay comprobantes emitidos para esta reserva.</p>}
 {snapshot?<div className={s.preview}><h3>{internalXNumber(selected)} · {snapshot.guest}</h3><p>{snapshot.hotel} · Reserva {snapshot.reservation}</p><div className={s.lines}>{snapshot.lines.map((line,i)=><div key={i}><span>{line.description}</span><b>{money(line.total,snapshot.currency)}</b></div>)}</div><div className={s.totals}>{[["Base sin IVA",snapshot.subtotal],["IVA",snapshot.tax],["Total",snapshot.total],["Pagos registrados",snapshot.paid],["Pendiente",snapshot.pending],...(Number(snapshot.credit)>0?[["Saldo a favor",snapshot.credit]]:[])].map(([label,value])=><div key={label}><span>{label}</span><b>{money(value,snapshot.currency)}</b></div>)}</div>
 <footer className={s.actions}><button type="button" onClick={()=>download(selected)}>Descargar PDF</button><button type="button" onClick={()=>viewPdf(selected)}>Ver / imprimir</button><button type="button" onClick={()=>setMail(selected)} disabled={!reservation.email_huesped} title={!reservation.email_huesped?"Cargá el email del huésped primero":undefined}>Enviar por email</button><button type="button" onClick={()=>whatsapp(selected)}>WhatsApp Web</button></footer><small className={s.help}>WhatsApp descarga el PDF y abre Web; adjuntalo manualmente al chat correcto.</small></div>:null}
 </section></PmsViewportDialog>:null}
 {mail?<ReservationEmailDialog item={reservation} rooms={rooms} propertyId={propertyId} initialAttachment={internalXAttachment(mail)} initialSubject={"Comprobante "+internalXNumber(mail)+" · Reserva "+mail.snapshot.reservation} initialMessage={"Hola "+mail.snapshot.guest+",\n\nTe compartimos adjunto el estado de cuenta de tu reserva. Es un comprobante interno no fiscal.\n\nSaludos,\n"+mail.snapshot.hotel} onClose={()=>setMail(null)} onSent={message=>notifyPms(message)}/>:null}</>
}
