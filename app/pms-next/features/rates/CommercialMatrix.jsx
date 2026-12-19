import {quotaAt} from "./planBatch.mjs"
import {Fragment,useEffect,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import {resolveNight} from "./rateMatrixModel.mjs"
import {ruleFor,nightPrice} from "./commercialRules.mjs"
import {roomType} from "./rateCalendarUtils.mjs"
import {boardLabel} from "./boardBasis.mjs"
import {availabilitySummary} from "./availabilitySummary.mjs"
import {rowLabels} from "./matrixEdits.mjs"
import GridCell from "./GridCell"
import PmsIcon from "../../components/shell/PmsIcons"
import ui from "./matrix.module.css"

export function useCommercialMatrix(propertyId,enabled,ready){
 const [state,setState]=useState(null)
 useEffect(()=>{
  let live=true
  setState(null)
  if(!ready||!enabled)return
  const query=table=>supabase.from(table).select("*").eq("property_id",propertyId).limit(1000)
  Promise.all([query("hotel_direct_rate_plans").eq("active",true).order("name"),query("hl_rate_periods"),query("hl_room_occupancy_rates").eq("enabled",true)]).then(([p,r,b])=>{
   if([p,r,b].some(x=>x.error||x.data.length>=1000))throw Error()
   if(live)setState({propertyId,plans:p.data,rules:[...r.data,...b.data]})
  }).catch(()=>{if(live)setState({propertyId,error:true})})
  return()=>{live=false}
 },[propertyId,enabled,ready])
 return state?.propertyId===propertyId?state:null
}

export default function CommercialMatrix({state,filters,mode,dates,filtered,index,physical,holds,displayPrice,editablePrice,currency,today,go,disabled,canEdit,edit,expansion,beginCategory}){
 const [fold,setFold]=useState({})
 const a=Number(filters.adults),k=Number(filters.children)
 const valid=Number.isInteger(a)&&Number.isInteger(k)&&a>0&&k>=0&&a+k<=20&&filters.children!==""
 const byPlan=mode==="byPlan"
 const plans=[{id:"base",name:"Tarifa base"},...(state?.plans||[])].filter(p=>!filters.plans.length||filters.plans.includes(p.id))
 const matches=(p,t)=>!p.room_type||p.room_type.trim().toLowerCase()===t.toLowerCase()
 const types=[...new Set(filtered.map(roomType))]
 const categories=types.filter(t=>plans.some(p=>matches(p,t))).map(t=>{
  const units=filtered.filter(r=>roomType(r)===t)
  const groupBlocks=holds.filter(b=>b.room_type?.trim().toLowerCase()===t.toLowerCase())
  const days=dates.map(day=>{
   const cells=units.map(room=>({...resolveNight(room,day,index),room}))
   const inventory=availabilitySummary(day,units,{groupBlocks},physical,index,today)
   return {day,cells,...inventory,rule:ruleFor(state?.rules||[],t,day)}
  })
  return {t,days,units}
 })
 const row=(name,days,fn)=><tr key={name} className={ui.line}><th scope="row">{name}</th>{days.map(c=><td data-past={c.day<today} key={c.day}>{fn(c)}</td>)}</tr>
 const formatter=new Intl.NumberFormat("es-AR",{maximumFractionDigits:2})
 const price=n=>n==null?"—":formatter.format(Number(editablePrice(n)))
 function derived({day,cells,rule},plan){
  if(plan&&(day<plan.valid_from||day>plan.valid_to))return <td key={day} title="Fuera de vigencia">—</td>
  if(plan?.closed_dates?.includes(day))return <td key={day} data-blocked="true">Cerrado</td>
  if(plan&&quotaAt(plan,day)===0)return <td key={day} data-blocked="true">Sin cupo</td>
  if(!valid)return <td key={day}>—</td>
  if(rule&&rule.currency!==currency||plan&&(plan.currency&&plan.currency!==currency||plan.extra_guest_net>0&&plan.extra_guest_currency!==currency))return <td key={day}>Moneda</td>
  const values=cells.filter(x=>Number(x.room.capacidad??1)>=a+k&&!x.row?.stop_sell).map(x=>nightPrice(x.price,plan,rule,a,k)).filter(n=>n!=null)
  if(!values.length)return <td key={day} title="Sin precio, sin capacidad o venta cerrada">—</td>
  const lo=Math.min(...values),hi=Math.max(...values)
  return <td key={day} data-past={day<today} title={"Calculado para "+a+" adultos y "+k+" menores · "+displayPrice(lo)+(lo===hi?"":" a "+displayPrice(hi))}><b>{price(lo)}</b>{lo!==hi&&<small>hasta {price(hi)}</small>}</td>
 }
 function heading(key,name,count,days){
  const open=fold[key]??expansion.all
  return <tr className={ui.group}><th scope="row"><button type="button" aria-expanded={open} onClick={()=>setFold(v=>({...v,[key]:!open}))}><span aria-hidden="true">{open?"⌄":"›"}</span> {name} {count!=null&&<small>({count})</small>}</button></th>
   {dates.map((d,i)=><td key={d} data-past={d<today} title={days?"Inventario físico libre · "+name+" · "+d:undefined}>{days&&d>=today?days[i].free:""}</td>)}</tr>
 }
 function grid(category,p){
  const {t,days}=category
  const base=p.id==="base",title=byPlan?t:p.name
  const available=d=>d>=p.valid_from&&d<=p.valid_to
  const open=fold[p.id+":"+t]??true
  const extras=filters.extras&&base
  return <Fragment key={t+":"+p.id}>
   <tr className={ui.rate}><th scope="row"><div>
    <button type="button" aria-expanded={open} onClick={()=>setFold(v=>({...v,[p.id+":"+t]:!open}))} title={title+boardLabel(p.board_basis)}><span aria-hidden="true">{open?"⌄":"›"}</span> {title}</button>
    {!base&&<button disabled={disabled||edit.batching} title={"Editar "+p.name+" en Planes y paquetes"} aria-label={"Editar plan "+p.name} onClick={()=>go("plans",p.id)}><PmsIcon name="sliders" size={14}/></button>}
   </div></th>
   {base?days.map(c=><GridCell key={c.day} field="price" category={t} {...c} {...{edit,canEdit,today,disabled}}/>):days.map(c=>derived(c,p))}
   </tr>
   {open&&(base?<>{filters.allocation&&row("Asignadas para venta",days,({day,cells})=>{
    const count=cells.filter(n=>!n.row?.stop_sell).length
    return <button type="button" className={ui.planToggle} title="Unidades sin cierre de venta, incluidas las ocupadas. El límite es el inventario físico." aria-label={"Asignadas para venta · "+t+" · "+day+" · "+count} disabled={!canEdit||disabled||edit.batching||day<today} onClick={()=>beginCategory({rooms:category.units},day,count)}>{count}</button>
   })}{Object.keys(rowLabels).filter(f=>f!=="price"&&filters[f]).map(field=><tr className={ui.line} key={field}><th scope="row">{rowLabels[field]}</th>
   {days.map(c=><GridCell key={c.day} field={field} category={t} {...c} {...{edit,canEdit,today,disabled}}/>)}</tr>)}
   {filters.stock&&row("Inventario restante",days,c=>c.day<today?"—":c.free)}
   {filters.bookable&&row("Vendibles · 1 noche",days,c=>c.day<today?"—":c.bookable)}
   {filters.holds&&row("Cupos de grupos",days,c=>c.held)}
   {filters.seasons&&row("Temporada",days,c=>[...new Set(c.cells.map(x=>x.row?.season_name).filter(Boolean))].join(", ")||"—")}
   {extras&&row("Incluidos · ad. / men.",days,c=>c.rule?c.rule.adults_included+" / "+c.rule.children_included:"—")}
   {extras&&row("Adulto adicional",days,c=>c.rule?.currency===currency?price(c.rule.adult_net):"—")}
   {extras&&row("Menor adicional",days,c=>c.rule?.currency===currency?price(c.rule.child_net):"—")}
   {filters.quote&&<tr className={ui.line}><th scope="row">Total · {a} ad. / {k} men.</th>{days.map(c=>derived(c,null))}</tr>}
   </>:<>
    {filters.stop_sell&&row("Venta cerrada · plan",days,({day})=>!available(day)?"—":<button className={ui.planToggle} disabled={disabled||edit.batching||day<today} aria-pressed={p.closed_dates.includes(day)} aria-label={"Venta cerrada · "+p.name+" · "+day} onClick={()=>edit.openPlan(p,day)}><span className={ui.check}>{p.closed_dates.includes(day)?"✓":""}</span></button>)}
    {filters.min_stay&&row("Estadía mínima",days,c=>available(c.day)?p.min_nights:"—")}
    {filters.max_stay&&row("Estadía máxima",days,c=>available(c.day)?p.max_nights:"—")}
    {filters.advance&&row("Anticipación mín. / máx.",days,c=>available(c.day)?p.min_advance+" / "+p.max_advance:"—")}
    {filters.quota&&row("Cupo diario del plan",days,c=>available(c.day)?quotaAt(p,c.day)??"Sin tope":"—")}
   </>)}
  </Fragment>
 }
 if(!categories.length)return <tr><th scope="row">Sin coincidencias</th></tr>
 return byPlan?plans.map(p=>{
  const list=categories.filter(c=>matches(p,c.t))
  if(!list.length)return null
  return <Fragment key={p.id}>{heading(p.id,p.name+boardLabel(p.board_basis))}{(fold[p.id]??expansion.all)&&list.map(c=>grid(c,p))}</Fragment>
 }):categories.map(c=><Fragment key={c.t}>{heading(c.t,c.t,c.units.length,c.days)}{(fold[c.t]??expansion.all)&&plans.filter(p=>matches(p,c.t)).map(p=>grid(c,p))}</Fragment>)
}
