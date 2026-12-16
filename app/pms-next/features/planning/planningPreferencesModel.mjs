import{normalizeZoom}from"./planningZoom.mjs"
export const DEFAULT_PLANNING_SETTINGS={zoom:38,expanded:true,showAvailability:true,showOccupancy:false,showPrice:false,showId:false,showFilters:false,shadeWeekends:true,blockDiagonal:false}
export function planningPreferencesKey(userId,propertyId){return userId&&propertyId?"hl:pms-next:planning-settings-user:"+encodeURIComponent(userId)+":"+encodeURIComponent(propertyId):""}
export function normalizePlanningPreferences(value){const next={...DEFAULT_PLANNING_SETTINGS};if(value&&typeof value==="object"){if(typeof value.zoom==="number"&&Number.isFinite(value.zoom))next.zoom=normalizeZoom(value.zoom);for(const key of Object.keys(next))if(key!=="zoom"&&key!=="showFilters"&&typeof value[key]==="boolean")next[key]=value[key]}return next}
