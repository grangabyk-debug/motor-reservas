import test from "node:test"
import assert from "node:assert/strict"
import {buildPerformance,validRange} from "../app/pms-next/features/reports/reportPerformance.mjs"
import {yearComparison,comparisonRows,managerRows,receptionList,dailyCharges,cashReportRows,accountBalances,transactionRows,localDay} from "../app/pms-next/features/reports/reportCenterModel.mjs"
const tz="America/Argentina/Buenos_Aires"
const rooms=[{id:1,nombre:"101",tipo:"Doble",activa:true},{id:2,nombre:"102",tipo:"Triple",activa:true}]
const res={id:42,habitacion_id:1,fecha_entrada:"2026-12-15",fecha_salida:"2026-12-18",estado:"alojado",nombre_huesped:"Prueba",cantidad_huespedes:2,tarifa_noche:100,moneda:"ARS",created_at:"2026-12-15T13:00:00Z"}
test("leap day, invalid dates, cross-year month pairing",()=>{
 assert.deepEqual(yearComparison("2024-02-29","2024-03-01",2023),{from:"2023-02-28",to:"2023-03-01"})
 assert.equal(validRange("2026-02-30","2026-03-01"),false)
 const a=buildPerformance({rooms,from:"2025-12-01",to:"2026-01-31"}),b=buildPerformance({rooms,from:"2024-12-01",to:"2025-01-31"})
 assert.deepEqual(comparisonRows(a,b,"month").map(r=>[r.date,r.priorDate]),[["2025-12-01","2024-12-01"],["2026-01-01","2025-01-01"]])
})
test("manager counts created reservations separately from nights sold",()=>{
 const result=managerRows({rooms,reservations:[res]}, "2026-12-15","ARS",tz).rows
 const metric=name=>result.find(r=>r.metric===name)
 assert.equal(metric("Reservas creadas (vigentes)").day,1)
 assert.equal(metric("Noches vendidas").day,1)
 assert.equal(metric("Ocupación reservada (%)").day,50)
 assert.equal(metric("Huéspedes alojados (estado actual)").day,2)
})
test("category filter doesn't mark other category as unassigned",()=>{
 const p=buildPerformance({rooms,reservations:[res],from:"2026-12-15",to:"2026-12-15",roomType:"Triple"})
 assert.equal(p.unassigned,0);assert.equal(p.available,1);assert.equal(p.sold,0)
})
test("reception modes keep no shows and cancellations separate",()=>{
 const rs=[res,{...res,id:43,no_show:true},{...res,id:44,estado:"cancelada"}]
 assert.deepEqual(receptionList(rs,rooms,"2026-12-15","2026-12-15","arrivals").map(r=>r.id),[42])
 assert.equal(receptionList(rs,rooms,"2026-12-15","2026-12-15","noshow")[0].id,43)
 assert.equal(receptionList(rs,rooms,"2026-12-15","2026-12-15","cancelled")[0].id,44)
})
const item={id:1,folio_id:1,reservation_id:42,currency:"ARS",total:121,tax:21,source_type:"lodging",status:"active",service_date:"2026-12-15",created_at:"2026-12-16T01:00:00Z"}
test("revenue separates net charges and taxes by service date",()=>{
 const rows=dailyCharges([item,{...item,id:2,status:"void"},{...item,id:3,currency:"USD"},{...item,id:4,service_date:"2026-11-15"}],"2026-12-15")
 assert.deepEqual(rows.filter(x=>x.currency==="ARS").map(r=>[r.metric,r.day,r.month,r.year]),[["Alojamiento",100,100,200],["Impuestos registrados",21,21,42]])
 assert.equal(rows.filter(x=>x.currency==="USD").length,2)
})
test("transactions distinguish local creation day from service and original payment from refund",()=>{
 const [charge,pay]=transactionRows([item],[{id:9,reserva_id:42,monto:110,refunded_amount:20,moneda:"ARS",created_at:"2026-12-16T04:00:00Z"}],[res],rooms,tz)
 assert.equal(charge.date,"2026-12-15");assert.equal(charge.service,"2026-12-15")
 assert.equal(pay.date,"2026-12-16");assert.equal(pay.payment,110);assert.equal(pay.refund,20);assert.equal(pay.charge,null)
})
test("cash reports never compute closing difference on open sessions",()=>{
 const s={id:"a",opened_at:"2026-12-15T14:00:00Z",opening_amount:20,expected_amount:120,closing_amount:115}
 assert.equal(cashReportRows([{...s,status:"open"}],tz)[0].difference,null)
 assert.equal(cashReportRows([{...s,status:"closed"}],tz)[0].difference,-5)
})
test("folio balance refuses mixed currency and excludes void charges",()=>{
 const folios=[{id:1,reservation_id:42,currency:"ARS"},{id:2,reservation_id:42,currency:"USD"}]
 const rows=accountBalances(folios,[item,{...item,status:"void"},{...item,folio_id:2}],[{folio_id:1,currency:"ARS",amount:50}],[res])
 assert.equal(rows[0].balance,71);assert.equal(rows[1].balance,null);assert.equal(rows[1].conflict,true)
})
