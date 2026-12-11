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

import {buildReservationMetadataPatch} from "../app/pms-next/features/reservations/reservationEditUtils.js"
test("editing guest details never resubmits unchanged fiscal amounts or room trigger fields",()=>{
 const baseItem={habitacion_id:7,habitaciones_ids:[7],tarifa_noche:100000,noches:1,subtotal:90000,descuento_importe:10000,precio_sin_impuestos_nacionales:90000,iva_importe:18900,iva_porcentaje:21,impuestos_desglosados:true,precio_total:108900}
 const draft={phone:"",regimen:"",guests:1,earlyCheckin:false,lateCheckout:false}
 const patch=buildReservationMetadataPatch({baseItem,draft,details:[],ids:["7"],effectiveNightly:100000,earlyPercent:10,latePercent:10,newNights:1})
 for(const key of ["subtotal","precio_total","iva_importe","precio_sin_impuestos_nacionales","habitacion_id","habitaciones_ids","tarifa_noche","noches"])assert.equal(Object.hasOwn(patch,key),false,key)
 const extra=buildReservationMetadataPatch({baseItem,draft:{...draft,earlyCheckin:true},details:[],ids:["7"],effectiveNightly:100000,earlyPercent:10,latePercent:10,newNights:1})
 assert.equal(extra.subtotal,110000);assert.equal(extra.precio_sin_impuestos_nacionales,100000);assert.equal(extra.iva_importe,21000);assert.equal(extra.precio_total,121000)
})
