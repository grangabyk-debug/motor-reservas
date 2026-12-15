import test from "node:test"
import assert from "node:assert/strict"
import{folioTransactions,filterFolioTransactions}from"../app/pms-next/features/reservations/folioTransactionModel.mjs"
test("allocations appear once at exact allocated amount, not payment total",()=>{const rows=folioTransactions([{id:1,total:250,currency:"USD",service_date:"2026-12-10"}],[{id:"a",payment_id:9,amount:100,currency:"USD",created_at:"2026-12-12"}],[{id:9,monto:900,moneda:"USD",created_at:"2026-12-11",metodo:"Transferencia"}]);assert.equal(rows.length,2);assert.equal(rows[1].amount,100);assert.equal(rows[1].currency,"USD");assert.equal(rows[1].kind,"payment");assert.equal(rows[0].amount-rows[1].amount,150);assert.equal(filterFolioTransactions(rows,{kind:"payment",query:"transfer",start:"2026-12-11",end:"2026-12-11"}).length,1);assert.equal(filterFolioTransactions(rows,{end:"2026-12-10"}).length,1)})
test("signed allocations and different currencies preserved without combining totals",()=>{const rows=folioTransactions([],[{id:"a",payment_id:2,amount:-15,currency:"ARS"},{id:"b",payment_id:2,amount:25,currency:"USD"}],[]);assert.deepEqual(rows.map(r=>[r.amount,r.currency]),[[-15,"ARS"],[25,"USD"]])})

import{folioDateKey,groupFolioTransactions}from"../app/pms-next/features/reservations/folioTransactionModel.mjs"
test("date grouping switches between service and posting dates without changing amounts or currency",()=>{const rows=folioTransactions([{id:1,total:100,currency:"ARS",service_date:"2026-12-10",created_at:"2026-12-12T10:00:00",description:"Estadía"}],[{id:"a",payment_id:2,amount:25,currency:"USD",created_at:"2026-12-12T11:00:00"}],[{id:2,moneda:"USD",created_at:"2026-12-11T10:00:00",metodo:"Transferencia"}]);assert.deepEqual(groupFolioTransactions(rows).map(g=>g.key),["2026-12-11","2026-12-10"]);const grouped=groupFolioTransactions(rows,"posted");assert.equal(grouped.length,1);assert.deepEqual(grouped[0].rows.map(r=>[r.amount,r.currency]),[[100,"ARS"],[25,"USD"]]);assert.equal(filterFolioTransactions(rows,{basis:"posted",start:"2026-12-12",end:"2026-12-12"}).length,2);assert.equal(filterFolioTransactions(rows,{query:"estadia"}).length,1);assert.equal(folioDateKey({date:""}),"");assert.equal(groupFolioTransactions([{date:""},{date:"2026-12-12"}]).at(-1).key,"")})

import{folioSummary,folioCsv}from"../app/pms-next/features/reservations/folioTransactionModel.mjs"
test("filter drawer projection excludes voids by default and preserves original amounts",()=>{
 const rows=folioTransactions([{id:1,status:"active",room_id:101,created_by:"user-a",description:"Cochera",total:15000,currency:"ARS"},{id:2,status:"void",room_id:101,total:1000,currency:"ARS"}],[],[],{rooms:[{id:101,nombre:"101"}],reservation:{id:82,nombre_huesped:"QA huésped"}})
 assert.equal(filterFolioTransactions(rows).length,1);assert.equal(filterFolioTransactions(rows,{audit:true,status:"void"})[0].amount,1000)
 assert.equal(filterFolioTransactions(rows,{guestRoom:"101"}).length,1);assert.equal(filterFolioTransactions(rows,{guestRoom:"huesped"}).length,1)
 assert.equal(groupFolioTransactions(rows,"room")[0].key,"101");assert.equal(groupFolioTransactions(rows,"actor")[0].key,"user-a");assert.equal(groupFolioTransactions(rows,"reservation")[0].key,"82")
})
test("summary preserves posted totals and tax, excludes voids and other currencies",()=>{
 const result=folioSummary([{status:"active",source_type:"lodging",currency:"ARS",total:12100,tax:2100,tax_rate:21},{status:"active",source_type:"parking",currency:"ARS",total:1210,tax:210,tax_rate:21},{status:"void",source_type:"lodging",currency:"ARS",total:9999,tax:0},{status:"active",currency:"USD",total:10,tax:0}],"ARS")
 assert.equal(result.lodging,10000);assert.equal(result.products,1000);assert.equal(result.tax,2310);assert.equal(result.total,13310);assert.equal(result.byTax.get("IVA 21%"),2310)
})
test("CSV prevents spreadsheet formula execution and does not export voids as debit",()=>{
 const rows=folioTransactions([{id:1,description:"=1+1",status:"void",total:100,currency:"ARS"}],[],[])
 const csv=folioCsv(rows);assert.ok(csv.includes("\"'=1+1\""));assert.ok(!csv.includes("\"100\""))
})

test("scheduled charge counts in balance while pending presentation follows operational date",()=>{
 const item={id:"future",status:"active",currency:"ARS",source_type:"service",service_date:"2026-12-16",created_at:"2026-12-15",metadata:{scheduled_service_date:"2026-12-16"},total:1210,tax:210}
 const before=folioTransactions([item],[],[],{operationalDate:"2026-12-15"})
 assert.equal(before[0].scheduledPending,true)
 assert.equal(filterFolioTransactions(before,{status:"pending"}).length,1)
 assert.equal(filterFolioTransactions(before,{status:"active"}).length,0)
 assert.equal(folioSummary([item],"ARS").total,1210)
 const due=folioTransactions([item],[],[],{operationalDate:"2026-12-16"})
 assert.equal(due[0].scheduledPending,false)
 assert.equal(filterFolioTransactions(due,{status:"pending"}).length,0)
 assert.equal(filterFolioTransactions(due,{status:"active"}).length,1)
})
