"use client"
import {useEffect,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import {commercialPriceFromNet,netPriceFromCommercial} from "../../core/priceTax"
import {notifyPms} from "../../core/pmsFeedback.mjs"
import {usePendingChanges} from "../../core/SaveChanges"
import CategoryPeriods from"./CategoryPeriods"
import s from "./rates.module.css"

export default function OccupancyRates({propertyId,categories,rooms,pricing,taxes,canTemplate,onDirty}){
 const [data,setData]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[version,reload]=useState(0)
 const [selected,select]=useState(""),[age,setAge]=useState(null),[draft,setDraft]=useState(null)
 const category=categories.includes(selected)?selected:categories[0],currency=pricing.rateCurrency
 const [period,setPeriod]=useState(null)
 const dirty=!!period||age!==null||!!draft
 function reset(){setPeriod(null);setAge(null);setDraft(null);setError("")}
 usePendingChanges("occupancy-rates",dirty,reset)
 useEffect(()=>{onDirty(dirty);return()=>onDirty(false)},[dirty,onDirty])
 useEffect(()=>{
  let live=true
  setError("")
  Promise.all([
   supabase.from("hl_reception_child_policy").select("free_through_months").eq("property_id",propertyId).maybeSingle(),
   supabase.from("hl_room_occupancy_rates").select("*").eq("property_id",propertyId)
  ]).then(([policy,rates])=>{
   if(!live)return
   if(policy.error||rates.error)throw Error()
   setData({years:Math.floor((policy.data?.free_through_months??36)/12),rows:rates.data})
  }).catch(()=>{if(live)setError("No se pudo consultar la configuración de ocupación.")})
  return()=>{live=false}
 },[propertyId,version])
 if(!data)return error?<p role="alert">{error} <button onClick={()=>reload(v=>v+1)}>Reintentar</button></p>:<p>Cargando ocupación…</p>
 const saved=data.rows.find(x=>x.category===category)
 const sizes=rooms.filter(r=>r.tipo?.trim()===category).map(r=>Number(r.capacidad)||1)
 const max=Math.max(1,...sizes)
 const initial={enabled:false,adults_included:Math.min(2,max),children_included:0,adult_net:0,child_net:0,valid_from:"",valid_to:"",currency}
 const edit=draft||(saved?{...saved,adult_net:commercialPriceFromNet(saved.adult_net,taxes),child_net:commercialPriceFromNet(saved.child_net,taxes)}:initial)
 const field=k=>({value:edit[k]??"",onChange:e=>setDraft({...edit,[k]:e.target.value})})
 const years=age??data.years
 async function save(e){
  e.preventDefault()
  if(busy)return
  setBusy(true);setError("")
  try{
   if(age!==null){
    const {error}=await supabase.from("hl_reception_child_policy").upsert({property_id:propertyId,free_through_months:years<0?-1:years*12}).select("property_id").single()
    if(error)throw error
    setData({...data,years})
   }else{
    const row={property_id:propertyId,category,currency,enabled:edit.enabled,adults_included:+edit.adults_included,children_included:+edit.children_included,adult_net:netPriceFromCommercial(+edit.adult_net,taxes),child_net:netPriceFromCommercial(+edit.child_net,taxes),valid_from:edit.valid_from||null,valid_to:edit.valid_to||null}
    const {data:updated,error}=await supabase.from("hl_room_occupancy_rates").upsert(row,{onConflict:"property_id,category"}).select("*").single()
    if(error)throw error
    setData({...data,rows:[...data.rows.filter(x=>x.category!==category),updated]})
   }
   reset();notifyPms("Configuración guardada para nuevas reservas de recepción.")
  }catch{setError("No se guardaron los cambios. Revisá los importes, las fechas y tus permisos.")}
  finally{setBusy(false)}
 }
 function actions(label){return <div className={s.toolbar}><button type="button" onClick={reset}>Descartar</button><button type="submit" className={s.primary}>{label}</button></div>}
 return <section className={s.panel}>
 <h3>Ocupación y adicionales</h3>
 <p>Para nuevas reservas de recepción. Las reservas confirmadas conservan su precio.</p>
 <form onSubmit={save}><fieldset disabled={busy||!!period||!!draft||!canTemplate} style={{border:0,padding:0}}>
 <legend><b>Menores que comparten cama</b></legend>
 <div className={s.planFields}><label className={s.field}>Sin cargo y sin plaza propia
 <select value={years} onChange={e=>setAge(+e.target.value)}><option value="-1">Todos ocupan plaza</option>
 {Array.from({length:18},(_,i)=><option key={i} value={i}>{i===0?"Menores de 1 año":i===1?"Hasta 1 año inclusive":"Hasta "+i+" años inclusive"}</option>)}</select></label></div>
 <p>Se toma la edad cumplida al ingresar. Se admite un menor sin plaza por adulto. Los demás necesitan plaza y se les aplica la tarifa de menores.</p>
 {age!==null&&actions("Guardar política")}
 </fieldset></form>
 <hr/>
 {category&&<form onSubmit={save}><fieldset disabled={busy||!!period||age!==null} style={{border:0,padding:0}}>
 <legend><b>Tarifa por categoría</b></legend>
 <div className={s.planFields}>
 <label className={s.field}>Categoría<select value={category} disabled={!!draft} onChange={e=>select(e.target.value)}>{categories.map(c=><option key={c} value={c}>{c}{data.rows.some(r=>r.category===c&&r.enabled)?" · Activa":""}</option>)}</select>
 <small>Capacidad por habitación · {[...new Set(sizes)].join(" / ")} plazas</small></label>
 <label><input type="checkbox" checked={edit.enabled} onChange={e=>setDraft({...edit,enabled:e.target.checked})}/> Aplicar adicionales</label></div>
 {edit.currency!==currency?<p>Los importes están en {edit.currency}. <button type="button" onClick={()=>setDraft(initial)}>Volver a cargar en {currency}</button></p>:<>
 <p>El precio base cubre las plazas incluidas de cada grupo. Solo se cobra el excedente. La capacidad de la habitación se mantiene.</p>
 {["adult","child"].map((k,i)=><div key={k} className={s.planFields}>
 <label className={s.field}>{i?"Menores incluidos con plaza":"Adultos incluidos"}<input required type="number" min="0" max={max} {...field(i?"children_included":"adults_included")}/></label>
 <label className={s.field}>Precio final por {i?"menor":"adulto"} extra y noche · {currency}<input required type="number" min="0" step="0.01" {...field(k+"_net")}/></label></div>)}
 <div className={s.planFields}><label className={s.field}>Primera noche · opcional<input type="date" {...field("valid_from")}/></label><label className={s.field}>Última noche · opcional<input type="date" min={edit.valid_from||undefined} {...field("valid_to")}/></label></div>
 <p>Sin fechas, rige todo el año. Podés agregar temporadas con precios diferentes. Si el plan tiene un adicional propio, se usa ese importe una sola vez.</p>
 {draft&&actions("Guardar categoría")}</>}
 </fieldset></form>}
 {category&&<CategoryPeriods key={category} {...{propertyId,category,taxes,currency,edit,max,setPeriod,period}} locked={busy||!!draft||age!==null}/>}
 {error&&<p role="alert">{error}</p>}
 </section>
}
