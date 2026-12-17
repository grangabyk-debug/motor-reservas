export function validateInventorySets(raw){
 if(raw===undefined)return []
 if(!Array.isArray(raw)||raw.length>50)throw Error("Catálogo de conjuntos inválido.")
 const seen=new Set()
 return raw.map(x=>{const name=String(x?.name||"").trim(),key=name.toLowerCase(),ids=Array.isArray(x?.roomIds)?x.roomIds.map(String):[];if(!name||name.length>80||seen.has(key)||ids.length<2||ids.length>5||new Set(ids).size!==ids.length||ids.some(id=>!/^\d+$/.test(id)||id==="0")||typeof x.active!=="boolean")throw Error("Cada conjunto debe tener nombre único y de 2 a 5 unidades distintas.");seen.add(key);return{name,roomIds:ids,active:x.active}})
}
export function setSelection(set,rooms,selected,selectable){
 const ids=set.roomIds.map(String),existing=selected.map(String),combined=[...new Set([...existing,...ids])],all=ids.every(id=>rooms.some(room=>String(room.id)===id&&selectable(room)&&!room.calendarRateMissing&&!room.commercialRestriction))
 return{eligible:set.active&&all&&combined.length<=5,selected:ids.every(id=>existing.includes(id)),ids}
}
