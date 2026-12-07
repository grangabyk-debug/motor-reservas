import test from "node:test";
import assert from "node:assert/strict";
import {fetchReportRows,reportCsvCell} from "../app/pms-next/features/reports/reportData.mjs";
test("complete report exceeds default API cap",async()=>{
 const rows=Array.from({length:1201},(_,id)=>({id:id+1})),ranges=[];
 const result=await fetchReportRows(()=>({order(key,opts){assert.equal(key,"id");assert.equal(opts.ascending,true);return this;},async range(a,b){ranges.push([a,b]);return {data:rows.slice(a,b+1)};}}));
 assert.equal(result.length,1201);assert.deepEqual(ranges,[[0,499],[500,999],[1000,1499]]);
});
test("report rejects partial results on page error or duplicate ids",async()=>{
 await assert.rejects(fetchReportRows(()=>({order(){return this},async range(a){return a?{error:Error("network")}:{data:[{id:1}]}}}),1),/network/);
 await assert.rejects(fetchReportRows(()=>({order(){return this},async range(){return {data:[{id:1}]}}}),1),/registros cambiaron/);
});
test("CSV quotes and neutralizes spreadsheet formulas, preserving numeric negatives",()=>{
 assert.equal(reportCsvCell('=1+1'),'"\'=1+1"');
 assert.equal(reportCsvCell('  @SUM(1)'),'"\'  @SUM(1)"');
 assert.equal(reportCsvCell(-100),'"-100"');
 assert.equal(reportCsvCell('A "B"'),'"A ""B"""');
});
