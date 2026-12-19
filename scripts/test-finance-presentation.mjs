import test from "node:test"
import assert from "node:assert/strict"
import{financialReservationStatus,financialTotals,filterCashMovements,cashMovementTotals}from"../app/pms-next/features/finance/financePresentationModel.mjs"
test("financial overview does not sum currencies or count cancelled reservations",()=>{assert.deepEqual(financialTotals([{moneda:"USD",precio_total:100},{moneda:"ARS",precio_total:100000},{moneda:"USD",precio_total:25,estado:"cancelada"}],[{moneda:"USD",monto:60,refunded_amount:10,estado:"confirmado"},{moneda:"ARS",monto:1000,estado:"pendiente"}]),[{currency:"ARS",booked:100000,collected:0},{currency:"USD",booked:100,collected:50}])})
test("cash ledger filters do not convert currencies or mutate movements",()=>{const rows=[{currency:"ARS",direction:"in",amount:100,reservation_id:1},{currency:"USD",direction:"in",amount:20},{currency:"USD",direction:"out",amount:5}];assert.deepEqual(cashMovementTotals(rows),[{currency:"ARS",income:100,expense:0},{currency:"USD",income:20,expense:5}]);assert.deepEqual(filterCashMovements(rows,{currency:"USD",direction:"out"}),[rows[2]]);assert.deepEqual(filterCashMovements(rows,{query:"qa-1"},new Map([[1,{numero_reserva:"QA-1"}]])),[rows[0]]);assert.equal(rows.length,3)})

test("a no-show keeps its history without looking like an active confirmed stay",()=>{
 const absent={estado:"confirmada",no_show:true,moneda:"ARS",precio_total:100}
 assert.equal(financialReservationStatus(absent),"No se presentó")
 assert.equal(financialReservationStatus({...absent,no_show:false}),"confirmada")
 assert.deepEqual(financialTotals([absent],[]),[])
})
