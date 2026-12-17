"use client"
import{useMemo}from"react"
import{planningDayInventory}from"./planningInventoryModel.mjs"
import{planningMovementCounts,planningDailyPrice}from"./planningCalendarPresentation.mjs"
import{formatCurrency}from"../../core/currency"
import c from"./planningCanvas.module.css"
import g from"./planningInventory.module.css"
import modern from"./planningCalendarPresentation.module.css"
import t from"./planningToday.module.css"

const fromKey=value=>{const[y,m,d]=String(value).split("-").map(Number);return new Date(y,m-1,d,12)}
const dayName=value=>new Intl.DateTimeFormat("es-AR",{weekday:"short"}).format(fromKey(value)).replace(".","")
const divider={borderRight:"1px solid var(--line)"}
function monthSegments(days){
 const result=[]
 days.forEach((day,index)=>{const date=fromKey(day),key=date.getFullYear()+"-"+date.getMonth(),previous=result.at(-1);if(previous?.key===key)previous.span++;else result.push({key,start:index,span:1,date})})
 return result.map(segment=>({...segment,label:new Intl.DateTimeFormat("es-AR",segment.span<4?{month:"short"}:{month:"long",year:"numeric"}).format(segment.date).replace(".","")}))
}

export function PlanningDateHeader({property,days,today,settings,rooms,reservations,covers,grid,onReference}){
 const months=useMemo(()=>monthSegments(days),[days])
 const facts=useMemo(()=>days.map(day=>({day,stock:planningDayInventory(rooms,reservations,day,covers),...planningMovementCounts(reservations,rooms,day)})),[days,rooms,reservations,covers])
 return <>
  <div className={c.monthRow} data-planning-month-row><div className={c.corner}><span>{property?.name||"Propiedad activa"}</span><button type="button" className={c.referenceButton} onClick={onReference} aria-label="Ver referencia del Planning" title="Referencia de colores, pagos y horarios">i</button></div><div className={c.months} style={grid}>{months.map(segment=><div key={segment.key} style={{gridColumn:segment.start+1+" / span "+segment.span}}>{segment.label}</div>)}</div></div>
  <div className={c.dayRow} data-planning-day-row><div className={c.roomHead}><div><b>Habitaciones</b>{settings.showDayStats&&<small>Ocupación · entradas / salidas</small>}</div></div><div className={c.days} style={grid}>{facts.map(({day,stock,arrivals,departures})=>{const weekend=settings.shadeWeekends&&[0,6].includes(fromKey(day).getDay()),current=day===today,label=day+" · "+stock.occupancy+"% ocupación reservada · "+arrivals+" ingresos / "+departures+" salidas de habitación";return <div key={day} data-planning-date-cell data-planning-day={current?"today":weekend?"weekend":"weekday"} style={divider} className={(current?c.todayHead+" "+t.todayHeader:"")+" "+(weekend?c.weekendHead:"")} title={label} aria-label={label}><small>{dayName(day)}</small><b>{fromKey(day).getDate()}</b>{settings.showDayStats?<><span className={modern.dayOccupancy}>{stock.total?stock.occupancy+"%":"—"}</span><span className={modern.dayMovements}><span aria-label={arrivals+" ingresos"}>↓{arrivals}</span><span aria-label={departures+" salidas"}>↑{departures}</span></span></>:null}</div>})}</div></div>
 </>
}

function DailyRate({rooms,day,rates}){
 if(!rates||rates.loading)return <span className={modern.dailyRate} title="Cargando tarifas del calendario">…</span>
 if(rates.error)return <span className={modern.dailyRate} title="No se pudieron consultar las tarifas">—</span>
 const quote=planningDailyPrice(rooms,day,rates.index,rates.toCommercial)
 if(quote.kind!=="ready")return <span className={modern.dailyRate} title="Sin tarifa de calendario completa">—</span>
 const full=formatCurrency(quote.min,rates.currency,{maximumFractionDigits:2}),mixed=quote.min!==quote.max,format=new Intl.NumberFormat("en",{notation:"compact",maximumFractionDigits:0}),short=(rates.currency==="USD"?"US$":"$")+format.format(quote.min).replace(".",","),title=(mixed?"Desde ":"")+full+(mixed?" hasta "+formatCurrency(quote.max,rates.currency,{maximumFractionDigits:2}):"")+" · "+rates.taxLabel+" · tarifa del calendario por noche, no cotización"
 return <span className={modern.dailyRate} title={title} aria-label={title}><span className={modern.compactRate}>{mixed?"≥":""}{short}</span><span className={modern.fullRate}>{mixed?"≥":""}{full}</span></span>
}
export function InventoryStrip({days,rooms,reservations,today,settings,grid,covers,rates,groupName,collapsed=false,onToggle,disabled=false}){
 if(!groupName&&!settings.showAvailability&&!settings.showOccupancy)return null
 const showRate=Boolean(groupName&&settings.showDailyRates)
 return <div className={groupName?g.groupRow:c.inventoryRow} data-planning-inventory={groupName?"group":"total"} data-planning-rates={showRate?"true":"false"}><div className={groupName?g.groupLabel:c.inventoryLabel}>{groupName?<button type="button" className={g.groupToggle} onClick={onToggle} disabled={disabled} aria-expanded={!collapsed} title={disabled?"Finalizá la selección o limpiá la búsqueda para plegar":(collapsed?"Expandir ":"Plegar ")+groupName}><span aria-hidden="true">{collapsed?"›":"⌄"}</span><b>{groupName}</b></button>:<b>Habitaciones libres</b>}<small>{rooms.length}</small></div><div className={groupName?g.groupDays:c.inventoryDays} style={grid}>{days.map(day=>{const x=planningDayInventory(rooms,reservations,day,covers),weekend=settings.shadeWeekends&&[0,6].includes(fromKey(day).getDay()),label=x.free+" libres · "+x.sold+" reservadas · "+x.blocked+" bloqueadas · "+x.occupancy+"% ocupación reservada";return <div key={day} title={label} aria-label={label} style={divider} data-planning-stock-cell data-planning-day={day===today?"today":weekend?"weekend":"weekday"} className={[groupName?g.groupDay:"",x.free===0&&settings.showAvailability?c.soldOut:"",weekend?c.inventoryWeekend:"",day===today?t.todayInventory:""].join(" ")}><span className={modern.inventoryNumbers}>{settings.showAvailability&&<b>{x.free}</b>}{settings.showOccupancy&&<small>{x.occupancy}%</small>}</span>{showRate&&<DailyRate rooms={rooms} day={day} rates={rates}/>}</div>})}</div></div>
}
