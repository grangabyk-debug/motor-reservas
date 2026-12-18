import {test} from "node:test"
import assert from "node:assert/strict"
import {calendar,simulate,selection,aggregate,linkedPrices,open,cleanRules,newRule,move} from "../app/pms-next/features/revenue/smartModel.mjs"
import {moduleAllowed} from "../app/pms-next/core/releaseProfile.mjs"
import {relatedViewSections} from "../app/pms-next/core/publicLaunchMenu.mjs"
const a={day:"2027-02-05",type:"Doble",rev:"a",capacity:4,sold:3,current:100.12,target:110.13,left:1}
const b={...a,rev:"b",type:"Familiar",sold:1,capacity:6,left:5,current:150,target:140}
test("El adicional necesita habilitación comercial y no modifica las pestañas de Base",()=>{
 const subscription={status:"active",plan_code:"base"},base={subscription,resolved_modules:{revenue:true},entitlements:[]}
 assert.equal(moduleAllowed(base,"revenue"),false)
 base.entitlements.push({feature_code:"revenue",enabled:true})
 assert.equal(moduleAllowed(base,"revenue"),true)
 assert.equal(moduleAllowed({...base,subscription:{...subscription,status:"inactive"}},"revenue"),false)
 assert.equal(relatedViewSections("reports",["reports"]).addons.length,0)
 assert.deepEqual(relatedViewSections("reports",["reports","revenue"]).addons,[["revenue","Tarifas inteligentes"]])
})
test("Usa noches comerciales locales, conserva cambio de año y feriados verificados",()=>{
 assert.equal(move("2026-12-31",1),"2027-01-01")
 assert.equal(calendar("2026-12-18")["2027-02-05"],"Carnaval")
 assert.equal(calendar("2026-12-18")["2027-02-09"],undefined)
})
test("Ocupación ponderada, escenarios sobre inventario remanente con centavos",()=>{
 assert.equal(aggregate([a,b]).occupancy,40)
 assert.deepEqual(simulate([a,b]),{before:850.12,after:810.13,change:-39.99,left:6})
 assert.equal(simulate([b],50).change,-25)
 assert.equal(simulate([a],0).change,0)
})
test("Sin ajuste duplicado o sobre días protegidos",()=>{
 for(const block of ["full","closed","mixed","missing","outside"])assert.equal(open({...a,blocked:block}),false)
 for(const decision of ["apply","dismiss"])assert.equal(open({...a,decision}),false)
 assert.deepEqual(selection([a]),[{day:a.day,type:a.type,rev:a.rev}])
})
test("El diferencial se limita a la noche y las categorías elegidas",()=>{
 const rows=linkedPrices([a,b,{...a,day:"2027-02-06"}],a,135,{Familiar:15.17},{})
 assert.deepEqual(selection(rows).map(x=>x.manual),[135,150.17])
 assert.throws(()=>linkedPrices([a,b],a,140,{Familiar:20},{Familiar:{min:120,max:150}}))
 assert.throws(()=>linkedPrices([a,{...b,blocked:"closed"}],a,130,{Familiar:12},{}))
})
test("No amplía reglas cuando falta una categoría",()=>{
 const cfg={custom:[{...newRule(),types:["Triple"]}],bounds:{Doble:{min:"100",max:"200"}},quotes:[]}
 assert.throws(()=>cleanRules(cfg,["Doble"]))
 assert.equal(cleanRules(cfg,["Doble","Triple"]).bounds.Doble.max,200)
})
