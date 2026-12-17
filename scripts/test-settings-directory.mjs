import test from "node:test"
import assert from "node:assert/strict"
import{groupedSettings}from"../app/pms-next/features/settings/settingsDirectoryModel.mjs"
import{SETTINGS_TAB_ITEMS}from"../app/pms-next/core/publicLaunchMenu.mjs"
test("settings directory exposes each existing allowed tab once and no new grant",()=>{const ids=groupedSettings(SETTINGS_TAB_ITEMS).flatMap(g=>g.items.map(([id])=>id));assert.deepEqual([...ids].sort(),SETTINGS_TAB_ITEMS.map(([id])=>id).sort());assert.equal(new Set(ids).size,ids.length);assert.deepEqual(groupedSettings([["roles","Roles y permisos"]]).flatMap(g=>g.items),[["roles","Roles y permisos"]])})
test("settings search is accent insensitive and group-aware",()=>{assert.equal(groupedSettings(SETTINGS_TAB_ITEMS,"politicas")[0].items[0][0],"cancellation");assert.equal(groupedSettings(SETTINGS_TAB_ITEMS,"usuarios")[0].items[0][0],"roles");assert.deepEqual(groupedSettings(SETTINGS_TAB_ITEMS,"not found"),[])})

test("settings search finds operational terms without adding hidden tabs",()=>{assert.equal(groupedSettings(SETTINGS_TAB_ITEMS,"camas")[0].items[0][0],"rooms");assert.equal(groupedSettings(SETTINGS_TAB_ITEMS,"IVA")[0].items[0][0],"taxes");assert.deepEqual(groupedSettings([["roles","Roles y permisos"]],"camas"),[])})

import{defaultOrigins,reservationOrigins,validateOrigins,activeOrigins,validManualOrigin,initialManualOrigin,validTimezone}from"../app/pms-next/core/reservationOrigins.mjs"
test("manual origins preserve legacy labels and allow property-specific additions",()=>{const defaults=defaultOrigins();assert.equal(defaults.length,9);assert.equal(initialManualOrigin(defaults,"Directa"),"Walk-in");const custom=validateOrigins([...defaults,{name:"Convenio empresa",kind:"direct",active:true}]);assert.ok(validManualOrigin(custom,"Convenio empresa"));assert.equal(defaultOrigins().length,9)})
test("inactive origins persist but are not offered in new reservations",()=>{const data=defaultOrigins().map(x=>x.name==="Walk-in"?{...x,active:false}:x);assert.equal(reservationOrigins(data).length,9);assert.equal(activeOrigins(data).length,8);assert.equal(initialManualOrigin(data,"Walk-in"),"");assert.equal(initialManualOrigin(data,"Directa"),"");assert.equal(validManualOrigin(data,"Walk-in"),false)})
test("catalog rejects duplicates, all-disabled or invalid persisted data",()=>{assert.throws(()=>validateOrigins([...defaultOrigins(),{name:"telefonica",kind:"direct",active:true}]));assert.throws(()=>validateOrigins(defaultOrigins().map(x=>({...x,active:false}))));assert.throws(()=>reservationOrigins(null));assert.throws(()=>validateOrigins([{name:"Test",kind:"other",active:true}]))})
test("directory supports origin search and timezone validation",()=>{assert.equal(groupedSettings(SETTINGS_TAB_ITEMS,"intermediario")[0].items[0][0],"sources");assert.ok(validTimezone("America/Argentina/Buenos_Aires"));assert.equal(validTimezone("not-a-zone"),false);assert.equal(validTimezone(""),false)})

