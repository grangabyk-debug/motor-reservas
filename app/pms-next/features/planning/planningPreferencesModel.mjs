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
