"use client"
import {useEffect,useMemo,useState} from "react"
import {monthKey,monthShift,monthCells,calendarOption,calendarBest,dateInRange,datePlus,rangeNights,rangeClick,calendarRangeState,rangeQuote} from "../../../lib/publicBookingCalendar.mjs"
import s from "./bookingEngine.module.css"

const months=["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"]
const fullDate=value=>new Intl.DateTimeFormat("es-AR",{dateStyle:"long",timeZone:"UTC"}).format(new Date(value+"T12:00:00Z"))
const shortDate=value=>value?new Intl.DateTimeFormat("es-AR",{day:"numeric",month:"short",timeZone:"UTC"}).format(new Date(value+"T12:00:00Z")):"Elegí fecha"
const monthLabel=value=>{const [y,m]=value.split("-").map(Number);return months[m-1]+" de "+y}
const weekdays=["Lu","Ma","Mi","Ju","Vi","Sá","Do"]
export default function BookingRateCalendar({slug,engine,form,bedGuests,stayNights,minDate,maxDate,onSelect,preferredType,onCategoryChange,disabled,pending,onSearch,preview=false}){
 const [month,setMonth]=useState(()=>monthKey(form.checkIn||minDate)),[data,setData]=useState(null),[status,setStatus]=useState("loading"),[retry,setRetry]=useState(0),[hover,setHover]=useState(""),[quote,setQuote]=useState(null),[quoteError,setQuoteError]=useState("")
 const minStay=Math.max(1,Number(engine.min_nights)||1),maxStay=Math.max(30,minStay),length=Math.max(minStay,stayNights||minStay),guests=Math.min(20,Math.max(1,Math.trunc(Number(bedGuests??form.guests)||1)))
 const requestKey=[slug,month,guests,length,retry].join("|")
 useEffect(()=>{if(form.checkIn)setMonth(monthKey(form.checkIn))},[form.checkIn])
 useEffect(()=>{setHover("")},[form.checkIn,form.checkOut,pending,month])
 useEffect(()=>{
   if(preview){setStatus("preview");setData(null);return}const controller=new AbortController();setStatus("loading");setData(null)
   if(length>30){setStatus("long");return()=>controller.abort()}
   const timer=setTimeout(async()=>{try{const qs=new URLSearchParams({month,guests:String(guests),nights:String(length)}),r=await fetch("/api/public/booking/"+encodeURIComponent(slug)+"/calendar?"+qs,{signal:controller.signal,cache:"no-store"}),j=await r.json();if(!r.ok)throw Error(j.error);if(!controller.signal.aborted){setData({...j,key:requestKey});setStatus("ready")}}catch(e){if(!controller.signal.aborted)setStatus("error")}},180)
   return()=>{clearTimeout(timer);controller.abort()}
 },[slug,month,guests,length,retry,requestKey,preview])
 const current=data?.key===requestKey?data:null,days=current?.days||[],currency=current?.currency||engine.currency||"ARS"
 const formatter=useMemo(()=>new Intl.NumberFormat("es-AR",{maximumFractionDigits:2}),[])
 const money=useMemo(()=>new Intl.NumberFormat("es-AR",{style:"currency",currency,maximumFractionDigits:2}),[currency])
 const types=useMemo(()=>[...new Set([...(engine.website_room_types||[]).map(x=>x.name),...days.flatMap(d=>(d.options||[]).map(o=>o.type))].filter(Boolean))].sort((a,b)=>a.localeCompare(b,"es")),[engine.website_room_types,days])
 const byDate=new Map(days.map(day=>[day.date,day])),best=calendarBest(days,preferredType),selectedDayData=byDate.get(form.checkIn)
 const prev=monthShift(month,-1),next=monthShift(month,1),earliest=current?.earliest||minDate,latest=current?.latest||maxDate
 const ready=status==="ready"&&Boolean(current),hasVariation=best!==null&&days.some(d=>{const o=calendarOption(d,preferredType);return o&&Number(o.price)>best})
 const activeLength=current?.nights||length
 const endLimit=pending?datePlus(form.checkIn,maxStay):latest,navLimit=pending&&endLimit>latest?endLimit:latest
 const proposedEnd=pending?hover:form.checkOut,proposedNights=rangeNights(form.checkIn,proposedEnd)
 const validQuote=!preview&&Boolean(form.checkIn&&proposedEnd&&proposedNights>=minStay&&dateInRange(form.checkIn,earliest,latest)&&proposedNights<=maxStay)
 const quoteKey=validQuote?[slug,form.checkIn,proposedEnd,guests,preferredType,retry].join("|"):""
 const monthlyQuote=validQuote&&ready&&proposedNights===activeLength&&selectedDayData?{room:calendarOption(selectedDayData,preferredType),currency}:null
 useEffect(()=>{
   if(!quoteKey||monthlyQuote)return
   const controller=new AbortController()
   const timer=setTimeout(async()=>{try{const qs=new URLSearchParams({check_in:form.checkIn,check_out:proposedEnd,guests:String(guests)}),r=await fetch("/api/public/booking/"+encodeURIComponent(slug)+"/calendar?"+qs,{signal:controller.signal,cache:"no-store"}),j=await r.json();if(!r.ok)throw Error(j.error);if(!controller.signal.aborted){setQuote({key:quoteKey,room:rangeQuote(j.rooms,preferredType),currency:j.currency||currency});setQuoteError("")}}catch(e){if(!controller.signal.aborted)setQuoteError(quoteKey)}},pending?550:150)
   return()=>{clearTimeout(timer);controller.abort()}
 },[slug,form.checkIn,proposedEnd,guests,preferredType,quoteKey,Boolean(monthlyQuote),currency,pending])
 const exact=monthlyQuote||(quote?.key===quoteKey&&quoteKey?quote:null)
 const exactMoney=exact?.currency&&exact.currency!==currency?new Intl.NumberFormat("es-AR",{style:"currency",currency:exact.currency,maximumFractionDigits:2}):money
 const selectDay=date=>{if(disabled)return;const decision=rangeClick({start:form.checkIn,date,pending,minDate:earliest,maxDate:latest,minStay,maxStay});if(decision){setHover("");onSelect(decision)}}
 const previewDay=date=>{if(pending&&rangeNights(form.checkIn,date)>=minStay&&rangeNights(form.checkIn,date)<=maxStay)setHover(date);else setHover("")}
 return <section className={s.rateCalendar} aria-label="Calendario de precios y disponibilidad" aria-busy={status==="loading"}>
   <div className={s.calIntro}><div><span className={s.calKicker}><span aria-hidden="true">✦</span> RESERVÁ AL MEJOR PRECIO</span><h3>Tu próxima escapada empieza acá.</h3><p>Compará fechas, encontrá la mejor tarifa y armá tu estadía.</p>{bedGuests!=null&&<small>Precios base para {bedGuests} plazas. El total por ocupación se confirma al buscar.</small>}</div><label className={s.calFilter}>Categoría<select value={preferredType} onChange={e=>onCategoryChange(e.target.value)} disabled={disabled}><option value="">Todas las habitaciones</option>{types.map(type=><option key={type} value={type}>{type}</option>)}</select></label></div>
   <div className={s.calInstruction} data-pending={pending} aria-live="polite"><span className={s.calStep} aria-hidden="true">{pending?"2":"1"}</span><div><b>{pending?"Ahora elegí la fecha de salida":"Elegí tu fecha de entrada"}</b><small>{pending?"La última fecha es el checkout; esa noche no se cobra.":"Tocá dos fechas para seleccionar toda tu estadía."}</small></div>{pending&&<button type="button" onClick={()=>onSelect({checkIn:form.checkIn,checkOut:datePlus(form.checkIn,minStay),pending:false})}>Cancelar selección</button>}</div>
   <div className={s.calLayout}><div className={s.calMain}><div className={s.calMonthNav}><button type="button" aria-label="Mes anterior" disabled={disabled||prev<monthKey(earliest)} onClick={()=>setMonth(prev)}>‹</button><h4 aria-live="polite">{monthLabel(month)}</h4><button type="button" aria-label="Mes siguiente" disabled={disabled||next>monthKey(navLimit)} onClick={()=>setMonth(next)}>›</button></div>
     <div className={s.calWeek}>{weekdays.map(day=><span key={day}>{day}</span>)}</div>
     <div className={s.calGrid} onMouseLeave={()=>setHover("")}>{monthCells(month).map((date,i)=>{if(!date)return <span key={"empty"+i} className={s.calBlank} aria-hidden="true"/>;const option=ready?calendarOption(byDate.get(date),preferredType):null,allowed=dateInRange(date,earliest,latest),isBest=option&&Number(option.price)===best&&hasVariation,unavailable=ready&&allowed&&!option,states=calendarRangeState(date,form.checkIn,form.checkOut,hover,pending),canEnd=pending&&date>form.checkIn&&rangeNights(form.checkIn,date)>=minStay&&date<=endLimit,canStart=allowed&&(!pending||date<=form.checkIn),selectable=canStart||canEnd;
       const label=fullDate(date)+(states.start?", entrada":states.end?", salida":"")+(option?", desde "+money.format(option.price)+" por noche"+(isBest?", mejor precio del mes":"")+(option.limited?", poca disponibilidad en la categoría":""):unavailable?", sin disponibilidad como entrada para esta búsqueda":!allowed?", fuera del período de entradas":", consultando tarifa")+(canEnd?", elegir como salida":canStart?", elegir como entrada":"");
       return <button key={date} type="button" className={s.calDay} data-best={Boolean(isBest)} data-selected={states.start||states.end} data-start={states.start} data-end={states.end} data-range={states.inside} data-preview={states.preview} data-unavailable={unavailable} data-checkout={canEnd} disabled={disabled||!selectable} aria-label={label} aria-pressed={states.start||states.end} onClick={()=>selectDay(date)} onMouseEnter={()=>previewDay(date)} onFocus={()=>previewDay(date)} onBlur={()=>setHover("")}><span className={s.calDayNum}>{Number(date.slice(-2))}{option?.limited&&<i aria-hidden="true"/>}</span><span className={s.calPrice}>{states.end?"Salida":option?formatter.format(option.price):unavailable?"Sin cupo":canEnd?"Salida":allowed&&status==="loading"?"…":"—"}</span></button>})}</div>
     <div className={s.calLegend}><span><i data-kind="best"/> Mejor precio</span><span><i data-kind="limited"/> Poca disponibilidad</span><span><i data-kind="none"/> Sin disponibilidad</span></div>
     {preview&&<p className={s.calNotice}>Vista previa del diseño. Las tarifas se muestran al habilitar el motor y cargar disponibilidad.</p>}{!preview&&status==="loading"&&<p className={s.calNotice} role="status">Actualizando tarifas…</p>}
     {status==="error"&&<p className={s.calNotice} role="alert">No pudimos cargar el calendario. <button type="button" onClick={()=>setRetry(x=>x+1)}>Reintentar</button></p>}
     {status==="long"&&<p className={s.calNotice}>Para estadías de más de 30 noches, consultá con el buscador.</p>}
     {ready&&best===null&&<p className={s.calNotice}>No hay opciones para esta búsqueda en el mes. Podés elegir otra duración o categoría.</p>}
   </div><aside className={s.calAside}><span className={s.calKicker}>TU ESTADÍA</span><div className={s.calStay}><b>{form.guests} huésped{form.guests===1?"":"es"}{proposedNights>0?" · "+proposedNights+" noche"+(proposedNights===1?"":"s"):""}</b><small>{preferredType||"Todas las categorías"}</small></div>
     <div className={s.calDates}><div><small>Entrada</small><b>{shortDate(form.checkIn)}</b></div><span aria-hidden="true">→</span><div><small>Salida</small><b>{shortDate(proposedEnd)}</b></div></div>
     {ready&&best!==null&&<div className={s.calBest}><span>Mejor tarifa del mes</span><strong>{money.format(best)}</strong><small>{activeLength>1?"Promedio por noche":"Por noche"} · precio final</small></div>}
     <div className={s.calSelected} aria-live="polite">{validQuote?exact?exact.room?<><small>{pending?"Vista previa de la estadía":"Total de la estadía"}</small><strong>{exactMoney.format(exact.room.total)}</strong><span>{exact.room.type} · {exactMoney.format(exact.room.final_price??exact.room.price)}/noche</span></>:<small>No hay habitaciones para todo este rango{preferredType?" en esta categoría":""}. Probá otras fechas.</small>:quoteError===quoteKey?<small>No pudimos calcular el total. Podés consultar con Buscar.</small>:<small>Calculando el total de estas fechas…</small>:<small>{pending?"Elegí la salida para calcular el total.":"Consultá disponibilidad para tus fechas."}</small>}</div>
     <button className={s.calSearch} type="button" disabled={disabled||pending||stayNights<minStay} onClick={onSearch}>{disabled?"Buscando…":"Ver habitaciones"} <span aria-hidden="true">→</span></button>
     <small className={s.calFine}>Valores desde, en {currency}. {activeLength>1?"Promedio por noche para toda la estadía. ":""}El precio se reconfirma al reservar.</small>
   </aside></div>
 </section>
}
