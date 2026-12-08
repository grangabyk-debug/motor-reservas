import test from "node:test";
import assert from "node:assert/strict";
import {collectedByCurrency} from "../app/pms-next/features/reports/paymentCurrencyTotals.mjs";
test("actual currencies do not change with later exchange quotes",()=>{
 const payments=[{monto:82250,moneda:"ARS",payment_currency:"USD",payment_amount:50,fx_rate:1645},{monto:100,moneda:"USD",payment_currency:"ARS",payment_amount:164500,fx_rate:1645},{monto:40000,moneda:"ARS"},{monto:100000,moneda:"ARS",metodo:"Cuenta corriente"},{monto:10,moneda:"USD",estado:"anulado"}];
 assert.deepEqual(collectedByCurrency(payments),{ARS:204500,USD:50});
});
test("partial refunds stay proportional to the original payment amount",()=>assert.deepEqual(collectedByCurrency([{monto:100,moneda:"USD",payment_currency:"ARS",payment_amount:164500,refunded_amount:25}]),{ARS:123375,USD:0}));
test("incomplete cross-currency records cannot be silently converted",()=>assert.throws(()=>collectedByCurrency([{monto:100,moneda:"USD",payment_currency:"ARS"}]),/información monetaria/));
