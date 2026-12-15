"use client"
import{useState}from"react"
import ReservationInternalDocuments from"./ReservationInternalDocuments"
import{internalXSelection}from"./internalXSelection.mjs"
import{money}from"./folioDisplayUtils.mjs"
import s from"./reservationFolioBilling.module.css"

export function useFolioX({reservation,activeItems,folioItems,saving}){
 const[mode,setMode]=useState(false),[ids,setIds]=useState(new Set()),[dialog,setDialog]=useState(null)
 const selection=internalXSelection({lines:activeItems,total:activeItems.reduce((sum,row)=>sum+Math.round(Number(row.total||0)*100),0)/100,tax:reservation.iva_importe,subtotal:reservation.precio_sin_impuestos_nacionales},ids)
 const allowed=!["cancelada","fusionada"].includes(reservation.estado)
 const allInFolio=folioItems.length>0&&folioItems.every(row=>ids.has(String(row.id)))
 function begin(){setIds(new Set(folioItems.map(row=>String(row.id))));setMode(true)}
 function toggle(id){setIds(old=>{const next=new Set(old);next.has(String(id))?next.delete(String(id)):next.add(String(id));return next})}
 function toggleFolio(){setIds(old=>{const next=new Set(old),all=folioItems.every(row=>next.has(String(row.id)));for(const row of folioItems)all?next.delete(String(row.id)):next.add(String(row.id));return next})}
 function end(){setMode(false);setIds(new Set())}
 function review(){if(selection.valid&&!saving&&allowed)setDialog({kind:"review",items:selection.chosen.map(row=>({...row}))})}
 return{mode,ids,dialog,selection,allowed,saving,allInFolio,folioItems,currency:reservation.moneda,begin,toggle,toggleFolio,end,review,selectAll:()=>setIds(new Set(activeItems.map(row=>String(row.id)))),clear:()=>setIds(new Set()),history:()=>setDialog({kind:"history"}),close:()=>setDialog(null)}
}
export function FolioXActions({x}){return <><button type="button" className={s.xAction} onClick={x.begin} disabled={x.saving||x.mode||!x.allowed||!x.folioItems.length}>＋ Emitir X</button><button type="button" onClick={x.history} disabled={x.saving||x.mode}>Historial X</button></>}
export function FolioXToolbar({x}){return x.mode?<div className={s.xToolbar}><div><b>Elegí los cargos del comprobante X</b><small>Podés cambiar de folio sin perder tu selección.</small></div><div className={s.xButtons}><button type="button" onClick={x.toggleFolio} disabled={!x.folioItems.length}>{x.allInFolio?"Quitar este folio":"Seleccionar este folio"}</button><button type="button" onClick={x.selectAll}>Toda la reserva</button><button type="button" onClick={x.clear}>Limpiar</button></div></div>:null}
export function FolioXCheck({x,row}){return x.mode?<label className={s.check}><input type="checkbox" aria-label={"Incluir "+row.description} checked={x.ids.has(String(row.id))} onChange={()=>x.toggle(row.id)}/></label>:null}
export function FolioXFooter({x}){return x.mode?<div className={s.xFooter}><div aria-live="polite"><small>{x.selection.chosen.length} conceptos seleccionados</small><b>{money(x.selection.total,x.currency)}</b>{x.selection.chosen.length!==x.ids.size?<small>Los cargos cambiaron. Limpiá y volvé a seleccionar.</small>:null}</div><div className={s.xButtons}><button type="button" onClick={x.end}>Cancelar</button><button type="button" className={s.xAction} disabled={!x.selection.valid||x.saving||!x.allowed} onClick={x.review}>Revisar y emitir</button></div></div>:null}
export function FolioXDialog({x,reservation,rooms,propertyId}){return x.dialog?<ReservationInternalDocuments reservation={reservation} rooms={rooms} propertyId={propertyId} initialItems={x.dialog.items||null} onClose={x.close} onIssued={x.end}/>:null}
