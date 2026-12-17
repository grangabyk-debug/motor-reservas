// Property-specific manual labels; these do not connect or configure OTAs.
const DEFAULT_LABELS=[["Walk-in","direct"],["WhatsApp","direct"],["Telefónica","direct"],["Motor","direct"],["Booking.com","third_party"],["Expedia","third_party"],["Despegar","third_party"],["Airbnb","third_party"],["Agencia","third_party"]]
export const originKey=value=>String(value??"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es")
export const defaultOrigins=()=>DEFAULT_LABELS.map(([name,kind])=>({name,kind,active:true}))
export function validateOrigins(value){
 if(!Array.isArray(value)||value.length<1||value.length>100)throw Error("El catálogo debe tener entre 1 y 100 orígenes.")
 const seen=new Set()
 const origins=value.map(item=>{
  const name=typeof item?.name==="string"?item.name.trim():"",key=originKey(name)
  if(!name||name.length>80||seen.has(key)||!["direct","third_party"].includes(item?.kind)||typeof item?.active!=="boolean")throw Error("Revisá los nombres, tipos y estados de los orígenes. No pueden repetirse.")
  seen.add(key);return{name,kind:item.kind,active:item.active}
 })
 if(!origins.some(x=>x.active))throw Error("Dejá al menos un origen activo.")
 return origins
}
export function reservationOrigins(raw){return raw===undefined?defaultOrigins():validateOrigins(raw)}
export function activeOrigins(raw){return reservationOrigins(raw).filter(x=>x.active)}
export function validManualOrigin(origins,name){return origins.some(x=>x.active&&x.name===name)}
export function initialManualOrigin(origins,name){return validManualOrigin(origins,name)?name:(!name||name==="Directa")&&validManualOrigin(origins,"Walk-in")?"Walk-in":""}
export function validTimezone(value){try{new Intl.DateTimeFormat("es",{timeZone:String(value||"").trim()});return true}catch{return false}}
