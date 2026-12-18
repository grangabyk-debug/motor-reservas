"use client"
import{useEffect,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{notifyPms}from"../../core/pmsFeedback.mjs"
import{usePendingChanges}from"../../core/SaveChanges"
import{commercialPriceFromNet,netPriceFromCommercial}from"../../core/priceTax"
import{resolveNight,dateWindow}from"./rateMatrixModel.mjs"
import ui from"./planEditor.module.css"
import s from"./rates.module.css"
import{boards,boardLabel}from"./boardBasis.mjs"
import PlanDirectory from "./PlanDirectory"
import PackageEditor from"./PackageEditor"
import{ruleFor,packageCost}from"./commercialRules.mjs"
const fields="created_at,package_items,protect_meals,closed_dates,board_basis,application_mode,id,name,public_name,active,room_type,price_mode,value,currency,valid_from,valid_to,min_nights,max_nights,min_advance,max_advance,promo_code,cancellation_policy_id,daily_quota,included_guests,extra_guest_net,extra_guest_currency"
const empty=today=>({package_items:[],closed_dates:[],protect_meals:false,board_basis:"unspecified",application_mode:"suggested",name:"",public_name:"",active:false,room_type:"",price_mode:"percent",value:"-10",valid_from:today,valid_to:today,min_nights:"1",max_nights:"365",min_advance:"0",max_advance:"365",promo_code:"",cancellation_policy_id:"",daily_quota:"",included_guests:"1",extra_guest_net:"0",extra_guest_currency:null})
export default function DirectRatePlans({propertyId,categories,today,pricing,taxes,onDirty,calendar,initialId}){
 const[rows,setRows]=useState([]),[form,setForm]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[loading,setLoading]=useState(true),[version,setVersion]=useState(0),[policies,setPolicies]=useState([])
 const lock=useRef(false)
 usePendingChanges("direct-rate-plans",Boolean(form),()=>setForm(null))
 useEffect(()=>{onDirty(Boolean(form));return()=>onDirty(false)},[Boolean(form),onDirty])
 useEffect(()=>{let active=true;setLoading(true);setError("");setRows([]);supabase.from("hotel_direct_rate_plans").select(fields).eq("property_id",propertyId).order("name").limit(501).then(r=>{if(!active)return;if(r.error)throw r.error;if(r.data.length>500)throw Error("Se superó el límite de esta vista.");setRows(r.data||[])}).catch(e=>{if(active)setError(e.message||"No se pudieron cargar los planes.")}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[propertyId,version])
 useEffect(()=>{let active=true;setPolicies([]);supabase.from("hotel_cancellation_policies").select("id,name,prepayment_required,visible_in_booking_engine").eq("property_id",propertyId).eq("active",true).is("archived_at",null).order("name").then(r=>{if(!active)return;if(r.error)setError(r.error.message);else setPolicies(r.data||[])});return()=>{active=false}},[propertyId])
 function edit(row,preset={}){setError("");setForm(row?{...row,application_mode:row.promo_code?"code":row.application_mode,room_type:row.room_type||"",promo_code:row.promo_code||"",cancellation_policy_id:row.cancellation_policy_id||"",daily_quota:row.daily_quota??"",extra_guest_net:String(commercialPriceFromNet(row.extra_guest_net||0,taxes)),value:row.price_mode!=="percent"?String(signed(row.value,taxes)):String(row.value)}:{...empty(today),...preset})}
 const opened=useRef(false)
 useEffect(()=>{if(!initialId||loading||opened.current)return
  const target=rows.find(row=>row.id===initialId)
  if(target){opened.current=true;edit(target)}
 },[initialId,loading,rows])
 const change=(key,value)=>setForm(f=>({...f,[key]:value}))
 async function save(e){e.preventDefault();if(lock.current||!form)return;lock.current=true;setBusy(true);setError("");try{
 if(!form.name.trim()||!form.public_name.trim())throw Error("Completá ambos nombres del plan.")
 if(+form.max_nights<+form.min_nights||+form.max_advance<+form.min_advance)throw Error("Los máximos deben ser iguales o mayores a los mínimos.")
 if(form.price_mode==="percent"&&(+form.value<=-100||+form.value>500))throw Error("El porcentaje debe ser mayor que −100 y como máximo 500.")
 const value=Number(form.value);if(form.value===""||!Number.isFinite(value)||form.price_mode==="fixed"&&value<=0)throw Error("Ingresá un precio válido.");
 if(form.active&&/no reembolsable/i.test(form.public_name+" "+form.name)&&!form.cancellation_policy_id)throw Error("Elegí una política no reembolsable antes de activar el plan.")
 if(form.application_mode==="code"&&!form.promo_code.trim())throw Error("Ingresá el código de la promoción.")
 if(form.price_mode==="delta"&&!value)throw Error("El ajuste por noche debe ser distinto de cero.")
 if(form.application_mode==="automatic"&&form.cancellation_policy_id)throw Error("Para cambiar de política, usá un plan sugerido o manual.")
 const {id}=form,payload={package_items:form.package_items,closed_dates:form.closed_dates,protect_meals:form.protect_meals,board_basis:form.board_basis,application_mode:form.promo_code.trim()?"code":form.application_mode,name:form.name.trim(),public_name:form.public_name.trim(),active:form.active,room_type:form.room_type||null,price_mode:form.price_mode,value:form.price_mode!=="percent"?Math.sign(value)*netPriceFromCommercial(Math.abs(value),taxes):value,currency:form.price_mode!=="percent"?form.currency||pricing.rateCurrency:null,valid_from:form.valid_from,valid_to:form.valid_to,min_nights:Number(form.min_nights),max_nights:Number(form.max_nights),min_advance:Number(form.min_advance),max_advance:Number(form.max_advance),promo_code:form.promo_code.trim().toUpperCase()||null,cancellation_policy_id:form.cancellation_policy_id||null,daily_quota:form.daily_quota===""?null:Number(form.daily_quota),included_guests:Number(form.included_guests),extra_guest_net:netPriceFromCommercial(Number(form.extra_guest_net)||0,taxes),extra_guest_currency:Number(form.extra_guest_net)>0?(form.extra_guest_currency||pricing.rateCurrency):null};
 if(payload.active&&payload.extra_guest_net>0&&payload.extra_guest_currency!==pricing.rateCurrency)throw Error("Actualizá el cargo adicional a la moneda vigente.");
 if(payload.price_mode!=="percent"&&payload.currency!==pricing.rateCurrency&&payload.active)throw Error("Este plan está en otra moneda. Cambiá el precio a la moneda vigente antes de activarlo.");
 const r=id?await supabase.from("hotel_direct_rate_plans").update(payload).eq("property_id",propertyId).eq("id",id).select("id").single():await supabase.from("hotel_direct_rate_plans").insert({...payload,property_id:propertyId}).select("id").single();
 if(r.error||!r.data)throw r.error||Error("No se confirmó el guardado.");setForm(null);notifyPms("Plan guardado.");setVersion(v=>v+1)
 }catch(e){setError(e.code==="42501"?"No se pudo guardar. Revisá que tengas permiso para administrar tarifas en esta propiedad.":e.code==="23505"?"Ya existe un plan con estos datos. Revisá el nombre y el código.":e.message||"No se pudo guardar el plan.")}finally{lock.current=false;setBusy(false)}}
 return <section className={s.panel}>
 {error&&<p role="alert" className={s.editorError}>{error}</p>}
 {!form&&<PlanDirectory {...{rows,today,loading,busy,edit,policies,pricing,modes,error}} amount={value=>signed(value,taxes)} templates={<select aria-label="Crear desde una plantilla" disabled={busy||loading} value="" onChange={e=>{const [name,config]=templates[e.target.value];edit(null,{name,public_name:name,valid_to:dateWindow(today,365).at(-1),...config})}}><option value="" disabled>Crear desde plantilla</option>{templates.map(([name],i)=><option key={name} value={i}>{name}</option>)}</select>}/>}
 {form&&<form className={`${s.planForm} ${ui.editor}`} onSubmit={save}><h4>{form.id?"Editar plan":"Nuevo plan tarifario"}</h4><h5>Identificación y aplicación</h5><div className={s.planFields}><label className={s.field}>Nombre interno<input required maxLength={120} value={form.name} onChange={e=>change("name",e.target.value)}/></label><label className={s.field}>Nombre visible al huésped<input required maxLength={120} value={form.public_name} onChange={e=>change("public_name",e.target.value)}/></label><label className={s.field}>Aplicación en recepción<select value={form.application_mode} onChange={e=>{const mode=e.target.value;setForm(f=>({...f,application_mode:mode,promo_code:mode==="code"?f.promo_code:""}))}}>{Object.entries(modes).map(([id,label])=><option value={id} key={id}>{label}</option>)}</select><small>{help[form.application_mode]}</small></label></div><h5>Precio y alcance</h5><div className={s.planFields}><label className={s.field}>Tipo de tarifa<select value={form.price_mode} onChange={e=>setForm(f=>({...f,price_mode:e.target.value,value:"",currency:pricing.rateCurrency}))}><option value="percent">Derivada · porcentaje sobre base</option><option value="delta">Ajuste por noche · importe</option><option value="fixed">Independiente · precio fijo por noche</option></select></label><label className={s.field}>{form.price_mode==="fixed"?"Precio final por noche · "+(form.currency||pricing.rateCurrency):form.price_mode==="delta"?"Ajuste por noche (negativo = descuento) · "+pricing.rateCurrency:"Ajuste porcentual (negativo = descuento)"}<input type="number" required step=".01" value={form.value} onChange={e=>change("value",e.target.value)}/></label>{form.price_mode!=="percent"&&form.currency&&form.currency!==pricing.rateCurrency&&<button type="button" onClick={()=>setForm(f=>({...f,currency:pricing.rateCurrency,value:""}))}>Cambiar a {pricing.rateCurrency} y recargar importe</button>}<label className={s.field}>Régimen de comidas<select value={form.board_basis} onChange={e=>change("board_basis",e.target.value)}>{Object.entries(boards).map(([key,text])=><option key={key} value={key}>{text}</option>)}</select><small>Incluí las comidas en el precio del plan. El régimen se informa al huésped y no suma otro cargo.</small></label><label className={s.field}>Categoría<select value={form.room_type} onChange={e=>change("room_type",e.target.value)}><option value="">Todas</option>{[...new Set([...categories,...(form.room_type?[form.room_type]:[])])].map(v=><option key={v}>{v}</option>)}</select></label><label className={s.field}>Código promocional<input required={form.application_mode==="code"} maxLength={40} pattern="[A-Za-z0-9_-]{0,40}" value={form.promo_code} onChange={e=>{const code=e.target.value.toUpperCase();setForm(f=>({...f,promo_code:code,application_mode:"code"}))}}/></label></div><h5>Vigencia y condiciones</h5><div className={s.planFields}><label className={s.field}>Desde<input type="date" required value={form.valid_from} onChange={e=>change("valid_from",e.target.value)}/></label><label className={s.field}>Hasta (última noche)<input type="date" required min={form.valid_from} value={form.valid_to} onChange={e=>change("valid_to",e.target.value)}/></label>{[["min_nights","Estadía mínima",1],["max_nights","Estadía máxima",1],["min_advance","Antelación mínima (días)",0],["max_advance","Antelación máxima (días)",0]].map(([k,label,min])=><label key={k} className={s.field}>{label}<input type="number" step="1" required min={min} max="365" value={form[k]} onChange={e=>change(k,e.target.value)}/></label>)}<label className={s.field}>Política de cancelación<select value={form.cancellation_policy_id} onChange={e=>change("cancellation_policy_id",e.target.value)}><option value="">Política habitual</option>{form.cancellation_policy_id&&!policies.some(p=>p.id===form.cancellation_policy_id)&&<option value={form.cancellation_policy_id}>Política anterior · revisar</option>}{policies.map(p=><option key={p.id} value={p.id}>{p.name}{!p.visible_in_booking_engine||p.prepayment_required?" · sólo recepción":""}</option>)}</select></label><label className={s.field}>Cupo por noche (vacío = sin límite)<input type="number" min="1" max="10000" step="1" value={form.daily_quota} onChange={e=>change("daily_quota",e.target.value)}/></label></div><PackageEditor {...{propertyId,form,change,taxes}} currency={pricing.rateCurrency}/><h5>Ocupación y adicionales</h5><p>En recepción se usan los adicionales de la categoría. Si indicás un cargo propio del plan, reemplaza esos adicionales y se aplica por plaza extra.</p><div className={s.planFields}><label className={s.field}>Huéspedes incluidos por habitación<input type="number" min="1" max="20" step="1" required value={form.included_guests} onChange={e=>change("included_guests",e.target.value)}/></label><label className={s.field}>Cargo final por huésped adicional / noche · {form.extra_guest_currency||pricing.rateCurrency}<input type="number" min="0" step=".01" required value={form.extra_guest_net} onChange={e=>change("extra_guest_net",e.target.value)}/></label>{form.extra_guest_currency&&form.extra_guest_currency!==pricing.rateCurrency&&<button type="button" onClick={()=>setForm(f=>({...f,extra_guest_currency:pricing.rateCurrency,extra_guest_net:"0"}))}>Actualizar moneda del cargo adicional</button>}</div><label><input type="checkbox" checked={form.active} onChange={e=>change("active",e.target.checked)}/> Habilitar plan (motor y recepción según sus condiciones)</label><p>Un plan fijo se deja de ofrecer si cambia la moneda base, hasta actualizar su precio. El cupo limita ventas del plan, no reserva habitaciones exclusivamente. El cargo adicional aplica por persona, sin diferenciar edades. Las políticas con prepago o no visibles no se ofrecen online. No se combina con vouchers. No modifica reservas ya creadas.</p><Preview {...{propertyId,calendar,form,taxes,pricing}}/><div className={s.toolbar}>{error&&<strong role="alert" className={s.editorError}>{error}</strong>}<button type="submit" className={s.primary} disabled={busy}>Guardar plan</button><button type="button" disabled={busy} onClick={()=>setForm(null)}>Cancelar</button></div></form>}
</section>
}

const signed=(n,taxes)=>Math.sign(n)*commercialPriceFromNet(Math.abs(n),taxes)
const modes={automatic:"Automática",suggested:"Sugerida",manual:"Manual",code:"Con código"}
const help={automatic:"Se elige el menor total automático si mejora la base sin cambiar la política.",suggested:"Recepción ve la propuesta y decide si la aplica.",manual:"Disponible para selección expresa.",code:"Solo se ofrece al ingresar el código."}
const templates=[
 ...["breakfast","half","full","inclusive"].map(board_basis=>[boards[board_basis],{board_basis,price_mode:"delta",value:""}]),
 ["Estadía prolongada",{min_nights:"3",value:"-20",application_mode:"automatic"}],
 ["Reserva anticipada",{min_advance:"30"}],["Último momento",{max_advance:"2"}],
 ["No reembolsable",{application_mode:"manual"}],["Convenio de empresa",{application_mode:"code"}],["Promoción con código",{application_mode:"code",value:"-15"}]
]
function Preview({propertyId,calendar,form,taxes,pricing}){
 const [room,setRoom]=useState(""),[start,setStart]=useState(""),[adults,setAdults]=useState(1),[children,setChildren]=useState(0)
 const guests=adults+children
 const [rules,setRules]=useState(null)
 useEffect(()=>{
  let live=true
  Promise.all(["hl_rate_periods","hl_room_occupancy_rates"].map(t=>supabase.from(t).select("*").eq("property_id",propertyId))).then(rows=>{if(live)setRules(rows.some(x=>x.error)?false:rows.flatMap(x=>x.data))})
  return()=>{live=false}
 },[propertyId])
 const {rooms,dates,index}=calendar,eligible=rooms.filter(r=>!form.room_type||r.tipo===form.room_type)
 const sample=eligible.find(r=>String(r.id)===room)||eligible[0],days=dates.filter(d=>d>=form.valid_from&&d<=form.valid_to)
 const from=days.includes(start)?start:days[0],n=Math.max(1,Number(form.min_nights)||1)
 const values=sample&&from?days.slice(days.indexOf(from),days.indexOf(from)+n).map(day=>resolveNight(sample,day,index).price):[]
 const v=Number(form.value),charge=Math.max(0,guests-Number(form.included_guests))*Number(form.extra_guest_net)
 const cat=sample?.tipo?.trim(),rule=rules&&rules.find(r=>r.category===cat&&r.currency!==pricing.rateCurrency)
 const extras=values.map((p,i)=>{
  const day=days[days.indexOf(from)+i]
  const rule=ruleFor(rules||[],cat,day)
  if(!rule||rule.valid_from&&day<rule.valid_from||rule.valid_to&&day>rule.valid_to)return 0
  return commercialPriceFromNet(Math.max(0,adults-rule.adults_included)*rule.adult_net+Math.max(0,children-rule.children_included)*rule.child_net,taxes)
 })
 const calendarPrices=values.map(p=>commercialPriceFromNet(p??0,taxes))
 const base=calendarPrices.map((p,i)=>p+extras[i]),offer=calendarPrices.map((p,i)=>(form.price_mode==="percent"?p*(1+v/100)-(v<0&&form.protect_meals?commercialPriceFromNet(packageCost(form,guests),taxes)*v/100:0):form.price_mode==="fixed"?v:p+v)+(Number(form.extra_guest_net)>0?charge:extras[i]))
 const total=a=>a.reduce((x,y)=>x+y,0).toLocaleString("es-AR",{style:"currency",currency:pricing.rateCurrency})
 return <section style={{width:"100%",paddingBlock:10}}><b>Simulación con el calendario · {n} noches</b>
 <div className={s.planFields}><label className={s.field}>Habitación<select value={sample?.id||""} onChange={e=>setRoom(e.target.value)}>{eligible.map(r=><option value={r.id} key={r.id}>{r.nombre}</option>)}</select></label>
 <label className={s.field}>Entrada<select value={from||""} onChange={e=>setStart(e.target.value)}>{days.map(day=><option key={day}>{day}</option>)}</select></label>
 <label className={s.field}>Adultos<input type="number" min="1" value={adults} onChange={e=>setAdults(Math.max(1,Math.floor(+e.target.value)))}/></label><label className={s.field}>Menores con plaza<input type="number" min="0" value={children} onChange={e=>setChildren(Math.max(0,Math.floor(+e.target.value)))}/></label></div>
 <p>{rules===null?"Consultando adicionales…":!rules||rule&&rule.currency!==pricing.rateCurrency?"Revisá los adicionales y la moneda de la categoría.":guests>sample?.capacidad?"La ocupación supera la capacidad de esta habitación.":days.slice(days.indexOf(from),days.indexOf(from)+n).some(d=>form.closed_dates?.includes(d))?"Plan cerrado en las fechas elegidas.":values.length===n&&values.every(p=>Number(p)>0)&&offer.every(p=>p>0)&&form.value!==""?"Base "+total(base)+" · Plan "+total(offer):"Revisá el importe y que el calendario visible tenga precios para toda la estadía."}</p>
 <small>Estimación con adicionales por ocupación. La disponibilidad, las restricciones y el cupo se verifican en Nueva reserva. Los planes activos también pueden publicarse en el motor directo. Para una tarifa no reembolsable, elegí la política correspondiente.</small></section>
}

