import {prettyDay,readAll,formCols} from "./deskModel.mjs"

export function arrivalIds(rows,selected){
 const ids=[...new Set(rows.filter(r=>selected.has(r.id)).map(r=>String(r.id).replace(/^res-/,"")))]
 if(!ids.length||ids.length!==selected.size||ids.some(id=>!/^[1-9][0-9]*$/.test(id)))throw Error("Cambió la lista de llegadas. Revisá la selección.")
 return ids
}
export function cardData(r,form,companions,fields,answers,rooms){
 const custom=form.custom_fields?fields.filter(f=>f.active&&f.printable).flatMap(f=>{
  const answer=answers.find(a=>a.field_id===f.id&&(f.scope==="guest"?r.guest_profile_id&&a.guest_id===r.guest_profile_id:String(a.reservation_id)===String(r.id)))
  if(!answer?.value)return []
  return [[f.label,f.kind==="date"?prettyDay(answer.value):answer.value]]
 }):[]
 const occupants=form.companions?companions.filter(c=>String(c.reservation_id)===String(r.id)&&c.role==="companion").map(c=>[c.full_name,form.documents?c.document_number:""]):[]
 const ids=[...new Set([r.habitacion_id,...(r.habitaciones_ids||[])].filter(Boolean))]
 const labels=ids.map(id=>rooms.find(room=>String(room.id)===String(id))?.nombre||"Por confirmar")
 for(const h of r.planning_pending_rooms||[])labels.push(h.category+" · Por asignar")
 return {id:r.id,number:r.numero_reserva||r.id,guest:r.nombre_huesped,pax:r.cantidad_huespedes,
  room:labels.join(", ")||"Sin asignar",arrival:prettyDay(r.fecha_entrada),departure:prettyDay(r.fecha_salida),
  contact:form.contact?[r.telefono_huesped,r.email_huesped].filter(Boolean).join(" · "):"",
  document:form.documents?r.dni_huesped:"",occupants,custom}
}
async function byIds(client,table,cols,pid,key,values,limit=q=>q){
 const out=[]
 const ids=[...new Set(values.filter(Boolean))]
 for(let i=0;i<ids.length;i+=35){
  out.push(...await readAll(()=>limit(client.from(table).select(cols).eq("property_id",pid).in(key,ids.slice(i,i+35)))))
 }
 return out
}
export async function prepareCards(client,pid,day,rows,selected,form){
 const ids=arrivalIds(rows,selected)
 if(form.id){
  const {data,error}=await client.from("hl_arrival_forms").select(formCols).eq("property_id",pid).eq("id",form.id).eq("active",true).eq("revision",form.revision).maybeSingle()
  if(error||!data)throw Error("La plantilla cambió. Volvé a abrir Fichas de ingreso.")
 }
 const cols="id,numero_reserva,nombre_huesped,cantidad_huespedes,fecha_entrada,fecha_salida,habitacion_id,habitaciones_ids,planning_pending_rooms"+
  (form.contact?",telefono_huesped,email_huesped":"")+(form.documents?",dni_huesped":"")+(form.custom_fields?",guest_profile_id":"")
 const reservations=await byIds(client,"reservas",cols,pid,"id",ids,q=>q.eq("fecha_entrada",day).not("estado","in","(cancelada,cancelled,anulada,anulado,fusionada)").or("no_show.eq.false,no_show.is.null").is("merged_into_id",null))
 if(reservations.length!==ids.length||reservations.some(r=>!ids.includes(String(r.id))))throw Error("Cambió una llegada. Actualizá el informe para continuar.")
 const [rooms,guests,fields]=await Promise.all([
  byIds(client,"habitaciones","id,nombre",pid,"id",reservations.flatMap(r=>[r.habitacion_id,...(r.habitaciones_ids||[])])),
  form.companions?byIds(client,"hotel_reservation_guests","id,reservation_id,role,full_name"+(form.documents?",document_number":""),pid,"reservation_id",ids,q=>q.eq("role","companion").order("sort_order")):[],
  form.custom_fields?readAll(()=>client.from("hl_desk_fields").select("id,scope,label,kind,printable,active").eq("property_id",pid).eq("printable",true).eq("active",true).order("label")):[]
 ])
 const answers=[]
 for(const scope of ["guest","reservation"]){
  const keys=fields.filter(f=>f.scope===scope).map(f=>f.id)
  for(let i=0;i<keys.length;i+=30){
   answers.push(...await byIds(client,"hl_desk_answers","id,field_id,guest_id,reservation_id,value",pid,scope==="guest"?"guest_id":"reservation_id",
    scope==="guest"?reservations.map(r=>r.guest_profile_id):ids,q=>q.eq("scope",scope).in("field_id",keys.slice(i,i+30))))
  }
 }
 return ids.map(id=>cardData(reservations.find(r=>String(r.id)===id),form,guests,fields,answers,rooms))
}
