import test from "node:test";
import assert from "node:assert/strict";
import {calculateOccupancy,summarizeOccupancy,convertReportAmount} from "../app/pms-next/features/reports/occupancyMetrics.mjs";
import {readFile} from "node:fs/promises";
const reservation={id:1,habitacion_id:1,habitaciones_ids:[1,2],fecha_entrada:"2030-01-01",fecha_salida:"2030-01-03",estado:"confirmada",cantidad_huespedes:4,moneda:"ARS",habitaciones_detalle:[{habitacion_id:1,huespedes:2},{habitacion_id:2,huespedes:2}]};
const data={start:"2030-01-01",end:"2030-01-02",rooms:[{id:1},{id:2},{id:3},{id:4}],reservations:[reservation],blocks:[{habitacion_id:4,fecha_desde:"2030-01-01",fecha_hasta:"2030-01-02"}],items:[{reservation_id:1,room_id:1,source_type:"lodging",subtotal:200000,tax:42000,total:242000,currency:"ARS",metadata:{room_start:"2030-01-01",room_end:"2030-01-03",nights:2}},{reservation_id:1,room_id:2,source_type:"lodging",subtotal:200000,tax:42000,total:242000,currency:"ARS",metadata:{room_start:"2030-01-01",room_end:"2030-01-03",nights:2}},{reservation_id:1,source_type:"parking",subtotal:50000,total:60500,currency:"ARS"}]};
test("group room nights, net lodging, block checkout date and weighted ADR/RevPAR",()=>{
 const r=calculateOccupancy(data);assert.deepEqual(r.rows.map(x=>x.occupiedValue),[2,2]);assert.deepEqual(r.rows.map(x=>x.availableValue),[3,4]);assert.equal(r.rows[0].adrValue,100000);
 const s=summarizeOccupancy(r.rows);assert.equal(s.soldNights,4);assert.equal(s.available,7);assert.equal(s.roomRevenue,400000);assert.equal(s.adr,100000);assert.equal(s.revpar,400000/7);assert.equal(s.occupancy,4/7*100);assert.deepEqual(r.reservationTotals[1],{nights:4,revenue:400000});
});
test("explicit room discount, currency validation, no-show exclusion",()=>{
 const discount={reservation_id:1,room_id:1,source_type:"discount",subtotal:-20000,total:-24200,currency:"ARS"};
 assert.equal(summarizeOccupancy(calculateOccupancy({...data,items:[...data.items,discount]}).rows).roomRevenue,380000);
 assert.equal(summarizeOccupancy(calculateOccupancy({...data,reservations:[{...reservation,no_show:true}]}).rows).roomRevenue,0);
 assert.equal(convertReportAmount(100,"USD","ARS",1200),120000);
 assert.throws(()=>convertReportAmount(100,"GBP","ARS",1200),/No se puede convertir GBP/);
 assert.throws(()=>convertReportAmount(100,"USD","ARS",0),/No se puede convertir USD/);
});
test("XLSX exports metric values as numbers and preserves escaped text",async()=>{
 const source=await readFile(new URL("../app/pms-next/features/reports/reportDocumentExport.js",import.meta.url),"utf8");
 const {downloadXlsx}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
 let result;const original=URL.createObjectURL,rev=URL.revokeObjectURL,doc=globalThis.document;
 URL.createObjectURL=blob=>{result=blob;return"blob:test"};URL.revokeObjectURL=()=>{};globalThis.document={createElement:()=>({click(){},remove(){}}),body:{appendChild(){}}};
 try{downloadXlsx({fileName:"qa",title:"QA",subtitle:"<A & B>",propertyName:"Demo",day:"2030-01-01",columns:[{key:"adr",label:"ADR",numericKey:"adrValue"},{key:"note",label:"Nota"}],rows:[{adr:"$ 100.000",adrValue:100000,note:"=1+1"}]});const raw=Buffer.from(await result.arrayBuffer()).toString("utf8");assert.ok(raw.includes('<c r="A6" t="n" s="0"><v>100000</v></c>'));assert.ok(raw.includes('&lt;A &amp; B&gt;'));assert.ok(raw.includes('=1+1'));assert.ok(!raw.includes("<f>"));}finally{URL.createObjectURL=original;URL.revokeObjectURL=rev;globalThis.document=doc;}
});
