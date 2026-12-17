import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{commercialPriceFromNet}from"../../core/priceTax"
import ui from"./commercial.module.css"
export default function PackageEditor({propertyId,form,change,taxes,currency}){
 const [products,setProducts]=useState(null),[day,setDay]=useState("")
 useEffect(()=>{
  let live=true
  supabase.from("hotel_charge_catalog").select("id,name,amount,charge_mode").eq("property_id",propertyId).eq("active",true).in("charge_mode",["per_person_night","per_night"]).gt("amount",0).order("name").then(({data,error})=>{if(live)setProducts(error?false:data)})
  return()=>{live=false}
 },[propertyId])
 const chosen=form.package_items||[],closed=form.closed_dates||[]
 return <>
 <h5>Servicios incluidos en el precio</h5>
 <div className={ui.bar}>
 {products===null?"Consultando productos…":!products?"No se pudo consultar el catálogo.":!products.length?"Creá un servicio por noche o por persona y noche en Productos.":null}
 {[...(products||[]),...chosen.filter(x=>products&&!products.some(p=>p.id===x.id))].map(x=>{
  const checked=chosen.some(y=>y.id===x.id)
  return <label key={x.id}><input type="checkbox" checked={checked} onChange={()=>change("package_items",checked?chosen.filter(y=>y.id!==x.id):[...chosen,x])}/>{x.name} · {currency} {commercialPriceFromNet(x.amount,taxes)} {x.charge_mode==="per_night"?"por noche":"por plaza y noche"}</label>
 })}
 {!!chosen.length&&form.price_mode==="percent"&&Number(form.value)<0&&<label><input type="checkbox" checked={form.protect_meals} onChange={e=>change("protect_meals",e.target.checked)}/>Mantener el importe de los servicios al descontar el alojamiento</label>}
 <small>El precio del paquete debe incluir los servicios. Las plazas incluyen a los menores con cama propia. Al guardar se toman los valores actuales del catálogo.</small>
 </div>
 <h5>Cierres exclusivos del plan</h5>
 <div className={ui.bar}><label>Noche<input type="date" value={day} onChange={e=>setDay(e.target.value)}/></label>
 <button type="button" disabled={!day||closed.includes(day)||day<form.valid_from||day>form.valid_to} onClick={()=>{change("closed_dates",[...closed,day].sort());setDay("")}}>Cerrar noche</button>
 {closed.map(d=><button type="button" key={d} onClick={()=>change("closed_dates",closed.filter(x=>x!==d))}>{d} · Reabrir</button>)}
 </div></>
}
