"use client"
import {useEffect,useMemo,useState} from "react"
import {monthKey,monthShift,monthCells,calendarOption,calendarBest,dateInRange,calendarSelection} from "../../../lib/publicBookingCalendar.mjs"
import s from "./bookingEngine.module.css"

const months=["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"]
const fullDate=value=>new Intl.DateTimeFormat("es-AR",{dateStyle:"long",timeZone:"UTC"}).format(new Date(value+"T12:00:00Z"))
const monthLabel=value=>{const [y,m]=value.split("-").map(Number);return months[m-1]+" de "+y}
const weekdays=["Lu","Ma","Mi","Ju","Vi","Sá","Do"]
export default function BookingRateCalendar({slug,engine,form,stayNights,minDate,maxDate,onSelect,preferredType,onCategoryChange,disabled}){
 const [month,setMonth]=useState(()=>monthKey(form.checkIn||minDate)),[data,setData]=useState(null),[status,setStatus]=useState("loading"),[retry,setRetry]=useState(0)
 const length=Math.max(1,Number(engine.min_nights)||1,stayNights||1),guests=Math.min(20,Math.max(1,Math.trunc(Number(form.guests)||1)))
 const requestKey=[slug,month,guests,length,retry].join("|")
 useEffect(()=>{if(form.checkIn)setMonth(monthKey(form.checkIn))},[form.checkIn])
 useEffect(()=>{
   const controller=new AbortController();setStatus("loading");setData(null)
   if(length>30){setStatus("long");return()=>controller.abort()}
   const timer=setTimeout(async()=>{try{const qs=new URLSearchParams({month,guests:String(guests),nights:String(length)}),r=await fetch("/api/public/booking/"+encodeURIComponent(slug)+"/calendar?"+qs,{signal:controller.signal,cache:"no-store"}),j=await r.json();if(!r.ok)throw Error(j.error);if(!controller.signal.aborted){setData({...j,key:requestKey});setStatus("ready")}}catch(e){if(!controller.signal.aborted)setStatus("error")}},180)
   return()=>{clearTimeout(timer);controller.abort()}
 },[slug,month,guests,length,retry,requestKey])
 const current=data?.key===requestKey?data:null,days=current?.days||[],currency=current?.currency||engine.currency||"ARS"
 const formatter=useMemo(()=>new Intl.NumberFormat("es-AR",{maximumFractionDigits:2}),[])
 const money=useMemo(()=>new Intl.NumberFormat("es-AR",{style:"currency",currency,maximumFractionDigits:2}),[currency])
 const types=useMemo(()=>[...new Set([...(engine.website_room_types||[]).map(x=>x.name),...days.flatMap(d=>(d.options||[]).map(o=>o.type))].filter(Boolean))].sort((a,b)=>a.localeCompare(b,"es")),[engine.website_room_types,days])
 const byDate=new Map(days.map(day=>[day.date,day])),best=calendarBest(days,preferredType),selected=calendarOption(byDate.get(form.checkIn),preferredType)
 const prev=monthShift(month,-1),next=monthShift(month,1),earliest=current?.earliest||minDate,latest=current?.latest||maxDate
 const ready=status==="ready"&&Boolean(current),hasVariation=best!==null&&days.some(d=>{const o=calendarOption(d,preferredType);return o&&Number(o.price)>best})
 const activeLength=current?.nights||length
 const selectDay=date=>{if(disabled||!ready||!calendarOption(byDate.get(date),preferredType))return;onSelect(calendarSelection(date,activeLength))}
 return <section className={s.rateCalendar} aria-label="Calendario de precios y disponibilidad" aria-busy={status==="loading"}>
   <div className={s.calIntro}><div><span className={s.calKicker}>RESERVÁ AL MEJOR PRECIO</span><h3>Encontrá las fechas que más te convienen</h3><p>Compará tarifas reales por noche y elegí tu fecha de entrada.</p></div><label className={s.calFilter}>Categoría<select value={preferredType} onChange={e=>onCategoryChange(e.target.value)} disabled={disabled}><option value="">Todas las habitaciones</option>{types.map(type=><option key={type} value={type}>{type}</option>)}</select></label></div>
   <div className={s.calLayout}><div className={s.calMain}><div className={s.calMonthNav}><button type="button" aria-label="Mes anterior" disabled={disabled||prev<monthKey(earliest)} onClick={()=>setMonth(prev)}>‹</button><h4 aria-live="polite">{monthLabel(month)}</h4><button type="button" aria-label="Mes siguiente" disabled={disabled||next>monthKey(latest)} onClick={()=>setMonth(next)}>›</button></div>
     <div className={s.calWeek}>{weekdays.map(day=><span key={day}>{day}</span>)}</div>
     <div className={s.calGrid}>{monthCells(month).map((date,i)=>{if(!date)return <span key={"empty"+i} className={s.calBlank} aria-hidden="true"/>;const option=ready?calendarOption(byDate.get(date),preferredType):null,allowed=dateInRange(date,earliest,latest),isBest=option&&Number(option.price)===best&&hasVariation,unavailable=ready&&allowed&&!option,selectedDay=date===form.checkIn,range=date>form.checkIn&&date<form.checkOut;
       const label=fullDate(date)+(option?", desde "+money.format(option.price)+" por noche"+(isBest?", mejor precio del mes":"")+(option.limited?", poca disponibilidad en la categoría":""):unavailable?", sin disponibilidad para esta búsqueda":!allowed?", fuera del período de reservas":", consultando tarifa");
       return <button key={date} type="button" className={s.calDay} data-best={Boolean(isBest)} data-selected={selectedDay} data-range={range} data-unavailable={unavailable} disabled={disabled||!allowed||!option||!ready} aria-label={label} aria-pressed={selectedDay} onClick={()=>selectDay(date)}><span className={s.calDayNum}>{Number(date.slice(-2))}{option?.limited&&<i aria-hidden="true"/>}</span><span className={s.calPrice}>{option?formatter.format(option.price):unavailable?"Sin cupo":allowed&&status==="loading"?"…":"—"}</span></button>})}</div>
     <div className={s.calLegend}><span><i data-kind="best"/> Mejor precio</span><span><i data-kind="limited"/> Poca disponibilidad</span><span><i data-kind="none"/> Sin disponibilidad</span></div>
     {status==="loading"&&<p className={s.calNotice} role="status">Consultando tarifas y disponibilidad…</p>}
     {status==="error"&&<p className={s.calNotice} role="alert">No pudimos cargar el calendario. <button type="button" onClick={()=>setRetry(x=>x+1)}>Reintentar</button></p>}
     {status==="long"&&<p className={s.calNotice}>Para estadías de más de 30 noches, usá la búsqueda de fechas.</p>}
     {ready&&best===null&&<p className={s.calNotice}>No hay opciones para esta búsqueda en el mes. Probá otra categoría, cantidad de noches o mes.</p>}
   </div><aside className={s.calAside}><span className={s.calKicker}>TU BÚSQUEDA</span><div className={s.calStay}><b>{guests} huésped{guests===1?"":"es"} · {activeLength} noche{activeLength===1?"":"s"}</b><small>{preferredType||"Todas las categorías"}</small></div>
     {ready&&best!==null&&<div className={s.calBest}><span>Desde este mes</span><strong>{money.format(best)}</strong><small>{activeLength>1?"Promedio por noche":"Por noche"} · precio final</small></div>}
     {selected&&ready?<div className={s.calSelected}><small>Entrada seleccionada</small><b>{fullDate(form.checkIn)}</b><span>{selected.type} · {money.format(selected.total)} total</span>{hasVariation&&Number(selected.price)>best&&<small>Hay fechas desde {money.format(best)} por noche.</small>}</div>:<div className={s.calSelected}><small>Elegí una fecha con tarifa disponible para actualizar tu estadía.</small></div>}
     <small className={s.calFine}>Valores desde, en {currency}. {activeLength>1?"Promedio por noche para toda la estadía. ":""}La disponibilidad se reconfirma al buscar y reservar.</small>
   </aside></div>
 </section>
}
