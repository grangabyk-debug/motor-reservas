"use client"
import {useState} from "react"
import s from "./rates.module.css"
import ui from "./matrix.module.css"
import CommercialMatrix,{useCommercialMatrix} from "./CommercialMatrix"
import MatrixTools,{defaults} from "./MatrixTools"
import MatrixGroup from "./MatrixGroup"
import RateChangeHistory from "./RateChangeHistory"
import RoomOrderSelect from "../../components/shell/RoomOrderSelect"
import PmsIcon from "../../components/shell/PmsIcons"
import {daySignals} from "./commercialCalendar.mjs"
import {dateLabel} from "./rateCalendarUtils.mjs"

const weekday=new Intl.DateTimeFormat("es-AR",{weekday:"short"})
const month=new Intl.DateTimeFormat("es-AR",{month:"long",year:"numeric"})
export default function RateMatrixView(props){
 const {go,currency,holds,editablePrice,propertyId,start,today,draft,saving,roomOrder,setRoomOrder,setSelected,loading,canEdit,ready,filtered,begin,beginCategory,rooms,stats,beginSpecial,nextSpecial,compact,onNavigate,scrollRef,dayWidth,roomWidth,dates,selected,holidayMap,groups,index,physical,displayPrice,compactPrice,edit}=props
 const [mode,setMode]=useState("byType"),[filters,setFilters]=useState(defaults),[expansion,setExpansion]=useState({all:true,version:0}),[history,setHistory]=useState(false)
 const commercial=mode==="byPlan"||mode==="byType"
 const state=useCommercialMatrix(propertyId,commercial&&canEdit,ready)
 const locked=!!draft||!!saving
 const width=commercial?Math.max(62,dayWidth):Math.max(52,dayWidth)
 const first=commercial?Math.max(158,roomWidth+25):roomWidth
 function changeMode(next){
  setMode(next);setExpansion(v=>({all:true,version:v.version+1}));setSelected(new Set())
  scrollRef.current?.scrollTo({left:0,top:0})
 }
 const validCount=n=>n!==""&&Number.isInteger(Number(n))&&+n>=0
 const valid=validCount(filters.adults)&&validCount(filters.children)&&+filters.adults>0&&+filters.adults+Number(filters.children)<=20
 const summary=(key,name,number,hint)=><tr key={key} className={ui.summary}><th scope="row" title={hint}>{name}</th>
 {stats.map((x,i)=><td key={dates[i]} data-past={dates[i]<today} title={dates[i]<today?"Sin inventario histórico":dates[i]+" · Libres "+x.free+" · Venta cerrada "+x.closed+" · Sin precio "+x.missing+" · Restricciones "+x.restricted+" · Cupos grupales "+x.held}>{dates[i]<today?"—":number(x)}</td>)}</tr>
 return <>
 <MatrixTools {...{props,mode,changeMode,commercial,filters,setFilters,state,setHistory}}/>
 {commercial&&canEdit&&state?.error&&<div className={s.error} role="alert">No se pudieron consultar los planes y adicionales. Actualizá la matriz para reintentar.</div>}
 {commercial&&!valid&&<div className={s.error} role="alert">Revisá la ocupación en Opciones. Elegí de 1 a 20 plazas con al menos un adulto.</div>}
 {!ready?<div className={s.empty}>{loading?"Cargando calendario…":"No se pudo cargar el calendario. Actualizá para reintentar."}</div>
 :!rooms.length?<div className={s.empty}>No hay habitaciones activas. {onNavigate&&<button onClick={()=>onNavigate("settings")}>Configurar habitaciones</button>}</div>
 :<div ref={scrollRef} className={s.scroll+" "+ui.viewport} aria-label="Matriz diaria de tarifas y disponibilidad" tabIndex={0}>
 <table className={s.matrix+" "+ui.matrix} data-mode={mode} data-compact={compact} style={{"--rate-day":width+"px","--rate-room":first+"px",width:first+width*dates.length+"px"}}>
 <colgroup><col style={{width:first}}/>{dates.map(d=><col key={d} style={{width}}/>)}</colgroup>
 <thead><tr><th scope="col">
 <div className={s.roomHeading}>{month.format(new Date(start+"T12:00:00"))}{!commercial&&<RoomOrderSelect compact value={roomOrder} onChange={setRoomOrder} disabled={locked}/>}</div>
 <button className={ui.expand} type="button" aria-expanded={expansion.all} onClick={()=>setExpansion(v=>({all:!v.all,version:v.version+1}))}>{expansion.all?"Contraer todo":"Expandir todo"}</button>
 {!!selected.size&&<small>{selected.size} seleccionadas</small>}</th>
 {dates.map(d=>{
  const signal=daySignals(d,holidayMap),date=new Date(d+"T12:00:00"),label=dateLabel(d)+(signal.label?" · "+signal.label:"")
  return <th scope="col" key={d} aria-label={label} title={label} data-today={d===today} data-past={d<today} data-weekend={[0,6].includes(date.getDay())} data-special={signal.holiday?"holiday":signal.longWeekend?"long":signal.specialNight?"eve":undefined}>
   <small>{weekday.format(date)}</small><b>{d.endsWith("-01")?dateLabel(d):Number(d.slice(-2))}</b>
   {signal.specialNight&&<small className={s.daySignal}>{signal.holiday?(signal.holiday.kind==="nonworking"?"No laborable":"Feriado"):signal.longWeekend?"Finde largo":"Víspera"}</small>}
  </th>
 })}</tr></thead>
 <tbody>
 {filters.free&&summary("free","Disponibilidad",x=>x.free,"Unidades físicas libres del hotel")}
 {filters.occupancy&&summary("occ","Ocupación",x=>x.occupancy==null?"—":x.occupancy+"%","Reservas sobre habitaciones activas")}
 {filters.sell&&summary("sell","Vendibles · 1 noche",x=>x.bookable,"Descuenta restricciones, cierres, faltantes y cupos grupales")}
 {!filtered.length?<tr><th scope="row">Sin coincidencias</th></tr>:commercial?
 <CommercialMatrix key={mode+expansion.version} {...{state,filters,mode,dates,filtered,index,physical,holds,displayPrice,editablePrice,currency,today,go,edit,canEdit,expansion,beginCategory}} disabled={!!saving||!!edit.review||!!draft&&!edit.batching}/>:
 groups.map(g=><MatrixGroup quick={filters.quick&&mode==="rates"} editablePrice={editablePrice} mode={mode} showDetails={filters.details} defaultExpanded={expansion.all} key={expansion.version+":"+roomOrder+":"+(g.key||g.name)} group={g} compact={compact} compactPrice={compactPrice} dates={dates} index={index} physical={physical} selected={selected} onSelect={id=>setSelected(prev=>{const next=new Set(prev);next.has(id)?next.delete(id):next.add(id);return next})} begin={begin} beginCategory={beginCategory} displayPrice={displayPrice} disabled={!canEdit||locked} today={today}/>)}
 </tbody></table></div>}
 <div className={ui.foot}>
 {canEdit&&<button disabled={locked||!ready} onClick={beginSpecial}><PmsIcon name="calendar" size={15}/> Fechas especiales</button>}
 {canEdit&&nextSpecial&&<button className={s.specialNotice} disabled={locked||!ready} onClick={beginSpecial}>{nextSpecial.name} · {nextSpecial.review?.missing?"Sin tarifa":"Revisar"}{nextSpecial.daysUntil>0?" · "+nextSpecial.daysUntil+" d":""}</button>}
 {commercial?<small>{canEdit&&!state?"Consultando planes…":edit.batching?"Los totales y los planes se actualizan al guardar.":canEdit?"Enter avanza al día siguiente. Los cambios afectan a las unidades visibles de la categoría.":"Solo lectura"}</small>:
 <div className={s.caption}><span><i/> Libre</span><span><i data-tone="occupied"/> Ocupada / bloqueada</span><span><i data-tone="closed"/> Venta cerrada</span><span><i data-tone="missing"/> Sin tarifa / ambigua</span>{compact&&<span>k = miles</span>}</div>}
 </div>
 {history&&<RateChangeHistory propertyId={propertyId} rooms={rooms} onClose={()=>setHistory(false)}/>}
 </>
}
