"use client"

import{useCallback,useEffect,useMemo,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{finalPriceFromNet,netPriceFromCommercial,normalizeTaxSettings}from"../../core/priceTax"
import s from"./services.module.css"

const CATEGORY_LABEL={parking:"Cochera",pet:"Mascotas",extra:"Extra",service:"Servicio",fee:"Cargo"}
const MODE_LABEL={per_stay:"Por estadía",per_night:"Por noche",per_unit:"Por unidad",per_person:"Por persona",per_person_night:"Por persona/noche"}

function Icon({name,size=16}){const p={width:size,height:size,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:"1.9",strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":true};if(name==="plus")return <svg {...p}><path d="M12 5v14M5 12h14"/></svg>;if(name==="edit")return <svg {...p}><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z"/></svg>;return <svg {...p}><circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/></svg>}

export default function ServicesWorkspace({propertyId,property,categoryScope=null}){
  const canManage=["owner","manager","revenue"].includes(property?.role)
  const[items,setItems]=useState([])
  const[settings,setSettings]=useState({})
  const[query,setQuery]=useState("")
  const[status,setStatus]=useState("all")
  const[form,setForm]=useState(null)
  const[loading,setLoading]=useState(true)
  const[saving,setSaving]=useState(false)
  const[error,setError]=useState("")

  const load=useCallback(async()=>{if(!propertyId)return;setLoading(true);setError("");try{const[itemRes,settingsRes]=await Promise.all([supabase.from("hotel_charge_catalog").select("id,name,category,amount,charge_mode,active,sort_order,created_at,updated_at").eq("property_id",propertyId).order("sort_order").order("name"),supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle()]);if(itemRes.error)throw itemRes.error;if(settingsRes.error)throw settingsRes.error;setItems(itemRes.data||[]);setSettings(settingsRes.data?.settings||{})}catch(err){setError(err?.message||"No se pudo cargar el catálogo.")}finally{setLoading(false)}},[propertyId])
  useEffect(()=>{load()},[load])
  useEffect(()=>{if(typeof window==="undefined")return;const handler=event=>{if(String(event.detail?.propertyId)===String(propertyId)&&event.detail?.settings)setSettings(event.detail.settings)};window.addEventListener("hl:property-settings-updated",handler);return()=>window.removeEventListener("hl:property-settings-updated",handler)},[propertyId])

  const taxes=normalizeTaxSettings({...settings.taxes,price_tax_mode:"tax_included"}),currency=settings.preferences?.currency||"ARS"
  const scoped=useMemo(()=>categoryScope?items.filter(item=>item.category===categoryScope):items,[items,categoryScope]);const visible=useMemo(()=>scoped.filter(item=>(status==="all"||(status==="active"?item.active:!item.active))&&(!query.trim()||`${item.name} ${CATEGORY_LABEL[item.category]||item.category}`.toLowerCase().includes(query.trim().toLowerCase()))),[scoped,query,status])
  const active=scoped.filter(item=>item.active).length
  const format=value=>new Intl.NumberFormat("es-AR",{style:"currency",currency,maximumFractionDigits:2}).format(Number(value)||0)
  const enteredFromNet=value=>finalPriceFromNet(value,taxes)

  function openNew(){if(!canManage)return;setForm({name:"",category:categoryScope||"service",amount:0,charge_mode:"per_stay",active:true,sort_order:items.length+1})}
  function openEdit(item){if(!canManage)return;setForm({...item,amount:enteredFromNet(item.amount)})}
  async function save(){if(!canManage||saving)return;if(!form.name.trim())return setError("Ingresá un nombre.");setSaving(true);setError("");try{const storedNet=netPriceFromCommercial(form.amount,taxes),payload={property_id:propertyId,name:form.name.trim(),category:form.category,amount:storedNet,charge_mode:form.charge_mode,active:Boolean(form.active),sort_order:Number(form.sort_order)||0};if(form.id){const{data,error:e}=await supabase.from("hotel_charge_catalog").update({...payload,updated_at:new Date().toISOString()}).eq("id",form.id).eq("property_id",propertyId).select().single();if(e)throw e;setItems(list=>list.map(x=>x.id===data.id?data:x))}else{const{data,error:e}=await supabase.from("hotel_charge_catalog").insert(payload).select().single();if(e)throw e;setItems(list=>[...list,data])}setForm(null)}catch(err){setError(err?.message||"No se pudo guardar el ítem.")}finally{setSaving(false)}}
  async function toggle(item){if(!canManage||saving)return;setSaving(true);setError("");try{const{data,error:e}=await supabase.from("hotel_charge_catalog").update({active:!item.active,updated_at:new Date().toISOString()}).eq("id",item.id).eq("property_id",propertyId).select().single();if(e)throw e;setItems(list=>list.map(x=>x.id===data.id?data:x))}catch(err){setError(err?.message||"No se pudo actualizar el ítem.")}finally{setSaving(false)}}

  const taxCopy="Ingresá el importe que paga el huésped."
  return <section className={s.page}>
    
    <div className={s.header}><div><h2>{categoryScope==="fee"?"Cargos y recargos":"Catálogo de servicios"}</h2><p>{categoryScope==="fee"?"Importes por estadía, noche, unidad o persona, que se agregan mediante el catálogo en la reserva o el folio. Utilizan el IVA configurado; no son impuestos independientes.":"Configurá los extras que podés agregar a las reservas."}</p></div>{canManage&&<button className={s.primary} data-hl-primary onClick={openNew}><Icon name="plus" size={16}/>{categoryScope==="fee"?"Nuevo cargo":"Nuevo servicio"}</button>}</div>
    <div className={s.toolbar} data-hl-filterbar><div className={s.filters} data-hl-tabs="compact" role="group" aria-label="Filtrar por estado">{[["all","Todos",scoped.length],["active","Activos",active],["inactive","Inactivos",scoped.length-active]].map(([id,label,count])=><button key={id} type="button" aria-pressed={status===id} onClick={()=>setStatus(id)}>{label} <span>{count}</span></button>)}</div><label className={s.search}><Icon name="search" size={15}/><input aria-label="Buscar servicio o extra" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar servicio o extra"/></label></div>
    <div className={s.taxHint}><b>Precios finales</b><span>{taxCopy}</span></div>
    {!canManage&&<div className={s.notice}>Catálogo de consulta. Los precios y servicios los configura un usuario autorizado.</div>}{error&&<div className={s.notice}>{error}</div>}
    {loading?<div className={s.notice} role="status">Cargando catálogo…</div>:visible.length?<div className={s.list}><table className={s.table}><thead><tr><th scope="col">Servicio</th><th scope="col">Modo de cobro</th><th scope="col" className={s.amountHead}>Precio</th><th scope="col">Estado</th>{canManage&&<th scope="col" className={s.actionHead}>Acción</th>}</tr></thead><tbody>{visible.map(item=>{const entered=enteredFromNet(item.amount),final=finalPriceFromNet(item.amount,taxes);return <tr key={item.id}><td data-label="Servicio"><div className={s.serviceName}><b>{item.name}</b><small>{CATEGORY_LABEL[item.category]||item.category}</small></div></td><td data-label="Modo de cobro">{MODE_LABEL[item.charge_mode]||item.charge_mode}</td><td data-label="Precio" className={s.amount}><b>{format(final)}</b></td><td data-label="Estado"><button type="button" className={item.active?s.on:s.off} disabled={saving||!canManage} aria-pressed={Boolean(item.active)} aria-label={(item.active?"Desactivar ":"Activar ")+item.name} title={canManage?(item.active?"Desactivar":"Activar"):"Sólo consulta"} onClick={()=>toggle(item)}><span aria-hidden="true"/>{item.active?"Activo":"Inactivo"}</button></td>{canManage&&<td className={s.action} data-label="Acción"><button type="button" className={s.editButton} onClick={()=>openEdit(item)} aria-label={"Editar "+item.name}><Icon name="edit" size={14}/>Editar</button></td>}</tr>})}</tbody></table></div>:<div className={s.notice}>{scoped.length?"No encontramos resultados con esos filtros.":"Todavía no hay ítems cargados en esta categoría."}{scoped.length>0&&<button type="button" onClick={()=>{setQuery("");setStatus("all")}}>Limpiar filtros</button>}</div>}
    {form&&<div className={s.backdrop} onMouseDown={e=>e.target===e.currentTarget&&!saving&&setForm(null)}><div className={s.modal} role="dialog" aria-modal="true" aria-label={form.id?"Editar servicio":"Nuevo servicio"}><button type="button" aria-label="Cerrar" className={s.close} disabled={saving} onClick={()=>setForm(null)}>×</button><h2>{form.id?"Editar servicio":"Nuevo servicio"}</h2><div className={s.form}><label className={s.wide}>Nombre<input value={form.name} onChange={e=>setForm(v=>({...v,name:e.target.value}))} autoFocus/></label><label>Categoría<select disabled={Boolean(categoryScope)} value={form.category} onChange={e=>setForm(v=>({...v,category:e.target.value}))}>{Object.entries(CATEGORY_LABEL).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>Modo de cobro<select value={form.charge_mode} onChange={e=>setForm(v=>({...v,charge_mode:e.target.value}))}>{Object.entries(MODE_LABEL).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>Precio final<input type="number" min="0" step="0.01" value={form.amount} onChange={e=>setForm(v=>({...v,amount:e.target.value}))}/></label><label>Orden<input type="number" value={form.sort_order} onChange={e=>setForm(v=>({...v,sort_order:e.target.value}))}/></label><label className={s.toggle}><input type="checkbox" checked={form.active} onChange={e=>setForm(v=>({...v,active:e.target.checked}))}/> Disponible</label></div><footer><button type="button" disabled={saving} onClick={()=>setForm(null)}>Cancelar</button><button className={s.primary} disabled={saving} onClick={save}>{saving?"Guardando…":"Guardar"}</button></footer></div></div>}
  </section>
}
