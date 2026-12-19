"use client"
import{useLayoutEffect,useRef,useState}from"react"
import{confirmLeaveAsync}from"../../core/SaveChanges"
import GuestMergeReview from"./GuestMergeReview"
import GuestInteractions from"./GuestInteractions"
import GuestDirectory from"./GuestDirectory"
import CustomAnswers from "../reception/CustomAnswers"
import GuestProfileEditor from"./GuestProfileEditor"
import{guestDuplicateCandidates,guestStatusLabel}from"./guestDirectoryModel.mjs"
import{marketingState,loyaltySuggestion}from"./guestCrm"
import s from"./guestProfileV2.module.css"

export function GuestDrawer({label,onClose,busy=false,expanded=false,children}){
 const ref=useRef(null)
 useLayoutEffect(()=>{const dialog=ref.current,previous=document.activeElement;if(dialog&&!dialog.open)dialog.showModal();return()=>{if(dialog?.open)dialog.close();if(previous?.isConnected)previous.focus?.({preventScroll:true})}},[])
 return <dialog ref={ref} aria-label={label} className={s.drawer} data-expanded={expanded} onCancel={e=>{e.preventDefault();if(!busy)onClose()}} onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)onClose()}}>{children}</dialog>
}
const initials=name=>String(name||"H").trim().split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase()
function Data({rows}){return <dl className={s.details}>{rows.map(([label,val])=><div key={label}><dt>{label}</dt><dd>{val||"—"}</dd></div>)}</dl>}
export default function GuestProfilePanel({propertyId,guest,guests,fmtDate,vipLabel,spendLabel,canEdit,crmEnabled,onSave,onClose,onReservation,onNewReservation,onOpen,onMessages,statuses=[],onMerge}){
 const[tab,setTab]=useState("summary"),[editing,setEditing]=useState(false),[expanded,setExpanded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[mergeCandidate,setMergeCandidate]=useState(null)
 const customStatus=statuses.find(x=>x.id===guest.custom_status_id)
 const marketing=marketingState(guest),suggestion=crmEnabled?loyaltySuggestion(guest):null
 const candidates=guestDuplicateCandidates(guest,guests),next=guest.history?.find(x=>x.stayKind==="upcoming"&&String(x.fecha_entrada).slice(0,10)===guest.nextStay)
 const leave=async(fn)=>{if(!busy&&await confirmLeaveAsync("guests",()=>{})){setEditing(false);setMergeCandidate(null);fn()}}
 async function save(patch,expected){setBusy(true);try{await onSave(guest.id,patch,expected);setEditing(false)}finally{setBusy(false)}}
 async function consent(channel,enabled){
  if(busy||!canEdit)return
  setBusy(true);setError("")
  try{const current=guest.preferences?.marketing||{};const patch={preferences:{...(guest.preferences||{}),marketing:{...current,[channel]:enabled,updated_at:new Date().toISOString(),source:"pms_explicit"}}};await onSave(guest.id,patch,guest.updated_at)}catch(e){setError(e.message||"No se pudo guardar el consentimiento.")}finally{setBusy(false)}
 }
 async function merge(primary,duplicate){
  if(!onMerge||busy)return
  setBusy(true);try{await onMerge(primary,duplicate);setMergeCandidate(null)}finally{setBusy(false)}
 }
 const tabs=[["summary","Resumen"],["details","Datos"],["stays","Estadías"],["notes","Notas"],["consent","Consentimiento"],["duplicates","Coincidencias"],...(crmEnabled&&onMessages?[["interactions","Interacciones"]]:[])]
 return <GuestDrawer label={"Perfil de "+guest.full_name} onClose={()=>leave(onClose)} busy={busy} expanded={expanded}>
  <div className={s.shell}>
   <header className={s.head}><span className={s.avatar}>{initials(guest.full_name)}</span><div className={s.identity}><h2>{guest.full_name}</h2><p>{vipLabel(guest.vip_level)} · {guestStatusLabel(guest.status)}{customStatus?" · "+customStatus.name:""} · {guest.country||guest.nationality||"Sin país"}</p></div><button title={expanded?"Reducir ficha":"Ampliar ficha"} aria-label={expanded?"Reducir ficha":"Ampliar ficha"} onClick={()=>setExpanded(v=>!v)}>{expanded?"↘":"↗"}</button><button aria-label="Cerrar perfil" onClick={()=>leave(onClose)} disabled={busy}>×</button></header>
   <div className={s.metrics}><div><small>Estadías iniciadas</small><b>{guest.stays||0}</b></div><div><small>Noches finalizadas</small><b>{guest.nights||0}</b></div><div><small>Última salida</small><b>{fmtDate(guest.lastStay)}</b></div><div><small>Valor finalizado · titular</small><b>{spendLabel(guest.spentByCurrency)}</b></div></div>
   <nav data-hl-tabs="compact" className={s.tabs} aria-label="Secciones del perfil">{tabs.map(([id,label])=><button key={id} aria-pressed={tab===id} disabled={busy} onClick={()=>leave(()=>setTab(id))}>{label}{id==="duplicates"&&candidates.length?" ("+candidates.length+")":""}</button>)}</nav>
   <main className={s.body}>
    {error&&<p role="alert" className={s.error}>{error}</p>}
    {guest.status==="restricted"&&<div role="status" className={s.notice}><b>Huésped restringido</b><p>Revisá las notas y las condiciones internas antes de iniciar una nueva reserva. El estado no bloquea ventas externas.</p></div>}
    {tab==="summary"&&<>
      <section className={s.section}><div className={s.sectionHead}><h3>Contacto</h3><button onClick={()=>setTab("details")}>Ver datos</button></div><Data rows={[["Email",guest.email],["Teléfono",guest.phone],["Idioma",guest.language],["País",guest.country]]}/></section>
      <section className={s.section}><div className={s.sectionHead}><h3>Próxima reserva</h3>{onNewReservation&&<button className={s.primary} onClick={()=>onNewReservation(guest)}>+ Nueva reserva</button>}</div>{next?<><b>{fmtDate(next.fecha_entrada)} – {fmtDate(next.fecha_salida)}</b><p>{next.roomLabel} · {next.canal_reserva||"Sin canal"}</p>{onReservation&&<button onClick={()=>onReservation(next.id)}>Abrir reserva {next.numero_reserva||"#"+next.id}</button>}</>:<p>Sin próxima estadía registrada.</p>}</section>
      <section className={s.section}><h3>Historial y reconocimiento</h3><Data rows={[["Primera estadía iniciada",fmtDate(guest.firstStay)],["Estadías finalizadas",String(guest.completed||0)],["Cancelaciones",String(guest.cancellations||0)],["No show",String(guest.noShows||0)],["Canal habitual",guest.dominantChannel]]}/>{crmEnabled&&suggestion&&<p>{suggestion.label}: {suggestion.detail}</p>}<small>El valor de reservas finalizadas no representa pagos verificados. Se informa por moneda.</small></section>
      <section className={s.section}><div className={s.sectionHead}><h3>Preferencias y notas</h3><button onClick={()=>setTab("notes")}>Ver notas</button></div><p className={s.note}>{guest.notes||"Sin notas."}</p><div className={s.tags}>{(guest.tags||[]).map(t=><span key={t}>{t}</span>)}</div></section>
    </>}
    {tab==="details"&&<section className={s.section}><div className={s.sectionHead}><h3>Datos personales</h3>{canEdit&&!editing&&<button className={s.primary} onClick={()=>leave(()=>setEditing(true))}>Editar</button>}</div>{editing?<GuestProfileEditor key={guest.id} profile={guest} profiles={guests} statuses={statuses} onSave={save} onCancel={()=>setEditing(false)}/>:<Data rows={[["Nombre",guest.full_name],["Email",guest.email],["Teléfono",guest.phone],["Documento",[guest.document_type,guest.document_number].filter(Boolean).join(" ")],["Nacimiento",fmtDate(guest.birth_date)],["País",guest.country],["Nacionalidad",guest.nationality],["Idioma",guest.language],["Dirección",[guest.address,guest.city,guest.province,guest.postal_code].filter(Boolean).join(", ")],["Ocupación",guest.occupation],["Estado interno",guestStatusLabel(guest.status)],["Estado personalizado",customStatus?customStatus.name+(!customStatus.active?" (inactivo)":""):"—"],["Nivel",vipLabel(guest.vip_level)]]}/>}</section>}
    {tab==="details"&&!editing&&<CustomAnswers pid={propertyId} scope="guest" record={guest.id} canEdit={canEdit}/>}
    {tab==="stays"&&<section className={s.section}><div className={s.sectionHead}><h3>Reservas vinculadas ({guest.history?.length||0})</h3>{onNewReservation&&<button className={s.primary} onClick={()=>onNewReservation(guest)}>+ Nueva reserva</button>}</div><GuestDirectory.History rows={guest.history||[]} fmtDate={fmtDate} onReservation={onReservation}/></section>}
    {tab==="notes"&&<section className={s.section}><div className={s.sectionHead}><h3>Notas del perfil</h3>{canEdit&&<button onClick={()=>{setTab("details");setEditing(true)}}>Editar notas</button>}</div><p className={s.note}>{guest.notes||"Todavía no hay notas generales."}</p><div className={s.tags}>{(guest.tags||[]).map(t=><span key={t}>{t}</span>)}</div><h3>Notas de reservas</h3>{(guest.history||[]).filter(x=>x.notas).map(x=><article key={x.id} className={s.noteItem}><b>Reserva {x.numero_reserva||"#"+x.id} · {fmtDate(x.fecha_entrada)}</b><p className={s.note}>{x.notas}</p>{onReservation&&<button onClick={()=>onReservation(x.id)}>Abrir reserva</button>}</article>)}{!(guest.history||[]).some(x=>x.notas)&&<p>Sin notas de reservas vinculadas.</p>}</section>}
    {tab==="consent"&&<section className={s.section}><h3>Autorización comercial por canal</h3><p>Marcá una autorización sólo después de recibir consentimiento explícito del huésped. No se presupone por reservar ni por tener datos de contacto.</p>{[["email","Correo electrónico",guest.email,marketing.email,marketing.emailBlocked],["whatsapp","WhatsApp",guest.phone,marketing.whatsapp,marketing.whatsappBlocked]].map(([channel,label,contact,value,blocked])=><label className={s.consent} key={channel}><span><b>{label}</b><small>{blocked?"Excluido":!contact?"Sin contacto":value?"Autorizado":"No autorizado"}</small></span><input type="checkbox" checked={Boolean(value)} disabled={!canEdit||busy||(!contact||blocked)&&!value} onChange={e=>consent(channel,e.target.checked)}/></label>)}<p className={s.muted}>Última actualización: {fmtDate(marketing.updated_at)}. No se envían campañas desde esta ficha.</p></section>}
    {tab==="interactions"&&crmEnabled&&onMessages&&<GuestInteractions propertyId={propertyId} guestId={guest.id} aliases={guest.aliases||[]} fmtDate={fmtDate} onMessages={onMessages}/>}
    {tab==="duplicates"&&<section className={s.section}><h3>Posibles perfiles duplicados</h3><p>Coincidencias exactas de contacto o identidad, únicamente dentro de esta propiedad. Revisá los perfiles antes de decidir si corresponden a una misma persona.</p>{candidates.map(x=><div key={x.profile.id} className={s.match}><div><b>{x.profile.full_name}</b><small>{x.signals.join(" · ")}</small></div><div className={s.mergeActions}><button onClick={()=>onOpen(x.profile)} disabled={busy}>Ver perfil</button>{onMerge&&<button disabled={busy} onClick={()=>setMergeCandidate(x.profile)}>Revisar unificación</button>}</div></div>)}{!candidates.length&&<p>No encontramos coincidencias exactas.</p>}{mergeCandidate&&<GuestMergeReview key={mergeCandidate.id} guest={guest} candidate={mergeCandidate} fmtDate={fmtDate} busy={busy} onMerge={merge} onCancel={()=>setMergeCandidate(null)}/>} {!!guest.aliases?.length&&<><h3>Perfiles unificados ({guest.aliases.length})</h3>{guest.aliases.map(a=><div key={a.id} className={s.match}><div><b>{a.full_name}</b><small>{a.email||a.phone||"Perfil archivado"}</small></div><small>Historial conservado</small></div>)}</>}<p className={s.muted}>No se combinan ni eliminan registros automáticamente.</p></section>}
   </main>
  </div>
 </GuestDrawer>
}
