import test from "node:test"
import assert from "node:assert/strict"
import {folioInvoiceLine,invoiceAmounts,lineAmounts,defaultInvoiceTax} from "../app/pms-next/features/reservations/invoiceTax.mjs"
test("folio snapshots retain mixed rates, discount and rounding",()=>{
 const rows=[{id:"a",quantity:3,subtotal:100,tax:21,total:121,tax_rate:21},{id:"b",quantity:1,subtotal:50,tax:5.25,total:55.25,tax_rate:10.5},{id:"c",quantity:1,subtotal:-10,tax:-2.1,total:-12.1,tax_rate:21},{id:"d",quantity:1,subtotal:0,tax:0,total:0,tax_rate:0}]
 const lines=rows.map(row=>folioInvoiceLine(row))
 assert.deepEqual(invoiceAmounts(lines),{subtotal:140,tax:24.15,total:164.15})
 assert.deepEqual(lineAmounts({...lines[0],tax_rate:0}),{subtotal:100,tax:21,total:121})
 assert.equal(lines[3].unit_price,0)
})
test("gross payment is never taxed again",()=>assert.deepEqual(invoiceAmounts([{source_type:"payment",quantity:1,unit_price:70000,tax_rate:0}]),{subtotal:70000,tax:0,total:70000}))
test("historical rate and explicit zero override current hotel defaults",()=>{
 assert.equal(defaultInvoiceTax({impuestos_desglosados:true,iva_porcentaje:10.5},{enabled:true,rate:21}),10.5)
 assert.equal(defaultInvoiceTax({impuestos_desglosados:true,iva_porcentaje:0},{enabled:true,rate:21}),0)
 assert.equal(defaultInvoiceTax({impuestos_desglosados:false},{enabled:true,rate:21}),0)
})
test("manual lines round to cents",()=>assert.deepEqual(lineAmounts({quantity:3,unit_price:19.999999,tax_rate:21}),{subtotal:60,tax:12.6,total:72.6}))
