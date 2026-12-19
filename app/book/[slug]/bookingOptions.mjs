import {bookingParty} from "../../../lib/publicBookingParty.mjs"
export function preferences(engine){
 const opt=engine?.room_type_rules?.__hl_search_v1||{}
 return {mode:["split","hidden"].includes(opt.mode)?opt.mode:"total",types:opt.types!==false,features:opt.features!==false,sort:opt.sort!==false}
}
export const folded=x=>String(x).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim()
export const unique=list=>[...new Set(list.filter(Boolean))]
export function category(engine,name){
 const meta=engine.website_room_types?.find(t=>t.name===name)||{}
 const rules=engine.room_type_rules?.[name]||{}
 const amenities=Array.isArray(meta.amenities)?meta.amenities.map(x=>typeof x==="string"?x:x?.name):Object.keys(meta.amenities||{}).filter(k=>meta.amenities[k]===true)
 const features=unique([...amenities.filter(x=>typeof x==="string"),...String(rules.public_features||"").split(",")].map(x=>x.trim()))
 const photos=unique(String(rules.public_photos||"").split(/\s+/).filter(url=>{try{const u=new URL(url);return u.protocol==="https:"&&!u.username&&!u.password}catch{return false}})).slice(0,8)
 return {...meta,features,photos}
}
export function groupsFor(engine,rooms,filter,guests){
 const buckets=new Map()
 const opts=preferences(engine)
 const party=bookingParty(guests,filter.kids,filter.childAges||[],engine.child_free_through_months??36)
 for(const room of rooms){
  const name=room.type,meta=category(engine,name)
  if(engine.room_type_rules?.[name]?.enabled===false)continue
  if((opts.types||filter.linkType)&&filter.types.length&&!filter.types.includes(name))continue
  if(filter.ratePlan&&(room.rate_plan_id||"base")!==filter.ratePlan)continue
  if(opts.features&&filter.features.some(f=>!meta.features.includes(f)))continue
  if(opts.mode==="split"&&((meta.adults!=null&&guests-filter.kids>Number(meta.adults))||(meta.children!=null&&(party?.paidChildren??filter.kids)>Number(meta.children))))continue
  const key=JSON.stringify([name,room.rooming?.matrimonial,room.rooming?.individual])
  if(!buckets.has(key))buckets.set(key,{key,name,meta,offers:[]})
  buckets.get(key).offers.push(room)
 }
 const groups=[...buckets.values()]
 if(opts.sort&&filter.order){
  const compare=(a,b)=>(Number(a.total)-Number(b.total))*(filter.order==="low"?1:-1)
  groups.forEach(g=>g.offers.sort(compare))
  groups.sort((a,b)=>compare(a.offers[0],b.offers[0]))
 }
 return groups
}

export function partyLabel(guests,children,split){
 if(!split)return guests===1?"1 huésped":guests+" huéspedes"
 const adults=guests-children
 return (adults===1?"1 adulto":adults+" adultos")+(children?" · "+children+(children===1?" menor":" menores"):"")
}
export function stayLabel(nights,guests){
 return nights+(nights===1?" noche":" noches")+" · "+partyLabel(guests,0,false)
}

// A preference changes the order. Capacity and commercial availability remain mandatory.
export function prioritizedRooms(engine,rooms,filter,guests){
 const matches=groupsFor(engine,rooms,filter,guests)
 if(!filter.types.length&&!filter.features.length&&!filter.ratePlan)return {matches,alternatives:[]}
 const keys=new Set(matches.map(group=>group.key))
 const eligible=groupsFor(engine,rooms,{...filter,types:[],features:[],ratePlan:""},guests)
 return {matches,alternatives:eligible.filter(group=>!keys.has(group.key))}
}
