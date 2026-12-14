import test from "node:test"
import assert from "node:assert/strict"
import {validPayment,netPayment,paidTotal,paidByReservation,checkoutBalance} from "../app/pms-shared/core/paymentStatus.mjs"

test("rejected and cancelled payments never reduce outstanding balance",()=>{
  for(const estado of ["anulado","anulada","cancelado","cancelada","void","rechazado","rechazada","rejected","cancelled"," RECHAZADO "]){
    const row={estado,monto:100,refunded_amount:0,reserva_id:1}
    assert.equal(validPayment(row),false)
    assert.equal(netPayment(row),0)
    assert.equal(paidByReservation([row]).has(1),false)
  }
})
test("confirmed and approved payments retain accounting amount and refunds",()=>{
  assert.equal(netPayment({estado:"confirmado",monto:100,refunded_amount:30}),70)
  assert.equal(netPayment({estado:"approved",monto:15000,payment_amount:10,payment_currency:"USD"}),15000)
  assert.equal(netPayment({estado:"confirmado",monto:100,refunded_amount:100}),0)
  assert.equal(netPayment({estado:"confirmado",monto:100,refunded_amount:120}),0)
})
test("reservation totals match the common payment sum, separately by reservation",()=>{
  const rows=[{reserva_id:1,estado:"confirmado",monto:100,refunded_amount:20},{reserva_id:1,estado:"rechazado",monto:100},{reserva_id:2,estado:"approved",monto:50}]
  const map=paidByReservation(rows)
  assert.equal(map.get(1),80)
  assert.equal(map.get(2),50)
  assert.equal(map.get(1),paidTotal(rows.filter(row=>row.reserva_id===1)))
  assert.equal(paidTotal(rows),130)
})

test("checkout matches the existing server balance threshold",()=>{
  assert.deepEqual(checkoutBalance({precio_total:834979.12,paid:208744.78}),{total:834979.12,paid:208744.78,balance:626234.34,hasBalance:true})
  assert.equal(checkoutBalance({precio_total:100,paid:99.99}).hasBalance,false)
  assert.equal(checkoutBalance({precio_total:100,paid:99.98}).hasBalance,true)
  assert.equal(checkoutBalance({precio_total:100,paid:120}).balance,0)
})
