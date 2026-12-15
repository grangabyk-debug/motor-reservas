"use client"
import{useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{normalizeQuoteWhatsApp,quoteWhatsAppLink}from"./quoteLifecycle.mjs"
import s from"./quotes.module.css"
function emit(detail){window.dispatchEvent(new CustomEvent("hl:pms-toast",{detail}))}
export default function QuoteShareDialog({share,initialPhone,message,propertyId,onClose,onSent}){
 const [sharePhone,setSharePhone]=useState(normalizeQuoteWhatsApp(initialPhone)?"+"+normalizeQuoteWhatsApp(initialPhone):initialPhone||""),[shareError,setShareError]=useState(""),[saving,setSaving]=useState(false),sendingQuote=useRef(false);
 async function copyWhatsApp(){try{await navigator.clipboard.writeText(message);setShareError("");emit({title:"Presupuesto copiado",message:"Pegalo en cualquier conversación de WhatsApp."})}catch{setShareError("Seleccioná y copiá el texto del presupuesto manualmente.")}}
 async function openWhatsApp(chooseContact=false){
 if(sendingQuote.current)return;const desktop=!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent),phone=chooseContact?"":sharePhone.trim();
 if(!chooseContact&&!normalizeQuoteWhatsApp(phone)){setShareError("Ingresá el número completo con código de país, por ejemplo +54 9 11 1234 5678, o elegí un contacto en WhatsApp.");return}
 const url=quoteWhatsAppLink(phone,message,{desktop});if(!url){setShareError("Revisá el número de WhatsApp.");return}
 const target=window.open("","hl-quote-whatsapp");if(!target){setShareError("El navegador bloqueó la ventana. Copiá el presupuesto y pegalo en WhatsApp.");return}
 try{target.opener=null;target.location.href=url}catch{target.close();setShareError("No se pudo abrir WhatsApp. Copiá el texto.");return}
 sendingQuote.current=true;setSaving(true);setShareError("");try{if(share.status==="draft"){const {error}=await supabase.rpc("hl_group_mark_quote_atomic",{p_property_id:propertyId,p_quote_id:share.id,p_status:"sent"});if(error)throw Error("WhatsApp se abrió, pero no se pudo registrar el inicio del envío.");onSent({...share,status:"sent"})}emit({title:"WhatsApp abierto",message:"Revisá el texto y pulsá Enviar en WhatsApp."})}catch(e){setShareError(e.message)}finally{sendingQuote.current=false;setSaving(false)}
 }
 return <div className={s.backdrop} onMouseDown={e=>e.target===e.currentTarget&&!saving&&onClose()}><div className={s.modal} role="dialog" aria-modal="true" aria-label="Compartir presupuesto por WhatsApp"><button className={s.close} disabled={saving} onClick={()=>onClose()} aria-label="Cerrar">×</button><h2>Compartir por WhatsApp</h2><label className={s.fullLabel}>Número de WhatsApp<input type="tel" value={sharePhone} disabled={saving} onChange={e=>setSharePhone(e.target.value)} placeholder="+54 9 11 1234 5678"/></label><label className={s.fullLabel}>Mensaje<textarea readOnly rows={9} value={message} onFocus={e=>e.target.select()}/></label>{shareError&&<p role="alert" className={s.error}>{shareError}</p>}<footer><button disabled={saving} onClick={copyWhatsApp}>Copiar presupuesto</button><button disabled={saving} onClick={()=>openWhatsApp(true)}>Elegir contacto</button><button disabled={saving} className={s.primary} onClick={()=>openWhatsApp(false)}>Abrir WhatsApp</button></footer></div></div>
}
