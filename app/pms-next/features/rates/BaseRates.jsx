import {useState} from "react"
import RoomOrderSelect from "../../components/shell/RoomOrderSelect"
import {groupRoomsForView,sortRoomTypesByHotelCategory} from "../../core/roomOrder"
import {resolveNight} from "./rateMatrixModel.mjs"
import {dateLabel} from "./rateCalendarUtils.mjs"
import Seasons from "./Seasons"
import s from "./rates.module.css"
import ui from "./matrix.module.css"
export default function BaseRates({dates,rooms,types,index,ready,setDraft,canEdit,draft,template,saving,today,beginBaseInterval,canTemplate,setTemplate,displayPrice,editablePrice,roomOrder,setRoomOrder,templateGroups}){
 const groups=groupRoomsForView(rooms,"category")
 const [choice,setChoice]=useState("")
 const g=groups.find(x=>x.name===choice)||groups[0]
 const locked=!!draft||!!template||!!saving
 const references=(items,kind)=>items.map(item=>{
  const price=Number((kind==="type"?item.base_price:item.precio)??0),name=kind==="type"?item.name:item.nombre
  return <div className={s.templateRow} key={item.id}><b>{name}{item.activa===false&&<small> · Inactiva</small>}</b><span>{displayPrice(price)}</span><button disabled={!canTemplate||locked} onClick={()=>setTemplate({kind,id:item.id,name,value:editablePrice(price)})}>Editar</button></div>
 })
 if(!ready)return <p>Cargando…</p>
 return <section className={s.panel}>
 <div className={s.templateHeader}><h3>Tarifas base</h3><small>{dateLabel(dates[0])} – {dateLabel(dates.at(-1))}</small></div>
 {g&&<><div className={ui.baseBar}>
 <label>Tipo de habitación <select value={g.name} disabled={locked} onChange={e=>setChoice(e.target.value)}>{groups.map(x=><option key={x.key} value={x.name}>{x.name} ({x.rooms.length})</option>)}</select></label>
 {canEdit&&<><button disabled={locked} onClick={()=>beginBaseInterval(g,"copy")}>Copiar intervalo</button>
 <button disabled={locked} className={s.primary} onClick={()=>beginBaseInterval(g)}>＋ Añadir intervalo</button></>}
 </div>
 <Seasons dates={dates} rooms={g.rooms} index={index} setDraft={setDraft} locked={!canEdit||locked} today={today}/>
 <div className={ui.baseDays}>{dates.map(d=>{
  const nights=g.rooms.map(r=>resolveNight(r,d,index)),prices=nights.map(n=>n.price).filter(v=>v!=null)
  const missing=nights.length-prices.length,closed=nights.filter(n=>n.row?.stop_sell).length
  return <button key={d} disabled={locked||!canEdit||d<today} onClick={()=>beginBaseInterval(g,"price",d)}>
  <small>{dateLabel(d)}</small><b>{!prices.length?"Sin tarifa":(Math.min(...prices)!==Math.max(...prices)?"Desde ":"")+displayPrice(Math.min(...prices))}</b>
  <small>{missing?missing+" sin precio":closed?closed+" cerradas":g.rooms.length+" con tarifa"}</small></button>
 })}</div></>}
 <details className={ui.references}><summary>Precios de referencia por categoría y habitación</summary>
 <p>Se usan para generar precios iniciales. Editarlos conserva las tarifas comerciales del calendario.</p>
 <h4>Categorías</h4>{references(sortRoomTypesByHotelCategory(types),"type")}
 <h4 className={s.roomHeading}>Habitaciones <RoomOrderSelect compact value={roomOrder} onChange={setRoomOrder} disabled={locked}/></h4>
 {templateGroups.map(group=><div key={roomOrder+":"+(group.key||group.name)} className={s.templateGroup}>{!group.flat&&<h5>{group.name} · {group.rooms.length} hab.</h5>}{references(group.rooms,"room")}</div>)}
 </details></section>
}
