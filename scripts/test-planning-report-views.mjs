import test from "node:test"
import assert from "node:assert/strict"
import{planningDayInventory}from"../app/pms-next/features/planning/planningInventoryModel.mjs"
import{reportExportView}from"../app/pms-next/features/reports/reportViewModel.mjs"
test("planning separates physical blocks from reserved occupancy without double counting",()=>{const rooms=[{id:1},{id:2},{id:3,estado:"mantenimiento"},{id:4},{id:5,activa:false}],items=[{id:1},{id:1,is_room_block:true},{id:2,is_room_block:true},{id:4,no_show:true}],result=planningDayInventory(rooms,items,"2026-12-15",(item,id)=>item.id===id);assert.deepEqual(result,{total:4,sold:1,blocked:2,free:1,occupancy:25})})
test("report exports the selected detail rather than silently switching to daily",()=>{const report={sold:10,days:[{date:"2026-12-15"}],categories:[{name:"Triple"}],channels:[{name:"Directa",sold:5}]};assert.equal(reportExportView("categories",report,"USD").rows[0].name,"Triple");assert.equal(reportExportView("performance",report,"ARS").rows[0].date,"2026-12-15");assert.equal(reportExportView("channels",report,"ARS").rows[0].share,50);assert.equal(reportExportView("incidents",report,"ARS"),null)})
