"use client"
import {viewOf} from "../../../../lib/propertyPaths.mjs"
import{useEffect,useMemo,useState}from"react"
import{notifyPms}from"../../core/pmsFeedback.mjs"
import{confirmLeaveAsync}from"../../core/SaveChanges"
import useGuestsData from"./useGuestsData"
import GuestDirectory,{emptyGuestFilters}from"./GuestDirectory"
import GuestProfilePanel,{GuestDrawer}from"./GuestProfilePanel"
import GuestStatusCatalog from"./GuestStatusCatalog"
import GuestProfileEditor from"./GuestProfileEditor"
import{guestDirectoryRows}from"./guestDirectoryModel.mjs"
import{segmentById,segmentCounts}from"./guestCrm"
import s from"./guests.module.css"
import v from"./guestProfileV2.module.css"
import directoryStyles from"./guestDirectory.module.css"
const fmtDate=value=>{if(!value)return"—";const date=new Date(String(value).slice(0,10)+"T12:00:00");return Number.isNaN(date.getTime())?"—":new Intl.DateTimeFormat("es-AR",{day:"2-digit",month:"short",year:"numeric"}).format(date).replace(".","")}
const vipLabel=value=>({signature:"Signature",vip:"VIP",frequent:"Habitual"})[value]||"Estándar"
const spendLabel=values=>Object.entries(values||{}).map(([currency,value])=>currency+" "+new Intl.NumberFormat("es-AR",{minimumFractionDigits:2,maximumFractionDigits:2}).format(value)).join(" · ")||"—"
export default function GuestsWorkspace({propertyId,timeZone,role,crmEnabled=false,allowedViews=[],onNavigate,onNewReservation,focusGuest}){
 const data=useGuestsData(propertyId,timeZone)
 const[query,setQuery]=useState(""),[order,setOrder]=useState("name"),[segment,setSegment]=useState(""),[filters,setFilters]=useState({...emptyGuestFilters}),[selectedId,setSelectedId]=useState(null),[creating,setCreating]=useState(false),[busy,setBusy]=useState(false),[catalog,setCatalog]=useState(false)
 const canManage=["owner","manager"].includes(role)
 const canEdit=["owner","manager","reception","night_audit"].includes(role)
 const selected=data.guests.find(x=>String(x.id)===String(selectedId)||(x.aliases||[]).some(a=>String(a.id)===String(selectedId)))
 const counts=useMemo(()=>segmentCounts(data.guests),[data.guests])
 const allowedSegment=crmEnabled||["","new","repeat","loyal","upcoming"].includes(segment)?segment:""
 const rows=useMemo(()=>guestDirectoryRows(data.guests,query,segmentById(allowedSegment),order,filters),[data.guests,query,allowedSegment,order,filters])
 useEffect(()=>{if(focusGuest?.id){setCreating(false);setSelectedId(focusGuest.id)}},[focusGuest])
 // Initial deep links are resolved only against the scoped directory.
 useEffect(()=>{if(typeof window!=="undefined"){const url=new URL(location.href);if(viewOf(url)==="guests")setSelectedId(url.searchParams.get("guest_profile"))}},[propertyId])
 function setUrl(id){if(typeof window==="undefined")return;const url=new URL(location.href);if(viewOf(url)!=="guests")return;if(id)url.searchParams.set("guest_profile",id);else url.searchParams.delete("guest_profile");history.replaceState(history.state,"",url)}
 function open(item){setCreating(false);setCatalog(false);setSelectedId(item.id);setUrl(item.id)}
 function close(){setSelectedId(null);setUrl(null)}
 async function closeCreate(){if(!busy&&await confirmLeaveAsync("guests",()=>{}))setCreating(false)}
 async function create(patch){setBusy(true);try{const saved=await data.createGuest(patch);notifyPms("Huésped creado.");open(saved)}finally{setBusy(false)}}
 async function update(id,patch,expected){try{await data.updateGuest(id,patch,expected);notifyPms("Perfil actualizado.")}catch(err){notifyPms(err?.message||"No se pudo actualizar el perfil.",{tone:"error"});throw err}}
 async function merge(primary,duplicate){try{await data.mergeGuests(primary,duplicate);notifyPms("Perfiles unificados. El historial se conservó.");open(primary)}catch(e){notifyPms(e.message||"No se pudo unificar.",{tone:"error"});throw e}}
 async function saveStatus(draft,existing){const saved=await data.saveStatus(draft,existing);notifyPms("Estado guardado.");return saved}
 async function openReservation(id){if(await onNavigate?.("reservations",{reservationId:id})!==false)close()}
 async function newReservation(guest){if(await onNewReservation?.(guest)!==false)close()}
 return <section className={s.page+" "+directoryStyles.page}>
  <GuestDirectory rows={rows} guests={data.guests} loading={data.loading} error={data.error} query={query} setQuery={setQuery} order={order} setOrder={setOrder} segment={allowedSegment} setSegment={setSegment} counts={counts} filters={filters} setFilters={setFilters} onNew={()=>setCreating(true)} onOpen={open} onRefresh={data.load} fmtDate={fmtDate} vipLabel={vipLabel} spendLabel={spendLabel} canEdit={canEdit} crmEnabled={crmEnabled} statuses={data.statuses} onStatuses={canManage?()=>{close();setCreating(false);setCatalog(true)}:null}/>
  {selected&&<GuestProfilePanel key={selected.id} propertyId={propertyId} onMessages={crmEnabled&&allowedViews.includes("messages")?async()=>{if(await onNavigate?.("messages")!==false)close()}:null} guest={selected} guests={data.guests} fmtDate={fmtDate} vipLabel={vipLabel} spendLabel={spendLabel} canEdit={canEdit} crmEnabled={crmEnabled} statuses={data.statuses} onMerge={canManage?merge:null} onSave={update} onClose={close} onOpen={open} onReservation={allowedViews.includes("reservations")?openReservation:null} onNewReservation={canEdit&&allowedViews.includes("planning")&&selected.status!=="restricted"?newReservation:null}/>}
  {creating&&<GuestDrawer label="Nuevo huésped" busy={busy} onClose={closeCreate}><div className={v.shell} style={{gridTemplateRows:"auto minmax(0,1fr)"}}><header className={v.head}><div className={v.identity}><h2>Agregar huésped</h2><p>Creá un perfil sin generar una reserva.</p></div><button onClick={closeCreate} aria-label="Cerrar" disabled={busy}>×</button></header><main className={v.body}><section className={v.section}><GuestProfileEditor profiles={data.guests} statuses={data.statuses} onSave={create} onCancel={()=>setCreating(false)} onExisting={open}/></section></main></div></GuestDrawer>}
  {catalog&&<GuestStatusCatalog statuses={data.statuses} onSave={saveStatus} onClose={()=>setCatalog(false)}/>}
  {!data.loading&&!data.error&&selectedId&&!selected&&<p role="status">Este perfil ya no está disponible en esta propiedad. <button onClick={close}>Cerrar</button></p>}
 </section>
}
