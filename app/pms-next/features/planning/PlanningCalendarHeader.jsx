"use client"
import{useMemo,useState}from"react"
import {withGroupStock} from "./starterStay.mjs"
import{planningDayInventory}from"./planningInventoryModel.mjs"
import{planningDayMoves,planningDailyPrice,planningOccupancyText}from"./planningCalendarPresentation.mjs"
import{formatCurrency}from"../../core/currency"
import RoomOrderSelect from"../../components/shell/RoomOrderSelect"
import PmsViewportDialog from"../../components/system/PmsViewportDialog"
import GridIcon from"./PlanningGridIcons"
import s from"./planningCalendarPresentation.module.css"
import c from"./planningCanvas.module.css"
import g from"./planningInventory.module.css"

const weekday=new Intl.DateTimeFormat("es-AR",{weekday:"short",timeZone:"UTC"})
const fullDate=new Intl.DateTimeFormat("es-AR",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"})
const fromKey=day=>new Date(day+"T12:00:00Z")
const dayKind=(day,today,settings)=>day===today?"today":settings.shadeWeekends&&[0,6].includes(fromKey(day).getUTCDay())?"weekend":"weekday"
const countLabel=(n,label)=>n+" "+label+(n===1?"":"s")
const labelStock=x=>countLabel(x.free,"libre")+" · "+(x.firm?x.firm+" en cupo firme · ":"")+countLabel(x.sold,"reservada")+" · "+countLabel(x.blocked,"bloqueada")+" · "+planningOccupancyText(x)+" de ocupación"

function DayDetail({fact,onClose,onSelect}){
 const{day,stock,arrivals,departures}=fact
 return <PmsViewportDialog label="Movimientos del día" width={460} onClose={onClose}>
  <section className={s.agenda}>
   <header><h3>{fullDate.format(fromKey(day))}</h3><button type="button" aria-label="Cerrar movimientos" onClick={onClose}><GridIcon name="close"/></button></header>
   <p>{labelStock(stock)}</p>
   {[[arrivals,"Entradas","arrival"],[departures,"Salidas","departure"]].map(([moves,label,icon])=><div key={icon}>
    <h4><GridIcon name={icon}/>{label} · {moves.length}</h4>
    {moves.map(({item,room,key})=><button key={key} type="button" onClick={()=>{onClose();onSelect(item)}}><span>{item.nombre_huesped||"Huésped"}</span><small>Hab. {room.nombre}</small><GridIcon name="next" size={14}/></button>)}
   </div>)}
  </section>
 </PmsViewportDialog>
}

export function PlanningDateHeader({groupInventory,onGroupDay,property,days,today,settings,rooms,reservations,covers,grid,onReference,roomOrder,setRoomOrder,roomQuery,setRoomQuery,onSelect,disabled}){
 const[selectedDay,setSelectedDay]=useState(null)
 const facts=useMemo(()=>days.map(day=>({day,stock:withGroupStock(planningDayInventory(rooms,reservations,day,covers),groupInventory?.counts?.[day]),...planningDayMoves(reservations,rooms,day)})),[days,rooms,reservations,covers,groupInventory?.counts])
 const detail=facts.find(fact=>fact.day===selectedDay)
 return <>
  <div className={c.dayRow} data-planning-day-row>
   <div className={s.corner}>
    <div className={s.property}><b>{property?.name||"Habitaciones"}</b>{groupInventory?.failed?<span role="alert" title="Cupos sin actualizar. Volvé a cargar el Planning.">⚠</span>:null}<button type="button" onClick={onReference} title="Referencias del Planning" aria-label="Ver referencias del Planning"><GridIcon name="info" size={15}/></button></div>
    <label className={s.roomSearch}><GridIcon name="search" size={14}/><input type="search" aria-label="Buscar habitación" value={roomQuery} onChange={e=>setRoomQuery(e.target.value)} placeholder="Habitación"/></label>
    <RoomOrderSelect value={roomOrder} onChange={setRoomOrder} disabled={disabled} className={s.order}/>
   </div>
   <div className={c.days} style={grid}>{facts.map(({day,stock,arrivals,departures})=>{
    const quota=groupInventory?.counts?.[day],date=fromKey(day),label=fullDate.format(date)+" · "+labelStock(stock)+" · "+countLabel(arrivals.length,"entrada")+" y "+countLabel(departures.length,"salida")
    return <div key={day} data-planning-date-cell data-planning-day={dayKind(day,today,settings)} data-day-key={day} title={label}>
     <button className={s.date} type="button" aria-label={label+" · Ver movimientos"} onClick={()=>setSelectedDay(day)} disabled={disabled}>
      <small>{weekday.format(date).replace(".","")}</small>
      <b>{date.getUTCDate()}</b>
      {(settings.showDayStats||settings.showOccupancy)?<span className={s.occupancy}>{planningOccupancyText(stock)}</span>:null}
      <span className={s.stats}>
       {settings.showAvailability?<span className={s.free} data-empty={stock.free===0}><GridIcon name="bed" size={12}/>{stock.free}</span>:null}
       {settings.showDayStats&&(arrivals.length>0||departures.length>0)?<span className={s.moves} title={arrivals.length+" entradas · "+departures.length+" salidas"}><i>↓{arrivals.length}</i><i>↑{departures.length}</i></span>:null}
      </span>
     </button>
     {quota&&onGroupDay?<button type="button" disabled={disabled} className={s.quota} aria-label={fullDate.format(date)+" · "+quota.total+" cupos de grupos, "+quota.firm+" firmes y "+quota.tentative+" tentativos"} title={quota.firm+" firmes · "+quota.tentative+" tentativos · Ver grupos"} onClick={()=>onGroupDay(day)}><GridIcon name="users" size={12}/>{quota.total}</button>:null}
    </div>
   })}</div>
  </div>
  {detail&&!disabled?<DayDetail fact={detail} onClose={()=>setSelectedDay(null)} onSelect={onSelect}/>:null}
 </>
}

const abbreviate=new Intl.NumberFormat("en",{notation:"compact",maximumFractionDigits:0})
function DailyRate({rooms,day,rates}){
 if(!rates||rates.loading)return <span className={s.dailyRate} title="Cargando tarifas">…</span>
 if(rates.error)return <span className={s.dailyRate} title="No se pudieron consultar las tarifas">—</span>
 const quote=planningDailyPrice(rooms,day,rates.index,rates.toCommercial)
 if(quote.kind!=="ready")return <span className={s.dailyRate} title="Sin tarifa de calendario completa">—</span>
 const full=formatCurrency(quote.min,rates.currency,{maximumFractionDigits:2}),mixed=quote.min!==quote.max,short=(rates.currency==="USD"?"US$":"$")+abbreviate.format(quote.min),title=(mixed?"Desde ":"")+full+(mixed?" hasta "+formatCurrency(quote.max,rates.currency,{maximumFractionDigits:2}):"")+" · "+rates.taxLabel+" · tarifa por noche del calendario"
 const amount=(mixed?"≥":"")+full.replace(/\s/g,"")
 return <span className={s.dailyRate} title={title} aria-label={title} data-long={amount.length>9}><span className={s.compactRate}>{mixed?"≥":""}{short}</span><span className={s.fullRate}>{amount}</span></span>
}
export function InventoryStrip({groupInventory,days,rooms,reservations,today,settings,grid,covers,rates,groupName,includePending=true,collapsed=false,onToggle,disabled=false}){
 const holds=includePending?groupInventory?.byType?.get(rooms[0]?.tipo):null
 const stock=useMemo(()=>days.map(day=>withGroupStock(planningDayInventory(rooms,reservations,day,covers,includePending),holds?.[day])),[days,rooms,reservations,covers,includePending,holds])
 return <div className={g.groupRow} data-planning-inventory="group" data-planning-rates={settings.showDailyRates}>
  <div className={g.groupLabel}>
   <button type="button" className={g.groupToggle} onClick={onToggle} disabled={disabled} aria-expanded={!collapsed} title={disabled?"Terminá la selección o búsqueda para plegar":(collapsed?"Desplegar ":"Plegar ")+groupName+" · "+rooms.length+" habitaciones"}>
    <GridIcon name="bed" size={16}/><b>{groupName}</b><GridIcon name={collapsed?"next":"down"} size={13}/>
   </button>
  </div>
  <div className={g.groupDays} style={grid}>{days.map((day,index)=>{
   const x=stock[index],label=groupName+" · "+labelStock(x)
   return <div key={day} title={label} aria-label={label} data-planning-stock-cell data-planning-day={dayKind(day,today,settings)} className={g.groupDay}>
    {settings.showAvailability||settings.showOccupancy?<span className={s.inventoryNumbers} data-empty={x.free===0}>
     {settings.showAvailability?<><GridIcon name="bed" size={13}/><b>{x.free}</b></>:null}{settings.showOccupancy?<small>{x.occupancy}%</small>:null}
    </span>:null}
    {settings.showDailyRates&&<DailyRate rooms={rooms} day={day} rates={rates}/>}
   </div>
  })}</div>
 </div>
}
