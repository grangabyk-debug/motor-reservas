import test from"node:test"
import assert from"node:assert/strict"
import{subscriptionPreview}from"../lib/platformBilling/estimate.mjs"
test("contracted recurring price and email overage stay separate",()=>assert.deepEqual(subscriptionPreview({amount:59900,currency:"ARS",cycle:"monthly",extraArs:1000}),{currency:"ARS",recurringCents:5990000,extraCents:100000,totalEstimateCents:6090000,chargeEnabled:false}))
test("reject unsupported currency, cycle and invalid amount",()=>{for(const input of [{currency:"USD"},{cycle:"annual"},{amount:0},{amount:NaN},{amount:1.001},{extraArs:-1}])assert.throws(()=>subscriptionPreview({amount:59900,currency:"ARS",cycle:"monthly",...input}))})
