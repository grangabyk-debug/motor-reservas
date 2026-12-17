"use client"
import{setSelection}from"../../core/inventorySets.mjs"
import{selectableReservationRoom}from"./reservationCategoryModel.mjs"
import s from"./reservationWizard.module.css"
export default function ReservationInventorySets({sets=[],rooms,selected,onAdd,ready,locked}){
 if(locked||!sets.some(x=>x.active))return null
 return <section className={s.unavailable}><h4>Conjuntos de unidades</h4>{sets.filter(x=>x.active).map(set=>{const selection=setSelection(set,rooms,selected,selectableReservationRoom);return <div key={set.name} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,padding:"6px 0"}}><span><b>{set.name}</b> · {set.roomIds.length} unidades</span><button type="button" disabled={!ready||!selection.eligible||selection.selected} onClick={()=>onAdd(selection.ids)}>{selection.selected?"Agregado":selection.eligible&&ready?"Agregar conjunto":"No disponible"}</button></div>})}</section>
}
