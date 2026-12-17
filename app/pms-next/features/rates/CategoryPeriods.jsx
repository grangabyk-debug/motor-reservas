import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{commercialPriceFromNet,netPriceFromCommercial}from"../../core/priceTax"
import s from"./rates.module.css"
import ui from"./commercial.module.css"

export default function CategoryPeriods({propertyId,category,taxes,currency,edit,locked,max,setPeriod,period}){
 const [rows,setRows]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false)
 useEffect(()=>{
  let live=true
  supabase.from("hl_rate_periods").select("*").eq("property_id",propertyId).eq("category",category).order("valid_from").then(({data,error})=>{
   if(live){if(error)setError("No se pudieron leer las temporadas.");else setRows(data)}
  })
  return()=>{live=false}
 },[propertyId,category])
 const field=k=>({value:period[k]??"",onChange:e=>setPeriod({...period,[k]:e.target.value})})
 async function save(e){
  e.preventDefault()
  if(busy)return
  setBusy(true);setError("")
  try{
   const row={label:period.label.trim(),property_id:propertyId,category,currency,valid_from:period.valid_from,valid_to:period.valid_to,adult_net:netPriceFromCommercial(+period.adult_net,taxes),child_net:netPriceFromCommercial(+period.child_net,taxes),adults_included:+period.adults_included,children_included:+period.children_included}
   const table=supabase.from("hl_rate_periods")
   const {data,error}=await (period.id?table.update(row).eq("id",period.id).eq("property_id",propertyId):table.insert(row)).select("*").single()
   if(error)throw error
   setRows([...rows.filter(x=>x.id!==data.id),data].sort((a,b)=>a.valid_from.localeCompare(b.valid_from)))
   setPeriod(null)
  }catch(e){setError(e.code==="23P01"?"Las fechas se superponen con otra temporada de esta categoría.":"No se guardó el intervalo. Revisá los datos y tus permisos.")}
  finally{setBusy(false)}
 }
 return <section><h4>Temporadas de adicionales · {category}</h4>
 <p>Estas fechas tienen prioridad sobre la regla habitual, incluso si esa regla está desactivada. Fuera de los intervalos se usa la configuración habitual.</p>
 {rows?.map(x=><div key={x.id} className={s.templateRow}><b>{x.label}</b><span>{x.valid_from} a {x.valid_to} · {x.currency}</span>
 <button type="button" disabled={!!period||locked} onClick={()=>setPeriod({...x,adult_net:x.currency===currency?commercialPriceFromNet(x.adult_net,taxes):"",child_net:x.currency===currency?commercialPriceFromNet(x.child_net,taxes):""})}>Editar</button></div>)}
 {period?<form onSubmit={save}><fieldset disabled={busy} className={ui.bar}>
 <label>Nombre<input required maxLength={80} {...field("label")}/></label>
 <label>Desde<input type="date" required {...field("valid_from")}/></label>
 <label>Última noche<input type="date" min={period.valid_from||undefined} required {...field("valid_to")}/></label>
 <label>Adultos incluidos<input type="number" min="0" max={max} required {...field("adults_included")}/></label>
 <label>Menores incluidos<input type="number" min="0" max={max} required {...field("children_included")}/></label>
 {["adult_net","child_net"].map((key,i)=><label key={key}>{i?"Menor":"Adulto"} extra · {currency}<input style={{width:120}} required type="number" min="0" step=".01" {...field(key)}/></label>)}
 <button type="button" onClick={()=>{setPeriod(null);setError("")}}>Descartar</button><button className={s.primary}>Guardar temporada</button></fieldset></form>:
 <button type="button" disabled={locked||!rows||edit.currency!==currency} onClick={()=>setPeriod({...edit,id:null,label:"",valid_from:"",valid_to:""})}>Agregar temporada</button>}
 {error&&<p role="alert">{error}</p>}</section>
}
