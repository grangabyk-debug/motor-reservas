import test from "node:test"
import assert from "node:assert/strict"
import {analyze,comparisonRange,rangeFor,dayInZone,delta,chartRows,snapshotPair,exportTable,dimensions} from "../app/pms-next/features/intelligence/analysisModel.mjs"
import {buildPerformance} from "../app/pms-next/features/reports/reportPerformance.mjs"
import {moduleAllowed} from "../app/pms-next/core/releaseProfile.mjs"

const opts={from:"2026-12-14",to:"2026-12-16",zone:"America/Argentina/Buenos_Aires",currency:"ARS",baseCurrency:"ARS"}
const a={id:1,habitacion_id:1,fecha_entrada:opts.from,fecha_salida:"2026-12-17",tarifa_noche:100,created_at:"2026-12-13T01:00:00Z",canal_reserva:"Web",estado:"confirmada",moneda:"ARS"}
const b={...a,id:2,habitacion_id:2,tarifa_noche:200,fecha_salida:"2026-12-15",group_id:3,canal_reserva:"OTA"}
const data={reservations:[a,b],rooms:[{id:1,tipo:"Doble"},{id:2,tipo:"Triple"}],blocks:[],channelCosts:[]}
const report=(extra={},settings={})=>analyze({...data,...extra},{...opts,...settings})
test("la zona del hotel determina la anticipación y el rango usa noches inclusivas",()=>{
  assert.equal(dayInZone(a.created_at,opts.zone),"2026-12-12")
  assert.equal(rangeFor("month","2024-02-10").to,"2024-02-29")
  assert.equal(rangeFor("previous","2026-01-02").from,"2025-12-01")
  assert.equal(rangeFor("365","2027-04-04").to,"2028-04-02")
  assert.equal(comparisonRange({from:"2024-02-29",to:"2024-03-01"},"year").from,"2023-02-28")
  assert.equal(comparisonRange(opts,"weekday").from,"2025-12-15")
  assert.equal(comparisonRange(opts,"prior").to,"2026-12-13")
  assert.throws(()=>report({},{to:"2029-01-01"}))
})
test("distribución por las seis dimensiones concilia con el informe base",()=>{
  const detail=report(),base=buildPerformance({...data,...opts})
  assert.equal(detail.total.sold,4)
  for(const k of ["adr","revpar","revenue","sold","occupancy"])assert.equal(detail.total[k],base[k])
  for(const d of Object.keys(dimensions)){
    const rows=chartRows(detail,null,d)
    assert.equal(rows.reduce((acc,r)=>acc+r.revenue,0),500,d)
    assert.equal(rows.reduce((acc,r)=>acc+r.sold,0),4,d)
  }
  assert.equal(detail.splits.lead.get("2").sold,4)
  assert.equal(detail.splits.segment.get("Grupos").revenue,200)
  assert.equal(report({},{grain:"week"}).series[0].adr,125)
})
test("no suma monedas distintas ni confunde ausencia de importes con cero",()=>{
  const mixed=report({reservations:[a,{...b,moneda:"USD"}]})
  assert.equal(mixed.total.sold,4)
  assert.equal(mixed.total.revenue,300)
  assert.equal(mixed.total.adr,100)
  assert.equal(mixed.warnings.other,1)
  assert.equal(report({},{currency:"USD"}).total.revenue,null)
})
test("el neto prorratea el fijo y exige una regla en la misma moneda",()=>{
  const channelCosts=[{currency:"ARS",channel_name:"Web",commission_percent:10,fixed_fee_per_reservation:30}]
  assert.equal(report({channelCosts}).total.net,null)
  assert.equal(report({channelCosts},{source:"Web",to:opts.from}).total.net,80)
  assert.equal(report({channelCosts},{source:"Web"}).total.net,240)
})
test("se excluyen anulaciones, vencidas, no shows y duplicados de capacidad",()=>{
  const res=[a,{...b,estado:"cancelada"},{...b,no_show:true},{...b,estado:"tentativa",tentative_expires_at:"2025-01-01T00:00:00Z"}]
  const block={habitacion_id:2,fecha_desde:opts.from,fecha_hasta:b.fecha_salida}
  const r=report({reservations:res,blocks:[block,block,{...block,habitacion_id:1}]})
  assert.equal(r.total.capacity,5)
  assert.equal(r.total.sold,3)
  assert.equal(r.total.occupancy,60)
})
test("grupos con salidas parciales y descuentos conservan importes al filtrar",()=>{
  const multi={...a,habitaciones_ids:[1,2],habitaciones_detalle:[{habitacion_id:1,tarifa_noche:100},{habitacion_id:2,tarifa_noche:200}],room_checkout_dates:{2:b.fecha_salida},descuento_importe:90}
  assert.equal(report({reservations:[multi]}).total.revenue,450)
  assert.equal(report({reservations:[multi]},{type:"Triple"}).total.revenue,180)
})
test("no inventa diferencias si falta el historial y conserva un cero real",()=>{
  const now={stay_date:opts.from,occupancy_on_books:90,sellable_rooms:10,currency:"ARS"}
  assert.equal(snapshotPair(now,null),null)
  assert.equal(snapshotPair(now,{...now,occupancy_on_books:null}),null)
  assert.equal(snapshotPair(now,{...now,currency:"USD"}),null)
  assert.equal(snapshotPair(now,{...now,occupancy_on_books:0}).past,0)
  assert.equal(delta(75,null,"occupancy"),null)
  assert.equal(delta(100,0,"revenue"),null)
  assert.equal(delta(75,50,"occupancy").text,"+25 pp")
  assert.ok(chartRows(report(),report({reservations:[]}),null).every(x=>x.prior===null))
})
test("CSV de pantalla en español evita fórmulas y conserva centavos",()=>{
  const text=exportTable([{label:'=x;"a"',revenue:45.21}],"revenue","ARS")
  assert.ok(text.includes("'=x;"))
  assert.ok(text.includes("45,21"))
  assert.ok(!text.includes("habitacion_id"))
})
test("la comparación mensual conserva todo el período y el año anterior respeta marzo tras el día bisiesto",()=>{
  const range={from:"2027-01-01",to:"2027-01-31"}
  const current=report({},{...range,grain:"month"})
  const before=report({},{...comparisonRange(range,"prior"),grain:"month",alignTo:range,comparison:"prior"})
  assert.equal(chartRows(current,before,null)[0].prior.revenue,500)
  const leap={from:"2024-02-28",to:"2024-03-01"}
  const stay={...a,fecha_entrada:"2023-02-28",fecha_salida:"2023-03-02"}
  const prior=report({reservations:[stay]},{...comparisonRange(leap,"year"),alignTo:leap,comparison:"year"})
  const rows=chartRows(report({},leap),prior,null)
  assert.equal(rows[1].prior,null)
  assert.equal(rows[2].prior.start,"2023-03-01")
})
test("el acceso de Inteligencia es independiente de Tarifas inteligentes",()=>{
  const snapshot={subscription:{plan_code:"base",status:"active"},resolved_modules:{core_pms:true,intelligence:true},entitlements:[]}
  assert.equal(moduleAllowed(snapshot,"intelligence"),false)
  snapshot.entitlements.push({feature_code:"intelligence",enabled:true})
  assert.equal(moduleAllowed(snapshot,"intelligence"),true)
  assert.equal(moduleAllowed(snapshot,"revenue"),false)
  snapshot.entitlements[0].enabled=false
  assert.equal(moduleAllowed(snapshot,"intelligence"),false)
})
