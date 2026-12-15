export const SETTINGS_GROUPS=Object.freeze([{label:"Alojamiento",ids:["property","rooms","cancellation"]},{label:"Sistema y operación",ids:["preferences","guest-emails"]},{label:"Finanzas",ids:["taxes"]},{label:"Usuarios",ids:["roles"]}])
export function groupedSettings(tabs,query=""){
 const normalized=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim()
 const q=normalized(query),byId=new Map(tabs),seen=new Set()
 const groups=SETTINGS_GROUPS.map(g=>({label:g.label,items:g.ids.filter(id=>byId.has(id)).map(id=>{seen.add(id);return[id,byId.get(id)]})}))
 const rest=tabs.filter(([id])=>!seen.has(id));if(rest.length)groups.push({label:"Otros ajustes",items:rest})
 return groups.map(g=>({...g,items:g.items.filter(([,label])=>!q||normalized(g.label+" "+label).includes(q))})).filter(g=>g.items.length)
}
