"use client"
import {stayLabel} from "./bookingOptions.mjs"
import{bedLabel}from"../../../lib/bookingBeds.mjs"
import s from"./bookingStaySummary.module.css"
export default function BookingStaySummary({selected,checkIn,checkOut,nights,guests,currency,money,onChange,busy}){
 const total=selected?.total,net=selected?.net_total,tax=selected?.tax_amount,valid=v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v)),split=valid(total)&&valid(net)&&valid(tax)&&Math.abs(Number(total)-Number(net)-Number(tax))<.005
 return <section className={s.summary} aria-label="Resumen de tu reserva"><div className={s.head}><div><small>TU ESTADÍA</small><h2>{selected.type||"Habitación"}</h2></div><button type="button" disabled={busy} onClick={onChange}>Cambiar habitación</button></div><dl className={s.details}><div><dt>Entrada</dt><dd>{checkIn}</dd></div><div><dt>Salida</dt><dd>{checkOut}</dd></div><div><dt>Estadía</dt><dd>{stayLabel(nights,guests)}</dd></div><div><dt>Camas</dt><dd>{bedLabel(selected.rooming)}</dd></div></dl>{split&&<div className={s.breakdown}><span>Alojamiento <b>{money(net)}</b></span><span>Impuestos <b>{money(tax)}</b></span></div>}<div className={s.total}><div><b>Total de la estadía</b><small>{currency} · precio final</small></div><strong>{valid(total)?money(total):"A confirmar"}</strong></div></section>
}
