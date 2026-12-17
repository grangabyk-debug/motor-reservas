"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{codeOf,offerQuery,propose,fits,writeChoices}from"./roomPlanModel.mjs"
import s from"./roomPlans.module.css"

export function StayParty({draft,setDraft}){
 const minors=Number(draft.minorCount||0),adults=Math.max(1,Number(draft.guests||1)-minors)
 if(draft.quoteId)return <label>Huéspedes<input readOnly value={draft.guests}/></label>
 function change(a,m){setDraft(d=>({...d,guests:a+m,minorCount:m,roomMinors:{},minorLayout:null}))}
 return <><label>Adultos<input type="number" min="1" value={adults} onChange={e=>change(Math.max(1,Math.floor(+e.target.value)),minors)}/></label>
 <label>Menores<input type="number" min="0" value={minors} onChange={e=>change(adults,Math.max(0,Math.floor(+e.target.value)))}/></label>
 <label>Código promocional (opcional)<input maxLength={40} value={draft.directPlanCode||""} onChange={e=>setDraft(d=>({...d,directPlanCode:e.target.value.toUpperCase(),explicitPlans:{},planReview:[]}))}/></label></>
}
const modes={automatic:"Automática",suggested:"Sugerida",code:"Con código",manual:"Manual"}
export default function ReservationDirectPlanPicker({propertyId,draft,setDraft,rooms,request,policies,format,nights,blocked}){
 const [manual,showManual]=useState({})
 const [result,setResult]=useState(null),[retry,setRetry]=useState(0)
 const {key,rooms:lines,ready}=request,code=codeOf(draft)
 const layout=JSON.stringify([draft.minorCount,lines.map(r=>[r.id,r.guests])])
 useEffect(()=>{
  if(blocked||draft.minorCount==null||ready||!lines.length)return
  setDraft(d=>{
   if(!d||d.minorLayout===layout)return d
   let left=Number(d.minorCount),roomMinors={}
   for(const r of lines){const count=Math.min(left,r.guests);roomMinors[r.id]=String(count);left-=count}
   return {...d,minorLayout:layout,roomMinors}
  })
 },[layout,ready,blocked,setDraft])
 useEffect(()=>{
  if(blocked||!ready)return
  let live=true
  setResult(null)
  setDraft(d=>d?{...d,planKey:null}:d)
  const timer=setTimeout(async()=>{
   try{
    const query=offerQuery(propertyId,draft,lines)
    const {data,error}=query.rooms.length?await supabase.rpc("hl_reception_room_offers",query):{data:{}}
    if(error||!data)throw Error()
    if(!live)return
    setDraft(d=>{
     if(!d)return d
     const explicit=d.explicitPlans||{}
     const {chosen,review}=propose(lines,data,explicit,code)
     return writeChoices(d,key,chosen,explicit,review)
    })
    setResult({key,data})
   }catch{if(live)setResult({key,error:true})}
  },250)
  return ()=>{live=false;clearTimeout(timer)}
 },[propertyId,key,ready,blocked,retry,setDraft])
 if(blocked)return draft.quoteId?<p>Se respeta el importe del presupuesto.</p>:<p>Descuento manual vigente. <button type="button" onClick={()=>setDraft(d=>({...d,discountType:"none",discountValue:0,planKey:null}))}>Quitar descuento y ver planes</button></p>
 if(!ready)return <p role="status">Distribuí los {draft.guests} huéspedes{draft.minorCount!=null?" (incluidos "+draft.minorCount+" menores)":""} entre las habitaciones para ver las tarifas.</p>
 if(result?.key!==key)return <p role="status">Consultando tarifas y cupos…</p>
 if(result.error)return <div role="alert">No pudimos consultar los planes. <button type="button" onClick={()=>setRetry(n=>n+1)}>Reintentar</button> <button type="button" onClick={()=>{setDraft(d=>writeChoices(d,key,{},Object.fromEntries(lines.map(r=>[r.id,null]))));setResult({key,data:{}})}}>Continuar con tarifa base</button></div>
 const offers=result.data,chosen=draft.roomPlans||{},review=draft.planReview||[]
 function select(id,plan,all=false){
  const next={...chosen,[id]:plan},explicit={...draft.explicitPlans,[id]:plan}
  const resolved=new Set([id])
  if(all)for(const r of lines){
   const same=offers[r.id]?.find(x=>x.id===plan.id)
   if(same&&fits(same,next,r.id)){next[r.id]=same;explicit[r.id]=same;resolved.add(r.id)}
  }
  setDraft(d=>writeChoices(d,key,next,explicit,review.filter(k=>!resolved.has(k))))
 }
 return <section className={s.box} aria-label="Tarifas por habitación">
 <b>Tarifas por estadía · {nights} {nights===1?"noche":"noches"}</b>
 {code&&!lines.some(r=>offers[r.id]?.some(p=>p.application==="code"))&&<p role="status">El código {code} no tiene ofertas para esta selección. Revisalo en Origen y fechas.</p>}
 {review.length>0&&<p role="alert">Un plan ya no está disponible. Volvé a elegir una tarifa para las habitaciones indicadas.</p>}
 {lines.map(r=>{
  const options=offers[r.id]||[],selected=chosen[r.id],name=rooms.find(x=>String(x.id)===r.id)?.nombre
  const base=Number(options[0]?.base_total??r.rate*nights)
  return <fieldset key={r.id}><legend>{name} · {r.guests} huéspedes {review.includes(r.id)?"· Revisar":""}</legend>
  {[null,...options.filter(p=>p.application!=="manual"||manual[r.id]||p.id===selected?.id)].map(p=>{
   const active=!review.includes(r.id)&&(!p?!selected:selected?.id===p.id),available=fits(p,chosen,r.id)
   const policy=policies.find(x=>x.id===p?.policy_id)
   return <label key={p?.id||"base"} data-active={active}>
    <input type="radio" name={"plan-"+r.id} checked={active} disabled={!available||!!p?.policy_id&&!policy} onChange={()=>select(r.id,p)}/>
    <span>{p?.name||(r.manual?"Tarifa manual":"Tarifa base")}
    {p&&<small>{modes[p.application]}{policy?" · "+policy.name:""}{!available?" · Cupo agotado o política incompatible":p.policy_id&&!policy?" · Política no disponible":""}</small>}</span>
    <strong>{format(p?.net_total??base)}{p&&p.net_total<base&&<small>Ahorrás {format(base-p.net_total)}</small>}</strong>
   </label>
  })}
  {options.some(p=>p.application==="manual"&&p.id!==selected?.id)&&<button type="button" aria-expanded={!!manual[r.id]} onClick={()=>showManual(m=>({...m,[r.id]:!m[r.id]}))}>{manual[r.id]?"Ocultar":"Ver"} tarifas manuales</button>}
  {selected&&lines.some(x=>x.id!==r.id&&chosen[x.id]?.id!==selected.id&&offers[x.id]?.some(q=>q.id===selected.id&&fits(q,chosen,x.id)))&&<button type="button" onClick={()=>select(r.id,selected,true)}>Aplicar a las demás compatibles</button>}
  </fieldset>
 })}
 {draft.planPolicy&&<small>La política del plan se aplica a toda la reserva.</small>}
 </section>
}
