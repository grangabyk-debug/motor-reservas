import{Fragment,useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{resolveNight}from"./rateMatrixModel.mjs"
import{ruleFor,nightPrice}from"./commercialRules.mjs"
import{boardLabel}from"./boardBasis.mjs"
import s from"./rates.module.css"
import ui from"./commercial.module.css"

export function useCommercialMatrix(propertyId,enabled,ready){
 const [state,setState]=useState(null)
 useEffect(()=>{
  let live=true
  setState(null)
  if(!ready||!enabled)return
  const query=(table,fields="*")=>supabase.from(table).select(fields).eq("property_id",propertyId).limit(1000)
  Promise.all([query("hotel_direct_rate_plans").eq("active",true).order("name"),query("hl_rate_periods"),query("hl_room_occupancy_rates").eq("enabled",true)]).then(([p,r,b])=>{
   if([p,r,b].some(x=>x.error||x.data.length>=1000))throw Error()
   if(live)setState({propertyId,plans:p.data,rules:[...r.data,...b.data]})
  }).catch(()=>{if(live)setState({propertyId,error:true})})
  return()=>{live=false}
 },[propertyId,enabled,ready])
 return state?.propertyId===propertyId?state:null
}
export function CommercialControls({state,filters,setFilters,go,disabled}){
 const field=k=>({value:filters[k],onChange:e=>setFilters({...filters,[k]:e.target.value})})
 return <fieldset className={ui.bar} disabled={disabled}>
 <label>Plan<select {...field("plan")}><option value="">Todos los activos</option><option value="base">Tarifa base</option>{state?.plans?.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select></label>
 <label>Adultos<input type="number" min="1" max="20" {...field("adults")}/></label>
 <label>Menores con plaza<input type="number" min="0" max="19" {...field("children")}/></label>
 {Object.entries({extras:"Adicionales",stock:"Inventario",seasons:"Temporadas",conditions:"Condiciones"}).map(([k,name])=><label key={k}><input type="checkbox" checked={filters[k]} onChange={()=>setFilters({...filters,[k]:!filters[k]})}/>{name}</label>)}
 <button onClick={()=>go("occupancy")}>Editar adicionales</button><button onClick={()=>go("plans")}>Editar planes</button>
 <small>Precios finales por noche para la ocupación indicada. El rango muestra diferencias entre unidades. Nueva reserva verifica fechas, cupo y códigos antes de confirmar.</small>
 </fieldset>
}
export default function CommercialMatrix({state,filters,mode,dates,filtered,index,physical,holds,displayPrice,compactPrice,compact,currency,today,go,disabled}){
 const msg=t=><tr><th colSpan={dates.length+1}>{t}</th></tr>
 if(!state||state.error)return msg(state?"No se pudo cargar la vista comercial. Actualizá la matriz.":"Cargando tarifas…")
 const a=Number(filters.adults),k=Number(filters.children)
 if(!Number.isInteger(a)||!Number.isInteger(k)||a<1||k<0||a+k>20||filters.children==="")return msg("Completá la ocupación de 1 a 20 plazas.")
 const types=[...new Set(filtered.map(r=>r.tipo?.trim()).filter(Boolean))]
 const plans=[{id:"base",name:"Tarifa base"},...state.plans].filter(p=>!filters.plan||filters.plan===p.id)
 const matches=(p,t)=>!p.room_type||p.room_type.trim().toLowerCase()===t.toLowerCase()
 const categories=types.map(t=>{
  const units=filtered.filter(r=>r.tipo?.trim()===t)
  const days=dates.map(day=>{
   const cells=units.map(r=>({...resolveNight(r,day,index),room:r}))
   const free=cells.filter(x=>!physical.get(day)?.has(String(x.room.id))&&!["mantenimiento","fuera_servicio"].includes(x.room.estado)).length
   const group=holds.filter(b=>b.room_type?.trim()===t&&b.arrival_date<=day&&b.departure_date>day).reduce((n,h)=>n+Number(h.quantity),0)
   return {day,cells,free,group,rule:ruleFor(state.rules,t,day)}
  })
  return {t,days}
 })
 const row=(name,cells,fn,style=ui.line)=><tr key={name} className={style}><th scope="row">{name}</th>{cells.map(c=><td key={c.day}>{fn(c)}</td>)}</tr>
 const price=n=>n==null?"—":compact?compactPrice(n):displayPrice(n)
 function grid({t,days},p){
  const plan=p?.id==="base"?null:p
  const title=mode==="byPlan"?t:p.name
  return <Fragment key={t+":"+p.id}>
  <tr className={ui.line}><th scope="row" title={title+boardLabel(plan?.board_basis)}>{title}</th>{days.map(({day,cells,rule})=>{
   const closed=plan&&(day<p.valid_from||day>p.valid_to||p.closed_dates?.includes(day))
   if(closed)return <td key={day} title="Fuera de vigencia o cierre del plan">—</td>
   if(rule&&rule.currency!==currency||plan&&(plan.currency&&plan.currency!==currency||plan.extra_guest_net>0&&plan.extra_guest_currency!==currency))return <td key={day}>Moneda</td>
   const values=cells.filter(x=>x.room.capacidad>=a+k&&!x.row?.stop_sell).map(x=>nightPrice(x.price,plan,rule,a,k)).filter(n=>n!=null)
   if(!values.length)return <td key={day} title="Sin precio, sin capacidad o venta cerrada">—</td>
   const lo=Math.min(...values),hi=Math.max(...values)
   return <td key={day} title={title+" · "+day+" · "+displayPrice(lo)+(lo===hi?"":" a "+displayPrice(hi))}><b>{price(lo)}</b>{lo!==hi&&<small>hasta {price(hi)}</small>}</td>
  })}</tr>
  {plan&&filters.conditions&&row("Mín. / máx. noches",days,({day})=>day<p.valid_from||day>p.valid_to?"—":p.min_nights+" / "+p.max_nights)}
  {plan&&filters.conditions&&row("Anticipación · días",days,({day})=>day<p.valid_from||day>p.valid_to?"—":p.min_advance+" / "+p.max_advance)}
  {plan&&filters.conditions&&row("Cupo diario",days,({day})=>day<p.valid_from||day>p.valid_to?"—":p.closed_dates?.includes(day)?"Cerrado":p.daily_quota??"Sin tope")}
  </Fragment>
 }
 function inventory({days}){
  return <>
   {filters.stock&&row("Libres físicas",days,c=>c.day<today?"—":c.free)}
   {filters.stock&&row("Cupos grupales",days,c=>c.group||"—")}
   {filters.seasons&&row("Temporada",days,c=>[...new Set(c.cells.map(x=>x.row?.season_name).filter(Boolean))].join(", ")||"—")}
   {filters.extras&&row("Incluidos · ad. / men.",days,c=>c.rule?c.rule.adults_included+" / "+c.rule.children_included:"—")}
   {filters.extras&&row("Adulto adicional",days,c=>price(c.rule?.adult_net))}
   {filters.extras&&row("Menor adicional",days,c=>price(c.rule?.child_net))}
  </>
 }
 const heading=(name,dest)=><tr className={s.category}><th colSpan={dates.length+1}><button disabled={disabled} onClick={()=>go(dest)}>{name}</button></th></tr>
 if(!plans.length)return msg("Actualizá el filtro de planes.")
 return mode==="byPlan"?plans.map(p=><Fragment key={p.id}>{heading(p.name+boardLabel(p.board_basis),p.id==="base"?"templates":"plans")}{categories.filter(x=>matches(p,x.t)).map(c=><Fragment key={c.t}>{grid(c,p)}{p.id==="base"&&inventory(c)}</Fragment>)}</Fragment>):categories.map(c=><Fragment key={c.t}>{heading(c.t,"templates")}{inventory(c)}{plans.filter(p=>matches(p,c.t)).map(p=>grid(c,p))}</Fragment>)
}
