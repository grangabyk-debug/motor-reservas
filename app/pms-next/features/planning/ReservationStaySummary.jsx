"use client"
import{useState}from"react"
import w from "./reservationWizard.module.css"
const money=(value,currency="ARS")=>new Intl.NumberFormat("es-AR",{style:"currency",currency:currency||"ARS",maximumFractionDigits:2}).format(Number(value)||0)
export default function ReservationStaySummary({drawerStep,edit,saving,draft,priceReady,totalWithTax,stayLabel,validDates,nights,guests,selectedRoomIds,roomNames,grossTotal,planDelta=0,extrasNet=0,discountAmount,taxEnabled,vatRate,vatAmount}){
 const fees=Object.values(draft.roomPlans||{}).reduce((n,q)=>n+Number(q?.occupancy_fee||0),0)
 const [open,toggle]=useState(false)
 const amount=v=>money(v,draft.currency)
 const action=i=>drawerStep>i?<button type="button" disabled={saving} onClick={()=>edit(i)}>Editar {["estadía","habitaciones","titular"][i]}</button>:null
 return <aside className={w.staySidebar} data-open={open} aria-label="Resumen de reserva">
 <header><small>Resumen de reserva</small><b>{priceReady?amount(totalWithTax):validDates?nights+(nights===1?" noche":" noches"):"Elegí fechas"}</b>
 <span>{priceReady?"Total estimado · "+(draft.currency||"ARS"):(guests+(draft.sharedCount||0))+" pasajeros"}</span>
 <button type="button" onClick={()=>toggle(!open)} aria-expanded={open}>{open?"Cerrar":"Detalle"}</button></header>
 <div className={w.stayFacts}>
 <div><small>Estadía</small><b>{stayLabel}</b><span>{guests+(draft.sharedCount||0)} pasajeros{draft.sharedCount?" · "+draft.sharedCount+" sin cargo":""} · {draft.channel||"Sin origen"}</span>{draft.directPlanCode&&<span>Código {draft.directPlanCode}</span>}{action(0)}</div>
 <div><small>Habitaciones</small>{!selectedRoomIds.length&&<span>Pendiente de selección</span>}
 {selectedRoomIds.map((id,i)=><div key={id}><b>{roomNames[i]||id}</b>{priceReady&&<span> · {(draft.roomPlans?.[id]?.name?draft.roomPlans[id].name+" · "+amount(draft.roomPlans[id].net_total)+" neto":null)||(draft.roomAssignments?.[id]?.manualRate?"Tarifa manual":"Tarifa base")}</span>}</div>)}{action(1)}</div>
 {drawerStep>=2&&<div><small>Titular</small><b>{[draft.firstName,draft.lastName].filter(Boolean).join(" ")||"Por completar"}</b>{action(2)}</div>}
 {priceReady&&<div className={w.stayBreakdown}><span>Alojamiento <b>{amount(grossTotal-planDelta)}</b></span>
 {fees>0&&<span>Ocupación adicional <b>{amount(fees)}</b></span>}{Math.abs(planDelta-fees)>.004&&<span>Ajuste por planes <b>{amount(planDelta-fees)}</b></span>}
 {discountAmount>0&&<span>Descuento <b>−{amount(discountAmount)}</b></span>}
 {extrasNet>0&&<span>Servicios <b>{amount(extrasNet)}</b></span>}
 {taxEnabled&&<span>IVA {vatRate}% <b>{amount(vatAmount)}</b></span>}
 <span>Total <b>{amount(totalWithTax)}</b></span></div>}
 <p>La reserva se crea al confirmar. Los pagos se registran desde el folio.</p></div></aside>
}