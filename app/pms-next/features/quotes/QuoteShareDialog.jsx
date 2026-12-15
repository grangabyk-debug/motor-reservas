"use client"
import{useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{normalizeQuoteWhatsApp,quoteWhatsAppDraft,quoteWhatsAppRecipient,quoteWhatsAppLink}from"./quoteLifecycle.mjs"
import s from"./quotes.module.css"
function emit(detail){window.dispatchEvent(new CustomEvent("hl:pms-toast",{detail}))}
export default function QuoteShareDialog({share,initialPhone,message,propertyId,onClose,onSent}){
 const [recipient,setRecipient]=useState(()=>quoteWhatsAppDraft(initialPhone)),[newNumber,setNewNumber]=useState(false),[shareError,setShareError]=useState(""),[saving,setSaving]=useState(false),sendingQuote=useRef(false)
 const digits=quoteWhatsAppRecipient(recipient.mode,recipient.number),savedDigits=normalizeQuoteWhatsApp(initialPhone)
 async function copyWhatsApp(){try{await navigator.clipboard.writeText(message);setShareError("");emit({title:"Presupuesto copiado",message:"Pegalo en cualquier conversación de WhatsApp."})}catch{setShareError("Seleccioná y copiá el texto del presupuesto manualmente.")}}
 async function openWhatsApp(chooseContact=false,useSaved=false){
 if(sendingQuote.current)return
 const desktop=!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
 const destination=useSaved?savedDigits:digits;if(!chooseContact&&!destination)return
 const url=quoteWhatsAppLink(chooseContact?"":"+"+destination,message,{desktop});if(!url)return
 const target=window.open("","hl-quote-whatsapp");if(!target){setShareError("El navegador bloqueó la ventana. Copiá el presupuesto y pegalo en WhatsApp.");return}
 try{target.opener=null;target.location.href=url}catch{target.close();setShareError("No se pudo abrir WhatsApp. Copiá el texto.");return}
 sendingQuote.current=true;setSaving(true);setShareError("")
 try{if(share.status==="draft"){const {error}=await supabase.rpc("hl_group_mark_quote_atomic",{p_property_id:propertyId,p_quote_id:share.id,p_status:"sent"});if(error)throw Error("WhatsApp se abrió, pero no se pudo registrar el inicio del envío.");onSent({...share,status:"sent"})}emit({title:"WhatsApp abierto",message:"Revisá el texto y pulsá Enviar en WhatsApp."})}catch(e){setShareError(e.message)}finally{sendingQuote.current=false;setSaving(false)}
 }
 return <div className={s.backdrop} onMouseDown={e=>e.target===e.currentTarget&&!saving&&onClose()}><div className={s.modal+" "+s.shareModal} role="dialog" aria-modal="true" aria-label="Compartir presupuesto por WhatsApp" onKeyDown={e=>{if(e.key==="Escape"&&!saving)onClose()}}>
 <button className={s.close} disabled={saving} onClick={onClose} aria-label="Cerrar">×</button><h2>Compartir por WhatsApp</h2>
 <p className={s.shareHint}>El mensaje está listo para enviar.</p>{savedDigits&&<div className={s.savedWhatsApp}><div><small>WhatsApp del huésped</small><strong>+{savedDigits}</strong></div><button type="button" className={s.primary} disabled={saving} onClick={()=>openWhatsApp(false,true)}>Enviar al huésped</button></div>}
 <details className={s.sharePreview}><summary>Ver mensaje del presupuesto</summary><label className={s.fullLabel}><span className={s.shareLabel}>Mensaje</span><textarea readOnly rows={8} value={message} onFocus={e=>e.target.select()}/></label></details>
 {newNumber&&<div className={s.shareNumber}><label className={s.fullLabel}>País<select value={recipient.mode} disabled={saving} onChange={e=>{setRecipient({mode:e.target.value,number:""});setShareError("")}}><option value="ar">Argentina (+54 9)</option><option value="international">Otro país / número internacional</option></select></label><label className={s.fullLabel}>Número de WhatsApp<div className={s.shareNumberInput}>{recipient.mode==="ar"&&<span aria-hidden="true">+54 9</span>}<input type="tel" inputMode="tel" value={recipient.number} disabled={saving} onChange={e=>{setRecipient(r=>({...r,number:e.target.value}));setShareError("")}} placeholder={recipient.mode==="ar"?"11 1234 5678":"+ código de país y número"}/></div></label><small className={s.shareHint}>{digits?"Abrir conversación con +"+digits:recipient.mode==="ar"?"Código de área y número, sin 0 ni 15.":"Incluí el código de país."}</small><button type="button" className={s.shareDirect} disabled={saving||!digits} onClick={()=>openWhatsApp(false)}>Abrir conversación</button></div>}
 {shareError&&<p role="alert" className={s.error}>{shareError}</p>}
 <footer className={s.shareActions}><button type="button" disabled={saving} onClick={copyWhatsApp}>Copiar mensaje</button><button type="button" disabled={saving} aria-expanded={newNumber} onClick={()=>{setNewNumber(v=>!v);setShareError("")}}>{newNumber?"Ocultar número":"Enviar a otro número"}</button><button type="button" disabled={saving} className={savedDigits?undefined:s.primary} onClick={()=>openWhatsApp(true)}>Elegir contacto</button></footer></div></div>
}
