"use client"
import {useEffect,useRef,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import PmsViewportDialog from "../../components/system/PmsViewportDialog"
import ReportSubscriptions from "./ReportSubscriptions"
import {localDay} from "./reportCenterModel.mjs"
import {copyRoles,loadCopy} from "./shiftCopy.mjs"
import {downloadCopy} from "./shiftPdf.mjs"
import {prettyDay} from "../reception/deskModel.mjs"
import s from "../reception/deskTools.module.css"

export default function ShiftTools({pid,hotel,role,zone,canOpenReports}){
 const [open,show]=useState(""),[includeNames,names]=useState(false),[busy,lock]=useState(false),[error,fail]=useState("")
 const live=useRef(false)
 useEffect(()=>{live.current=true;return()=>{live.current=false}},[])
 const day=localDay(new Date(),zone)
 function close(){if(!busy){show("");names(false);fail("")}}
 async function prepare(){
  if(busy)return
  lock(true);fail("")
  try{
   if(!navigator.onLine)throw Error()
   const copy=await loadCopy(supabase,{pid,role,zone,day,hotel,includeNames})
   if(!live.current)return
   if(!navigator.onLine)throw Error()
   downloadCopy(copy)
   show("");names(false)
  }catch{if(live.current)fail("No se pudo preparar la copia completa. Revisá la conexión y tus permisos antes de reintentar.")}
  finally{if(live.current)lock(false)}
 }
 if(!copyRoles.includes(role))return null
 return <>
  {!canOpenReports&&["reception","night_audit"].includes(role)&&<button type="button" onClick={()=>show("inbox")}>Bandeja de informes</button>}
  <button type="button" onClick={()=>show("pdf")}>Copia de turno</button>
  {open&&<PmsViewportDialog label={open==="pdf"?"Copia de turno":"Bandeja de informes"} busy={busy} width={open==="pdf"?540:820} onClose={close}>
   <div className={s.modal}><div className={s.root}>
    {open==="pdf"?<>
     <div className={s.hero}><span>{hotel} · {prettyDay(day)}</span><h2>Copia de turno</h2>
      <p>Guardá el PDF antes de un corte de internet. La copia refleja el estado del hotel al descargarla.</p></div>
     <div className={s.card}><b>Incluye todas las reservas vigentes de hoy, sin filtros</b>
      <p>Llegadas, salidas, huéspedes alojados, habitaciones y tareas de limpieza pendientes.</p>
      <label className={s.check}><input type="checkbox" checked={includeNames} disabled={busy} onChange={e=>names(e.target.checked)}/>Incluir nombres de titulares</label>
      <small>Sin teléfonos, documentos, notas ni importes. Guardá el archivo de uso interno en un dispositivo seguro.</small>
     </div>
     {error&&<p role="alert">{error}</p>}
     <div className={s.end}><button type="button" onClick={close} disabled={busy}>Cancelar</button>
      <button type="button" className={s.gold} disabled={busy} onClick={prepare}>{busy?"Preparando…":"Descargar PDF"}</button></div>
    </>:<><div className={s.end}><button type="button" onClick={close}>Cerrar</button></div>
     <ReportSubscriptions pid={pid} role={role} timeZone={zone}/></>}
   </div></div>
  </PmsViewportDialog>}
 </>
}
