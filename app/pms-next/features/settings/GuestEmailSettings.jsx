"use client"
import{notifyPms}from"../../core/pmsFeedback.mjs"
import{SaveChanges,usePendingChanges}from"../../core/SaveChanges"
import{changed}from"../../core/editState.mjs"
import{useMemo,useState}from"react"
import {timing} from "./emailAgenda.mjs"
import EmailActivity from "./EmailActivity"
import GuestEmailUsage from"./GuestEmailUsage"
import{GUEST_EMAIL_TYPES,GUEST_EMAIL_FIELDS,normalizeGuestEmails,renderGuestEmail}from"../../core/guestEmails.mjs"
import{supabase}from"../../../../lib/supabase"
import{previewHotelIdentity,hotelLogoUrl}from"../../../../lib/transactionalEmail/hotelIdentity.mjs"
import{resolveGuestContact,contactActions,contactLines}from"../../../../lib/transactionalEmail/guestContact.mjs"
import{EMAIL_LOGO_URL}from"../../../../lib/transactionalEmail/brand.mjs"
import s from"./guestEmailSettings.module.css"
const messageOrder=["pending","confirmation","modified","payment","cancelled","arrival","thanks"]
const example={guest:"María Pérez",reservation:"HL-EJEMPLO",arrival:"15/12/2026",departure:"17/12/2026",total:"$ 140.000,00",conditions:"Cancelación: consultá las condiciones de tu reserva.",checkin:"14:00"}
export default function GuestEmailSettings({timeZone,onReservation,propertyId,propertyName,propertyCity,engine,canEdit,value,onSave}){
 const [tab,show]=useState("messages")
 const[draft,setDraft]=useState(()=>normalizeGuestEmails(value)),[selected,setSelected]=useState("confirmation"),[saving,setSaving]=useState(false),[error,setError]=useState("")
 const [baseline,setBaseline]=useState(()=>normalizeGuestEmails(value));const dirty=canEdit&&changed(draft,baseline);const clearDirty=usePendingChanges("settings",dirty);
 const preview=useMemo(()=>renderGuestEmail(selected,draft,{...example,hotel:propertyName}),[selected,draft,propertyName])
 const [confirming,setConfirming]=useState(false);const identity=previewHotelIdentity(propertyId,propertyName,draft.identity);const logo=hotelLogoUrl(propertyId,engine)||EMAIL_LOGO_URL;
 const contact=resolveGuestContact({settings:{guest_emails:draft},engine,city:propertyCity,replyTo:identity.replyTo});const editContact=values=>setDraft(d=>({...d,contact:{...d.contact,...values}}));
 const editIdentity=values=>setDraft(d=>({...d,identity:{...d.identity,...values}}));
 async function confirmMailbox(){if(confirming||!canEdit)return;setConfirming(true);setError("");try{const{data}=await supabase.auth.getSession();const r=await fetch("/api/hotel/email-identity",{method:"POST",headers:{Authorization:"Bearer "+(data.session?.access_token||""),"Content-Type":"application/json"},body:JSON.stringify({property_id:propertyId})});const j=await r.json();if(!r.ok)throw Error(j.error);editIdentity({reply_to:j.reply_to,proof:j.proof});notifyPms("Correo de tu cuenta confirmado. Guardá para aplicar.")}catch(e){setError(e.message||"No se pudo confirmar el correo.")}finally{setConfirming(false)}}
 const patch=values=>setDraft(d=>({...d,...values}))
 const schedule=values=>setDraft(d=>({...d,schedule:{...d.schedule,...values}}))
 const count=GUEST_EMAIL_TYPES.filter(t=>draft.templates[t.id].enabled).length
 const agendaSettings=useMemo(()=>baseline.schedule.enabled?baseline:{...draft,schedule:{...draft.schedule,enabled:false}},[baseline,draft])
 const current=GUEST_EMAIL_TYPES.find(t=>t.id===selected)
 const edit=(id,values)=>setDraft(d=>({...d,templates:{...d.templates,[id]:{...d.templates[id],...values}}}))
 async function save(e){e.preventDefault();if(!canEdit||saving||!dirty)return;setSaving(true);setError("");try{const next=normalizeGuestEmails(draft);
 if(!draft.schedule.arrivalTime||!draft.schedule.thanksTime){show("messages");setSelected(!draft.schedule.arrivalTime?"arrival":"thanks");throw Error("Elegí la hora del aviso.")}
 if(next.schedule.enabled&&!count)throw Error("Elegí al menos una plantilla para activar la agenda.")
 if(next.schedule.arrivalDays>1&&next.templates.arrival.enabled&&/mañana/i.test(next.templates.arrival.subject+" "+next.templates.arrival.body)){
  show("messages");setSelected("arrival");throw Error("El aviso de llegada menciona mañana. Cambiá el texto o programalo un día antes del ingreso.")
 }
 if(next.identity.mode&&(!next.identity.proof||!next.identity.reply_to))throw Error("Confirmá el correo de respuesta antes de guardar.");for(const key of ["email","phone","whatsapp"])if(String(draft.contact?.[key]||"").trim()&&!next.contact[key])throw Error(key==="whatsapp"?"Ingresá el WhatsApp con código de país, por ejemplo +54 9 11 1234 5678.":"Revisá el "+(key==="email"?"correo de contacto":"teléfono")+".");if(draft.review_url&&!next.review_url)throw Error("Ingresá un enlace HTTPS válido para las reseñas.");await onSave(next);setDraft(next);setBaseline(next);clearDirty();notifyPms("Preferencias guardadas. No se envió ningún correo.")}catch(err){notifyPms(err?.message||"No pudimos guardar las preferencias.",{tone:"error"});setError(err?.message||"No pudimos guardar las preferencias.")}finally{setSaving(false)}}
 return <section className={s.wrap}>
  <form onSubmit={save} className={s.stack}>
  <header className={s.head}>
   <div><h2>Correos a huéspedes</h2><p>Prepará los mensajes de cada etapa de la estadía.</p></div>
   {canEdit&&<SaveChanges className={s.primary} type="submit" dirty={dirty} busy={saving} label="Guardar cambios"/>}
  </header>
  <nav className={s.tabs} aria-label="Correos a huéspedes">
   {[["messages","Automatizaciones"],["agenda","Agenda"],["history","Historial"],["identity","Identidad y contacto"]].map(([id,title])=><button key={id} type="button" onClick={()=>show(id)} aria-pressed={tab===id}>{title}</button>)}
  </nav>
  {error&&<p role="alert" className={s.error}>{error}</p>}
   {tab==="messages"&&<>
    <div className={s.notice}>
     <div><b>Agenda interna</b> <small>{count} de {GUEST_EMAIL_TYPES.length} plantillas seleccionadas</small>
      <p>Organizá los avisos por fecha y por cambios en las reservas. Los envíos automáticos están desactivados.</p>
     </div>
     <label className={s.switchLabel}><input type="checkbox" role="switch" aria-label="Activar agenda interna" checked={draft.schedule.enabled} onChange={e=>schedule({enabled:e.target.checked})} disabled={!canEdit}/>{draft.schedule.enabled?"Activa":"Pausada"}</label>
    </div>
    <div className={s.layout}>
     <section className={s.list}>
      <h3>Mensajes</h3>
      {messageOrder.map(id=>{
       const t=GUEST_EMAIL_TYPES.find(item=>item.id===id)
       return <div key={id} className={s.type} data-selected={selected===id}>
        <button type="button" aria-pressed={selected===id} onClick={()=>setSelected(id)}><b>{t.title}</b><small>{timing(t,draft.schedule)}</small></button>
        <label className={s.switchLabel}><input aria-label={"Incluir "+t.title} role="switch" type="checkbox" disabled={!canEdit} checked={draft.templates[id].enabled} onChange={e=>edit(id,{enabled:e.target.checked})}/></label>
       </div>
      })}
     </section>
     <div className={s.stack}>
      <div className={s.mobilePicker}>
       <label>Mensaje<select value={selected} onChange={e=>setSelected(e.target.value)}>{messageOrder.map(id=><option key={id} value={id}>{GUEST_EMAIL_TYPES.find(t=>t.id===id).title}</option>)}</select></label>
       <label className={s.switchLabel}><input role="switch" type="checkbox" disabled={!canEdit} checked={draft.templates[selected].enabled} onChange={e=>edit(selected,{enabled:e.target.checked})}/>Incluir en la agenda</label>
      </div>
      <section className={s.card}>
       <h3>{current.title}</h3>
       {["arrival","thanks"].includes(selected)?<div className={s.schedule}>
        <label>{selected==="arrival"?"Días antes del ingreso":"Días después de la salida"}
         <select disabled={!canEdit} value={draft.schedule[selected+"Days"]} onChange={e=>schedule({[selected+"Days"]:Number(e.target.value)})}>{Array.from({length:30},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select>
        </label>
        <label>Hora del hotel<input type="time" required disabled={!canEdit} value={draft.schedule[selected+"Time"]} onChange={e=>schedule({[selected+"Time"]:e.target.value})}/></label>
       </div>:<small>{current.timing}{selected==="confirmation"?" · Se excluyen las confirmaciones del motor web.":""}</small>}
       <label>Asunto<input disabled={!canEdit} maxLength={180} value={draft.templates[selected].subject} onChange={e=>edit(selected,{subject:e.target.value})}/></label><label>Mensaje<textarea disabled={!canEdit} rows={10} maxLength={2500} value={draft.templates[selected].body} onChange={e=>edit(selected,{body:e.target.value})}/></label><details><summary>Datos automáticos disponibles</summary><div className={s.tokens}>{GUEST_EMAIL_FIELDS.map(k=><button type="button" key={k} disabled={!canEdit} onClick={()=>edit(selected,{body:draft.templates[selected].body+" {{"+k+"}}"})}>{"{{"+k+"}}"}</button>)}</div></details>{canEdit&&<button type="button" onClick={()=>{const t=GUEST_EMAIL_TYPES.find(x=>x.id===selected);edit(selected,{subject:t.subject,body:t.body})}}>Restablecer mensaje original</button>}
      </section>
      <details className={s.disclosure}><summary>Vista previa del correo</summary><section className={s.card}><small>Datos ficticios · no se enviará este mensaje</small><div className={s.preview}><small>De: {identity.name} · {identity.address}</small><small>Responder a: {identity.replyTo||"Pendiente de confirmar"}</small><div className={s.mailHeader} style={{background:identity.color}}><img src={logo} width={80} height={80} alt="Logo"/><b style={{color:"#fff",background:"#19283e",padding:"4px 8px",borderRadius:6}}>{identity.name}</b></div><h4>{preview.subject}</h4><div className={s.body}>{preview.text}</div>{contactLines(contact).length>0&&<div className={s.contactPreview}><b>¿Necesitás contactarnos?</b>{contactLines(contact).map(line=><span key={line}>{line}</span>)}<div>{contactActions(contact).map(action=><span key={action.label} className={s.contactButton} data-primary={action.primary}>{action.label}</span>)}</div></div>}</div></section></details>
     </div>
    </div>
   </>}
   {tab==="identity"&&<div className={s.layout}><div className={s.stack}><section className={s.card}><h3>Identidad de tus correos</h3><small>Elegí cómo te verán tus huéspedes. No necesitás configurar SMTP ni compartir contraseñas.</small><fieldset className={s.identityOptions}><legend>Dirección de envío</legend>{[["personal","Dirección propia de tu hotel","Una dirección exclusiva bajo nuestro dominio."],["shared","Usar mi correo habitual","Enviamos desde Habitación Llena y las respuestas van a tu cuenta confirmada."]].map(([mode,title,desc])=><label key={mode} className={s.choice}><input type="radio" name="mail-mode" disabled={!canEdit} checked={draft.identity.mode===mode} onChange={()=>editIdentity({mode,label:draft.identity.label||propertyName})}/><span><b>{title}</b><small>{desc}</small></span></label>)}</fieldset>{draft.identity.mode==="personal"&&<label>Nombre corto de la dirección<input disabled={!canEdit} maxLength={60} value={draft.identity.label} onChange={e=>editIdentity({label:e.target.value})} placeholder={propertyName}/><small>Incluye un identificador único para evitar duplicados.</small></label>}<label>Correo de respuesta<input readOnly value={draft.identity.reply_to} placeholder="Confirmá tu cuenta de gestión"/></label>{canEdit&&<button type="button" disabled={confirming} onClick={confirmMailbox}>{confirming?"Confirmando…":"Usar el correo confirmado de mi cuenta"}</button>}<small>Para usar otra casilla, ingresá con una cuenta de gestión de ese alojamiento que tenga ese correo confirmado. La dirección de envío no es una bandeja de entrada.</small><label>Color del encabezado<input type="color" disabled={!canEdit} value={draft.identity.color} onChange={e=>editIdentity({color:e.target.value})}/></label><small>Logo de 80 × 80: usamos el logo publicado del motor de reservas, si existe; si no, el de Habitación Llena.</small></section><GuestEmailUsage propertyId={propertyId}/></div><section className={s.card}><h3>Contacto del alojamiento</h3><small>Estos datos se muestran al pie de los correos. Si dejás el email o el teléfono vacío, usamos los datos públicos del motor de reservas.</small><label>Email de contacto<input type="email" disabled={!canEdit} maxLength={254} value={draft.contact.email} onChange={e=>editContact({email:e.target.value})} placeholder={engine?.contact_email||identity.replyTo||"reservas@tuhotel.com"}/></label><label>Teléfono<input type="tel" disabled={!canEdit} maxLength={70} value={draft.contact.phone} onChange={e=>editContact({phone:e.target.value})} placeholder={engine?.contact_phone||"+54 11 1234 5678"}/></label><label>WhatsApp (opcional)<input type="tel" disabled={!canEdit} maxLength={70} value={draft.contact.whatsapp} onChange={e=>editContact({whatsapp:e.target.value})} placeholder="+54 9 11 1234 5678"/></label><label>Dirección<input disabled={!canEdit} value={draft.address} maxLength={300} onChange={e=>patch({address:e.target.value})}/></label><label>Horario de check-in<input disabled={!canEdit} value={draft.checkin} maxLength={60} onChange={e=>patch({checkin:e.target.value})} placeholder="Ej. Desde las 14:00"/></label><label>Enlace de reseñas (opcional)<input disabled={!canEdit} type="url" value={draft.review_url} onChange={e=>patch({review_url:e.target.value})} placeholder="https://…"/></label></section></div>}
  </form>
  {(tab==="agenda"||tab==="history")&&<>
   {tab==="agenda"&&dirty&&<p>Hay cambios sin guardar. {baseline.schedule.enabled?"La agenda usa las preferencias guardadas.":"La simulación usa las preferencias en edición."}</p>}
   <EmailActivity key={tab} history={tab==="history"} propertyId={propertyId} name={propertyName}
    settings={agendaSettings}
    timeZone={timeZone} onReservation={onReservation}/>
  </>}
 </section>
}
