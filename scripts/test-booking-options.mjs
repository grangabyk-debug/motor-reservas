import test from "node:test"
import assert from "node:assert/strict"
import {category,groupsFor,preferences,folded} from "../app/book/[slug]/bookingOptions.mjs"
const engine={website_room_types:[{name:"Doble",adults:2,children:1,amenities:["Balcón","Wifi"]}],room_type_rules:{Doble:{public_features:"Wifi, Cocina",public_photos:"javascript:bad https://example.com/a.jpg"},__hl_search_v1:{mode:"split"}}}
const filter={types:[],features:[],kids:0,order:""}
const offers=[{type:"Doble",total:120,key:"1"},{type:"Doble",total:95,key:"2",rate_plan_id:"xyz"},{type:"Doble",total:150,rooming:{individual:2}},{type:"Suite",total:215}]
test("separa camas, agrupa planes y conserva la cotización original",()=>{
 const g=groupsFor(engine,offers,{...filter,order:"low"},2)
 assert.equal(g.length,3);assert.equal(g[0].offers[0],offers[1]);assert.equal(offers[0].total,120)
 assert.equal(groupsFor(engine,offers,{...filter,order:"high"},2)[0].name,"Suite")
})
test("combina categoría y todas las comodidades sin distinguir acentos en la búsqueda",()=>{
 const g=groupsFor(engine,offers,{...filter,types:["Doble"],features:["Cocina","Wifi"]},2)
 assert.equal(g.length,2);assert.equal(folded("Balcón"),"balcon")
 assert.deepEqual(g[0].meta.photos,["https://example.com/a.jpg"])
 assert.equal(groupsFor(engine,offers,{...filter,features:["Pileta"]},2).length,0)
})
test("ocupa por composición sólo si está configurado y respeta límites",()=>{
 assert.equal(groupsFor(engine,offers,{...filter,kids:2},3).length,1)
 assert.equal(groupsFor(engine,offers,{...filter,kids:1},3).length,3)
 assert.equal(groupsFor({},offers,filter,3).length,3)
 assert.equal(preferences({}).mode,"total")
})
test("no mezcla hoteles ni incluye categorías apagadas",()=>{
 assert.deepEqual(category({},"Doble").features,[])
 assert.equal(groupsFor({room_type_rules:{Doble:{enabled:false}}},offers,filter,2).length,1)
})

import {partyLabel,stayLabel} from "../app/book/[slug]/bookingOptions.mjs"
test("guest and stay labels follow the selected party",()=>{
 assert.equal(stayLabel(1,1),"1 noche · 1 huésped")
 assert.equal(stayLabel(2,3),"2 noches · 3 huéspedes")
 assert.equal(partyLabel(1,0,true),"1 adulto")
 assert.equal(partyLabel(3,1,true),"2 adultos · 1 menor")
 assert.equal(partyLabel(3,2,true),"1 adulto · 2 menores")
})
test("date selection category remains a filter when searching, including with amenities",()=>{
 const narrowed=groupsFor(engine,offers,{...filter,types:["Doble"],features:["Wifi"]},2)
 assert.ok(narrowed.length)
 assert.ok(narrowed.every(g=>g.name==="Doble"))
 assert.equal(groupsFor(engine,offers,{...filter,types:["Suite"],features:["Wifi"]},2).length,0)
})
import {prioritizedRooms} from "../app/book/[slug]/bookingOptions.mjs"
test("preferences prioritize matches and keep only eligible alternatives",()=>{
 const filters={...filter,types:["Suite"],order:"low"}
 const {matches,alternatives}=prioritizedRooms(engine,offers,filters,2)
 assert.deepEqual(matches.map(g=>g.name),["Suite"])
 assert.equal(alternatives.length,2)
 assert.equal(alternatives[0].offers[0].total,95)
 assert.equal(prioritizedRooms(engine,offers,filters,3).alternatives.length,0)
 assert.equal(prioritizedRooms(engine,offers,{...filters,features:["Cocina"]},2).alternatives.length,3)
 assert.equal(prioritizedRooms(engine,offers,filter,2).alternatives.length,0)
})