import{paymentChoices,validatePaymentAliases,resolvePaymentChoice,distinctPaymentBases,aliasPaymentNote}from"../app/pms-shared/core/paymentMethodAliases.mjs"
import{commissionRows,validateChannelCost}from"../app/pms-next/features/reports/channelCommissionModel.mjs"
import{bedBatchRows}from"../app/pms-next/features/settings/sharedBedBatchModel.mjs"
import{validateInventorySets,setSelection}from"../app/pms-next/core/inventorySets.mjs"
test("custom payment choices preserve accounting class and inactive history",()=>{const raw=[{label:"Banco A",base:"Transferencia bancaria",active:true},{label:"Caja chica",base:"Efectivo",active:false}];const choices=paymentChoices(raw,true);assert.equal(resolvePaymentChoice(choices,"Banco A"),"Transferencia bancaria");assert.equal(resolvePaymentChoice(choices,"Caja chica"),null);assert.equal(aliasPaymentNote("Banco A","Transferencia bancaria"),"Medio personalizado: Banco A");assert.equal(distinctPaymentBases(choices,[{method:"Banco A"},{method:"Transferencia bancaria"}]),false);assert.throws(()=>validatePaymentAliases([{label:"efectivo",base:"Efectivo",active:true}]))})
test("commission estimate uses net lodging only, currency and active rules",()=>{const rules=[validateChannelCost({channel_name:"Booking.com",currency:"ARS",commission_percent:15,fixed_fee_per_reservation:10,active:true})];const reservations=[{id:1,canal_reserva:"Booking.com",moneda:"ARS",estado:"confirmada"},{id:2,canal_reserva:"Booking.com",moneda:"USD",estado:"confirmada"},{id:3,canal_reserva:"Booking.com",moneda:"ARS",estado:"cancelada"}];const rows=commissionRows({reservations,rules,items:[{reservation_id:1,source_type:"lodging",status:"active",currency:"ARS",total:1210,tax:210},{reservation_id:1,source_type:"service",status:"active",currency:"ARS",total:500,tax:0}]});assert.equal(rows.length,1);assert.equal(rows[0].commission,160);assert.equal(commissionRows({reservations,rules,items:[]})[0].commission,null)})
test("batch creates independent inactive capacity-one units and rejects duplicates",()=>{const params={propertyId:"p",prefix:"Dormitorio 1",count:4,type:{active:true,capacity:1,id:"t",name:"Cama",base_price:100},floor:{id:"f",active:true},rooms:[]};const rows=bedBatchRows(params);assert.equal(rows.length,4);assert.ok(rows.every(x=>x.capacidad===1&&!x.activa&&!x.online_bookable));assert.throws(()=>bedBatchRows({...params,rooms:rows}));assert.throws(()=>bedBatchRows({...params,type:{...params.type,capacity:2}}))})
test("sets consume existing units and never bypass availability or Starter room limit",()=>{const [set]=validateInventorySets([{name:"Conjunto",roomIds:[1,2],active:true}]);const rooms=[{id:1,available:true},{id:2,available:true}];assert.equal(setSelection(set,rooms,[],x=>x.available).eligible,true);assert.equal(setSelection(set,rooms,[3,4,5,6],x=>x.available).eligible,false);assert.equal(setSelection(set,[rooms[0]],[],x=>x.available).eligible,false);assert.throws(()=>validateInventorySets([{name:"X",roomIds:[1,1],active:true}]))})

import{resolveSettingsTab}from"../app/pms-next/features/settings/settingsDirectoryModel.mjs"
import{PUBLIC_SETTINGS_TABS}from"../app/pms-next/core/publicLaunchMenu.mjs"
test("inventory and channel commissions have dedicated settings sections",()=>{const groups=groupedSettings(SETTINGS_TAB_ITEMS);assert.deepEqual(groups.find(g=>g.label==="Alojamientos").items.map(([id])=>id),["types","rooms","floors","inventory-sets"]);assert.equal(groupedSettings(SETTINGS_TAB_ITEMS,"conjuntos")[0].items[0][0],"inventory-sets");assert.equal(groupedSettings(SETTINGS_TAB_ITEMS,"comisiones")[0].items[0][0],"commissions")})
test("old room links remain valid and guided setup retains its room sequence",()=>{assert.equal(resolveSettingsTab(PUBLIC_SETTINGS_TABS,"rooms","types"),"types");assert.equal(resolveSettingsTab(PUBLIC_SETTINGS_TABS,"rooms","floors",true),"rooms");assert.equal(resolveSettingsTab(PUBLIC_SETTINGS_TABS,"rooms",null),"rooms");assert.equal(resolveSettingsTab(PUBLIC_SETTINGS_TABS,"inventory-sets","floors"),"inventory-sets");assert.equal(resolveSettingsTab(PUBLIC_SETTINGS_TABS,"unknown",null),"property")})

import {directoryTabs} from "../app/pms-next/features/settings/settingsDirectoryModel.mjs"
test("workspace links only appear with the corresponding view permission",()=>{
 for(const allowed of [[],["services"],["integrations"],["services","integrations"]]){
  const groups=groupedSettings(directoryTabs(SETTINGS_TAB_ITEMS,allowed))
  const ids=groups.flatMap(g=>g.items.map(([id])=>id))
  assert.deepEqual(ids.filter(id=>!PUBLIC_SETTINGS_TABS.includes(id)),allowed)
  assert.equal(ids.length,new Set(ids).size)
  assert.equal(groups.find(g=>g.label==="Sistema").items[0][0],"preferences")
  assert.deepEqual(groups.find(g=>g.label==="Propiedad").items.map(([id])=>id),["property","cancellation","sources"])
 }
})
