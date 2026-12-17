"use client"
import{useEffect,useState,useCallback}from"react"
import{supabase}from"../../../../lib/supabase"
import{reservationOrigins}from"../../core/reservationOrigins.mjs"
import{notifyPms}from"../../core/pmsFeedback.mjs"
import{usePendingChanges,SaveChanges}from"../../core/SaveChanges"
import{validateChannelCost}from"../reports/channelCommissionModel.mjs"
import s from"./settings.module.css"
import o from"./reservationOrigins.module.css"

export default function ChannelCostsPanel({propertyId,sources,canEdit}){
 const[rows,setRows]=useState([]),[form,setForm]=useState(null),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState("")
 const load=useCallback(async()=>{setLoading(true);setError("");try{const{data,error}=await supabase.from("hotel_channel_costs").select("id,channel_name,currency,commission_percent,fixed_fee_per_reservation,active,updated_at").eq("property_id",propertyId).order("channel_name").order("currency");if(error)throw error;setRows(data||[])}catch(e){setError(e.message||"No se pudieron cargar las comisiones.")}finally{setLoading(false)}},[propertyId])
 useEffect(()=>{load()},[load])
 usePendingChanges("settings",Boolean(form),()=>setForm(null))
 let names=[];try{names=reservationOrigins(sources).filter(x=>x.kind==="third_party"&&x.active).map(x=>x.name)}catch{}
 const choose=()=>setForm({channel_name:names[0]||"",currency:"ARS",commission_percent:"0",fixed_fee_per_reservation:"0",active:true})
 async function save(){if(!form||!canEdit||saving)return;setSaving(true);setError("");try{const data=validateChannelCost(form);let result;if(form.id){result=await supabase.from("hotel_channel_costs").update({...data,updated_at:new Date().toISOString()}).eq("property_id",propertyId).eq("id",form.id).eq("updated_at",form.updated_at).select("id").maybeSingle()}else{if(!names.includes(data.channel_name))throw Error("Elegí un origen intermediario activo.");result=await supabase.from("hotel_channel_costs").insert({...data,property_id:propertyId}).select("id").single()}if(result.error||!result.data?.id)throw result.error||Error("El registro cambió. Cerrá el editor y recargá.");setForm(null);await load();notifyPms("Comisión del canal guardada.")}catch(e){setError(e.message||"No se pudo guardar.")}finally{setSaving(false)}}
 return <section className={s.panel} style={{marginTop:12}}><h2>Comisiones de intermediarios</h2><p className={s.panelIntro}>Reglas por origen y moneda. El informe de comisiones estima el costo sobre alojamiento neto, más un fijo por reserva. No genera egresos ni modifica el precio del huésped. La comisión informada por una OTA debe conciliarse con su liquidación.</p>
 {canEdit&&!form&&<button type="button" className={s.primary} disabled={loading||!names.length} onClick={choose}>Nueva regla de comisión</button>}
 {form&&<div className={o.add}><label>Origen<select disabled={!!form.id} value={form.channel_name} onChange={e=>setForm({...form,channel_name:e.target.value})}>{[...new Set([form.channel_name,...names].filter(Boolean))].map(n=><option key={n}>{n}</option>)}</select></label><label>Moneda<select disabled={!!form.id} value={form.currency} onChange={e=>setForm({...form,currency:e.target.value})}><option>ARS</option><option>USD</option></select></label><label>Comisión (%)<input type="number" min="0" max="100" step=".01" value={form.commission_percent} onChange={e=>setForm({...form,commission_percent:e.target.value})}/></label><label>Fijo por reserva<input type="number" min="0" step=".01" value={form.fixed_fee_per_reservation} onChange={e=>setForm({...form,fixed_fee_per_reservation:e.target.value})}/></label><label><input type="checkbox" checked={form.active} onChange={e=>setForm({...form,active:e.target.checked})}/> Activa</label><button type="button" disabled={saving} onClick={()=>setForm(null)}>Cancelar</button><SaveChanges className={s.primary} dirty busy={saving} onClick={save} label="Guardar regla"/></div>}
 {error&&<p role="alert" className={s.error}>{error}{!form&&<button type="button" onClick={load}>Reintentar</button>}</p>}{loading?<p className={s.fieldHint}>Cargando reglas…</p>:rows.length?rows.map(x=><div className={o.item} key={x.id}><div><b>{x.channel_name} · {x.currency}</b><p className={s.fieldHint}>{x.commission_percent}% + {Number(x.fixed_fee_per_reservation).toFixed(2)} fijo · {x.active?"Activa":"Inactiva"}</p></div>{canEdit&&<button type="button" disabled={saving||!!form} onClick={()=>setForm({...x})}>Editar</button>}</div>):<p className={s.fieldHint}>No hay comisiones configuradas.</p>}</section>
}
