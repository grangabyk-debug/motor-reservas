import{normalizeZoom}from"./planningZoom.mjs"
export const DEFAULT_PLANNING_SETTINGS={zoom:38,periodZoom:38,rangeDays:14,pinnedActions:["notes","folio","stay"],expanded:true,compactRows:true,showDayStats:true,showDailyRates:true,showSources:true,showAvailability:true,showOccupancy:false,showPrice:false,showId:false,showFilters:false,shadeWeekends:true,blockDiagonal:false,keyboardShortcuts:false}
export function planningPreferencesKey(userId,propertyId){return userId&&propertyId?"hl:pms-next:planning-settings-user:"+encodeURIComponent(userId)+":"+encodeURIComponent(propertyId):""}
export function normalizePlanningPreferences(value){const next={...DEFAULT_PLANNING_SETTINGS};if(value&&typeof value==="object"){if(Array.isArray(value.pinnedActions))next.pinnedActions=[...new Set(value.pinnedActions.filter(key=>["notes","folio","stay","guest","overview"].includes(key)))].slice(0,3);if([4,7,14,21,28,52].includes(value.rangeDays))next.rangeDays=value.rangeDays;for(const key of ["zoom","periodZoom"])if(typeof value[key]==="number"&&Number.isFinite(value[key]))next[key]=normalizeZoom(value[key]);for(const key of Object.keys(next))if(key!=="zoom"&&key!=="periodZoom"&&key!=="rangeDays"&&key!=="pinnedActions"&&key!=="showFilters"&&typeof value[key]==="boolean")next[key]=value[key]}return next}

export function planningDisplayPreferences(value){return value.rangeDays===52?value:{...value,zoom:value.periodZoom}}
export function planningWindowLead(rangeDays){return rangeDays>=14?2:rangeDays===7?1:0}

export function applyPlanningSetting(current,name,update){
 if(name!=="zoom")return {...current,[name]:update}
 const key=current.rangeDays===52?"zoom":"periodZoom"
 const before=normalizeZoom(current[key])
 const value=normalizeZoom(typeof update==="function"?update(before):update)
 return value===before?current:{...current,[key]:value}
}

// Older tabs rewrite the common settings without periodZoom. A zoom change
// must neither trigger that synchronization nor depend on its result.
const scales=["periodZoom","zoom"]
export function readPlanningPreferences(storage,key,propertyId){
 if(!key)return DEFAULT_PLANNING_SETTINGS
 let raw
 try{raw=JSON.parse(storage.getItem(key)??storage.getItem("hl:pms-next:planning-settings:"+propertyId)??"null")}catch{}
 const value=normalizePlanningPreferences(raw)
 for(const field of scales){
  try{
   const saved=Number(storage.getItem(key+":"+field))
   if(Number.isFinite(saved)&&saved>0)value[field]=normalizeZoom(saved)
  }catch{}
 }
 return value
}

export function syncPlanningPreferences(current,incoming){
 return {...incoming,zoom:current.zoom,periodZoom:current.periodZoom,showFilters:current.showFilters}
}

export function savePlanningChanges(storage,key,before,after,local=true){
 if(!key)return
 for(const field of scales){
  if(before[field]!==after[field])storage.setItem(key+":"+field,String(normalizeZoom(after[field])))
 }
 if(!local)return
 const shared=Object.keys(DEFAULT_PLANNING_SETTINGS).some(field=>
  !scales.includes(field)&&field!=="showFilters"&&before[field]!==after[field])
 if(shared)storage.setItem(key,JSON.stringify(normalizePlanningPreferences(after)))
}
