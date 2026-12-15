"use client"
import{useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import s from"./folioLedger.module.css"
const categories=[["parking","Cochera"],["pet","Mascotas"],["service","Servicios"],["extra","Extras"],["fee","Cargos y tasas"]]
export default function FolioRules({reservation,folios,rules,onClose,onSaved}){
 const [draft,setDraft]=useState(rules||{}),[busy,setBusy]=useState(false),[error,setError]=useState("")
 const lock=useRef(false)
 const options=folios.filter(f=>f.status==="open"&&f.room_id==null&&f.payer_type==="guest"&&f.currency===reservation.moneda&&(f.payer_name?.trim()||reservation.nombre_huesped)===reservation.nombre_huesped)
 async function save(){if(lock.current)return;lock.current=true;setBusy(true);setError("");try{const r=await supabase.rpc("hl_folio_rules_v2",{p_reservation_id:Number(reservation.id),p_rules:draft});if(r.error)throw r.error;await onSaved?.();onClose()}catch(e){setError(e.message||"No se pudieron guardar las reglas.")}finally{lock.current=false;setBusy(false)}}
 return <div className={s.filterOverlay}><section className={s.filterDrawer} role="dialog" aria-modal="true" aria-label="Reglas de folios"><header><h3>Distribución automática</h3><button type="button" disabled={busy} onClick={onClose} aria-label="Cerrar">×</button></header><div className={s.managementFields}><p>Destino predeterminado de productos nuevos de esta reserva. No mueve cargos existentes ni cambia pagos. Los folios elegidos expresamente tienen prioridad.</p>{!options.length&&<p className={s.caption}>Creá primero un folio adicional abierto del mismo titular y moneda.</p>}{categories.map(([key,label])=><label key={key}>{label}<select value={draft[key]||""} disabled={busy} onChange={e=>setDraft(old=>{const next={...old};if(e.target.value)next[key]=e.target.value;else delete next[key];return next})}><option value="">Sin regla</option>{options.map(f=><option key={f.id} value={f.id}>{f.label}</option>)}</select></label>)}{error&&<p role="alert" className={s.error}>{error}</p>}</div><footer><button type="button" disabled={busy} onClick={onClose}>Cancelar</button><button type="button" className={s.primary} disabled={busy} onClick={save}>{busy?"Guardando…":"Guardar reglas"}</button></footer></section></div>
}
