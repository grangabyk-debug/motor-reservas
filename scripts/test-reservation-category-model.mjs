import test from "node:test"
import assert from "node:assert/strict"
import{categoryUnits,categoryOffer,selectionRate}from"../app/pms-next/features/planning/reservationCategoryModel.mjs"
const rooms=[{id:1,available:true,precio:100},{id:2,available:true,precio:100},{id:3,available:false},{id:4,available:true,estado:"mantenimiento"},{id:5,available:true,calendarRateMissing:true}]
test("choose only sellable units without duplicate and respect Starter limit",()=>{assert.deepEqual(categoryUnits(rooms,[],2),["1","2"]);assert.deepEqual(categoryUnits(rooms,["1"],1),["2"]);assert.deepEqual(categoryUnits(rooms,[],3),[]);assert.deepEqual(categoryUnits(rooms,["1","2","3","4","5"],1),[]);assert.deepEqual(categoryUnits(rooms,[],1.5),[])})

test("category selection starts with the displayed lowest rate",()=>{assert.deepEqual(categoryUnits([{id:1,available:true,precio:200},{id:2,available:true,precio:100}],[],1),["2"])})

test("offer excludes inactive and out-of-service rooms, separates unpriced units and respects remaining selection slots",()=>{const rooms=[{id:1,available:true,precio:100,capacidad:2},{id:2,available:true,precio:80,capacidad:3},{id:3,available:true,activa:false,precio:1},{id:4,available:true,estado:"fuera_servicio",precio:1},{id:5,available:true,calendarRateMissing:true,precio:0,capacidad:1}];const o=categoryOffer(rooms,["1"]);assert.equal(o.free,2);assert.equal(o.withoutRate,1);assert.equal(o.minRate,80);assert.equal(o.capacity,4);assert.deepEqual(categoryUnits(rooms,["1"],1),["2"]);assert.equal(categoryOffer(rooms,["10","11","12","13","14"]).max,0)});
test("selecting another room retains manual rate of existing assignment",()=>{assert.equal(selectionRate(["1","2"],{"1":{rate:250,manualRate:true}},new Map([[1,{precio:100}],[2,{precio:150}]])),400)});
