export const types={text:"Texto breve",number:"Número",date:"Fecha",choice:"Lista de opciones",yesno:"Sí o no"}
export const scopes={reservation:"Reserva",guest:"Huésped"}
export const standard={name:"Ficha estándar",heading:"Ficha de ingreso",terms:"",signature:"Firma y aclaración del titular",companions:true,documents:false,contact:false,custom_fields:false}
export const flags={companions:"Acompañantes",contact:"Teléfono y correo del titular",documents:"Documentos de identidad",custom_fields:"Campos autorizados para impresión"}
export const prettyDay=d=>d?d.slice(0,10).split("-").reverse().join("/"):"—"
export const fieldCols="id,label,kind,scope,printable,options,active,revision"
export const formCols="id,name,heading,terms,signature,companions,contact,documents,custom_fields,active,revision"
export function definition(d){
 const label=d.label.trim()
 if(!label||!Object.hasOwn(scopes,d.scope)||!Object.hasOwn(types,d.kind))throw Error("Revisá el nombre, la ficha y el tipo de campo.")
 const options=d.kind==="choice"?(Array.isArray(d.options)?d.options:d.options.split("\n")).map(x=>x.trim()).filter(Boolean):[]
 if(d.kind==="choice"&&(options.length<2||options.length>20||options.some(v=>v.length>60)||new Set(options.map(x=>x.toLowerCase())).size!==options.length))throw Error("Escribí de 2 a 20 opciones diferentes, una por línea, de hasta 60 caracteres.")
 return {label,scope:d.scope,kind:d.kind,options,printable:!!d.printable}
}
export function formData(d){
 const data={name:d.name.trim(),heading:d.heading.trim(),terms:d.terms.trim(),signature:d.signature.trim()}
 if(!data.name||!data.heading||!data.signature)throw Error("Ingresá el nombre de la plantilla, el título y el texto de firma.")
 for(const key of Object.keys(flags))data[key]=!!d[key]
 return data
}
export function makeEntries(fields,answers,values){
 return fields.flatMap(f=>{
  const old=answers.find(a=>a.field_id===f.id),value=String(values[f.id]??old?.value??"").trim()
  if(value===(old?.value||""))return []
  if(value.length>240||value&&f.kind==="number"&&!/^-?[0-9]{1,12}([.][0-9]{1,4})?$/.test(value))throw Error("Revisá el valor de "+f.label+".")
  return [{field_id:f.id,value,revision:old?.revision||0}]
 })
}
export async function editDefinition(client,table,pid,draft,payload){
 const source=client.from(table)
 const write=draft.id?source.update(payload).eq("property_id",pid).eq("id",draft.id).eq("revision",draft.revision):source.insert({...payload,property_id:pid})
 const {data,error}=await write.select("id").maybeSingle()
 if(error?.code==="23505")throw Error(table==="hl_report_schedules"?"Ya hay una programación activa con ese informe, horario y destino.":"Ese nombre ya está en uso. Elegí otro antes de guardar.")
 if(error||!data)throw Error(error?.code==="42501"?"Revisá tus permisos.":error?.message||"Los datos cambiaron. Actualizá antes de volver a editar.")
 return data
}
export async function readAll(query){
 const rows=[]
 for(let start=0;;start+=400){
  const {data,error}=await query().order("id").range(start,start+399)
  if(error)throw error
  rows.push(...data)
  if(data.length<400)return rows
 }
}
