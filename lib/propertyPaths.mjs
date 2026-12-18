import {isPublicLaunchView,isOptionalView} from "../app/pms-next/core/publicLaunchMenu.mjs"

const aliases=new Map([["rates","availability"],["planning","calendar"]])
const views=new Map([...aliases].map(([view,path])=>[path,view]))
function validId(value){
  return /^[1-9]\d*$/.test(value)&&Number.isSafeInteger(Number(value))
}
export function propertyRoute(path){
  const parts=/^\/([1-9]\d{4,11})(?:\/([a-z][a-z0-9-]*)(?:\/([1-9]\d*))?)?$/.exec(path)
  if(!parts||Number(parts[1])<10001)return null
  const [,code,slug="dashboard",id]=parts
  const view=views.get(slug)||slug
  if(view!=="integrationapi"&&!isPublicLaunchView(view)&&!isOptionalView(view))return null
  if(id&&(view!=="reservations"||!validId(id)))return null
  return {code,view,id:id||null}
}
export function matchesHotelCode(property,code){
  return [property.hotel_code,property.previous_hotel_code].some(value=>value!=null&&String(value)===code)
}
export function resolveProperty(url,allowed,stored){
  const route=propertyRoute(url.pathname)
  const ids=url.searchParams.getAll("property")
  if(!route&&url.pathname!=="/pms-next"||ids.length>1)return null
  if(route||ids.length)return allowed.find(p=>(!route||matchesHotelCode(p,route.code))&&(!ids.length||ids[0]===p.id))||null
  return allowed.find(p=>p.id===stored)||allowed[0]||null
}
export function viewOf(url){
  return url.searchParams.get("view")||propertyRoute(url.pathname)?.view||"dashboard"
}
export function reservationOf(url){
  const id=url.searchParams.get("reservation")??propertyRoute(url.pathname)?.id
  return viewOf(url)==="reservations"&&validId(id)?id:null
}
export function setPropertyPath(url,code,view,id){
  const suffix=view==="reservations"&&validId(id)?"/"+id:""
  const path="/"+code+"/"+(aliases.get(view)||view)+suffix
  if(!propertyRoute(path))return
  url.pathname=path
  for(const key of ["property","view","reservation"])url.searchParams.delete(key)
  if(!suffix)url.searchParams.delete("reservationTab")
}
export function localLink(view,query=""){
  const code=typeof window!=="undefined"&&propertyRoute(window.location.pathname)?.code
  return code?"/"+code+"/"+(aliases.get(view)||view)+(query?"?"+query:""):"/pms-next?view="+view+(query?"&"+query:"")
}
