import test from "node:test"
import assert from "node:assert/strict"
import{categoryUnits}from"../app/pms-next/features/planning/reservationCategoryModel.mjs"
const rooms=[{id:1,available:true},{id:2,available:true},{id:3,available:false},{id:4,available:true,estado:"mantenimiento"},{id:5,available:true,calendarRateMissing:true}]
test("choose only sellable units without duplicate and respect Starter limit",()=>{assert.deepEqual(categoryUnits(rooms,[],2),["1","2"]);assert.deepEqual(categoryUnits(rooms,["1"],1),["2"]);assert.deepEqual(categoryUnits(rooms,[],3),[]);assert.deepEqual(categoryUnits(rooms,["1","2","3","4","5"],1),[]);assert.deepEqual(categoryUnits(rooms,[],1.5),[])})

test("category selection starts with the displayed lowest rate",()=>{assert.deepEqual(categoryUnits([{id:1,available:true,precio:200},{id:2,available:true,precio:100}],[],1),["2"])})
