import{cleanColumns,defaultColumns,defaultEnabled,filterLabels,dateFilters,listColumns}from"./reservationTableModel.mjs"
const day=value=>typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:""
export function normalizeTablePreferences(input){
 const raw=input&&typeof input==="object"?input:{}
 const known=Object.keys(filterLabels),enabled=Array.isArray(raw.filters?.enabled)?[...new Set(raw.filters.enabled.filter(k=>known.includes(k)))]:[...defaultEnabled]
 const values={}
 for(const key of enabled){
  const v=raw.filters?.values?.[key]
  if(dateFilters.includes(key)){const from=day(v?.from),to=day(v?.to);if((from||to)&&(!from||!to||from<=to))values[key]={from,to}}
  else if(Array.isArray(v)){const valid=[...new Set(v.filter(x=>typeof x==="string"&&x.length<=200))];if(valid.length)values[key]=valid}
 }
 const favorites=[...new Set((Array.isArray(raw.favorites)?raw.favorites:[]).filter(x=>typeof x==="string"&&/^[0-9a-f-]{36}$/i.test(x)))].slice(0,5)
 return {favorites,filters:{enabled,values},columns:cleanColumns(raw.columns??defaultColumns),sort:{key:listColumns.some(([k])=>k===raw.sort?.key)?raw.sort.key:"booked",direction:raw.sort?.direction==="asc"?"asc":"desc"},pageSize:[10,25,50,100].includes(raw.pageSize)?raw.pageSize:25}
}
export function reservationPreferenceKey(userId,propertyId){
 return userId&&propertyId?"hl:reservation-table:v1:"+encodeURIComponent(String(userId))+":"+encodeURIComponent(String(propertyId)):null
}
