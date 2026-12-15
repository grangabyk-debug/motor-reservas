"use client"
import{useState}from"react"
import s from"./folioLedger.module.css"
export const initialFolioFilter={kind:"all",start:"",end:"",query:"",guestRoom:"",status:"all",audit:false}
export const groupOptions=[["posted","Fecha de transacción"],["service","Fecha de servicio"],["reservation","Reserva"],["actor","Usuario registrado"],["room","Habitación"],["guest","Titular de reserva"],["none","Sin agrupar"]]
export function GroupOptions(){return groupOptions.map(([id,label])=><option key={id} value={id}>{label}</option>)}
export default function FolioFilters({filter,basis,folios,selected,onApply,onClose}){
 const[draft,setDraft]=useState({...filter,basis,folioId:selected.id})
 const patch=(key,value)=>setDraft(current=>({...current,[key]:value}))
 return <div className={s.filterOverlay} onMouseDown={e=>e.target===e.currentTarget&&onClose()}><section role="dialog" aria-modal="true" aria-label="Filtros del folio" className={s.filterDrawer}>
 <header><h3>Filtros del folio</h3><button type="button" onClick={onClose} aria-label="Cerrar filtros">×</button></header>
 <div className={s.filterFields}>
 <label>Desde<input type="date" value={draft.start} onChange={e=>patch("start",e.target.value)}/></label><label>Hasta<input type="date" min={draft.start||undefined} value={draft.end} onChange={e=>patch("end",e.target.value)}/></label>
 <label>Titular de reserva / habitación<input type="search" value={draft.guestRoom} onChange={e=>patch("guestRoom",e.target.value)} placeholder="Buscar titular o habitación"/></label>
 <label>Folio<select value={draft.folioId} onChange={e=>patch("folioId",e.target.value)}>{folios.map(f=><option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
 <label>Tipo de movimiento<select value={draft.kind} onChange={e=>patch("kind",e.target.value)}><option value="all">Todos</option><option value="charge">Cargos</option><option value="payment">Pagos</option></select></label>
 <label>Agrupar por<select value={draft.basis} onChange={e=>patch("basis",e.target.value)}><GroupOptions/></select></label>
 <label>Estado<select value={draft.status} onChange={e=>{patch("status",e.target.value);if(e.target.value==="void")patch("audit",true)}}><option value="all">Todos</option><option value="active">Cargo activo</option><option value="pending">Cargo programado pendiente</option><option value="void">Cargo anulado</option><option value="confirmado">Pago confirmado</option><option value="aprobado">Pago aprobado</option></select></label>
 <label className={s.audit}><input type="checkbox" checked={draft.audit} onChange={e=>{patch("audit",e.target.checked);if(!e.target.checked&&draft.status==="void")patch("status","all")}}/> Mostrar cargos anulados</label><p className={s.caption}>La auditoría completa se consulta en Actividad. Las fechas filtran por registro o servicio según la agrupación seleccionada.</p>
 </div><footer><button type="button" onClick={()=>setDraft({...initialFolioFilter,basis:"posted",folioId:selected.id})}>Restablecer</button><button type="button" onClick={onClose}>Cancelar</button><button type="button" className={s.primary} disabled={!!(draft.start&&draft.end&&draft.start>draft.end)} onClick={()=>onApply(draft)}>Aplicar</button></footer>
 </section></div>
}
