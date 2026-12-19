import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {breakfastPlan,breakfastExtras,breakfastTotals} from "../app/pms-next/features/reports/breakfast.mjs"
import {advanceDraft,advanceStatus,calculateAdvance,singleLodgingFolio} from "../app/pms-next/features/reservations/advance.mjs"
import {forecast} from "../app/pms-next/features/settings/emailAgenda.mjs"
import {normalizeGuestEmails,renderGuestEmail} from "../app/pms-next/core/guestEmails.mjs"

const day="2026-12-19",zone="America/Argentina/Buenos_Aires"
const room=(habitacion_id,huespedes,board_basis)=>({habitacion_id,huespedes,direct_rate_plan_snapshot:{board_basis}})
const stay={id:1,estado:"confirmada",fecha_entrada:"2026-12-18",fecha_salida:"2026-12-21",cantidad_huespedes:5,habitaciones_detalle:[room(11,3,"breakfast"),room(12,2,"room")]}
test("Tres desayunos y dos sin régimen de comidas son tres porciones",()=>{
 const row=breakfastPlan(stay,day)
 assert.deepEqual(breakfastTotals.map(t=>t.value([row])),[3,3,0,0])
 assert.equal(breakfastPlan(stay,stay.fecha_entrada),null)
 assert.equal(breakfastPlan(stay,stay.fecha_salida).pax,3)
 assert.equal(breakfastPlan({...stay,room_checkout_dates:{11:day}},"2026-12-20"),null)
 for(const change of [{no_show:true},{estado:"cancelada"},{estado:"pendiente"},{merged_into_id:5}])assert.equal(breakfastPlan({...stay,...change},day,1),null)
})
test("La falta de régimen requiere revisión y un paquete no duplica la tarifa",()=>{
 const one={...stay,habitaciones_detalle:[]}
 assert.equal(breakfastPlan(one,day).review,5)
 assert.equal(breakfastPlan(one,day).pax,0)
 assert.equal(breakfastPlan({...one,regimen:"Solo alojamiento"},day),null)
 for(const regimen of ["MP","Pensión completa","Todo incluido","Desayuno incluido"])assert.equal(breakfastPlan({...one,regimen},day).pax,5)
 const component={name:"Desayuno",charge_mode:"per_person_night"}
 const plan={...room(11,5,"breakfast"),direct_rate_plan_snapshot:{board_basis:"breakfast",package_items:[component]}}
 assert.equal(breakfastPlan({...stay,habitaciones_detalle:[plan]},day).pax,5)
})
test("Extras activos por fecha de servicio, sin cargos anulados ni duplicados",()=>{
 const extra={reservation_id:1,status:"active",source_key:"service:1",description:"Desayuno extra",service_date:"2026-12-18",metadata:{scheduled_service_date:day},quantity:1}
 const rows=[extra,extra,{...extra,source_key:"service:2",description:"Sin desayuno"},{...extra,source_key:"service:3",status:"void"},{...extra,source_key:"lodging:11"}]
 assert.equal(breakfastExtras(rows,day).get("1"),1)
 assert.equal(breakfastExtras(rows,stay.fecha_entrada).size,0)
 assert.equal(breakfastPlan(stay,day,breakfastExtras(rows,day).get("1")).pax,4)
 const nightly={...extra,metadata:{source_payload:{modo_cobro:"per_night",desde:stay.fecha_entrada,hasta:stay.fecha_salida}}}
 assert.equal(breakfastExtras([nightly],stay.fecha_entrada).size,0)
 assert.equal(breakfastExtras([nightly],stay.fecha_salida).get("1"),1)
})

const request={total:100000,eligible:true,available:100000,covered:0,active:false,today:day,arrival:"2026-12-21",currency:"ARS",percent:30}
test("Seña del 30 %, pago parcial y saldo restante",()=>{
 const draft=advanceDraft(request)
 assert.equal(draft.due,"2026-12-20")
 assert.equal(calculateAdvance(request,draft).amount,30000)
 const partial={...request,active:true,same_currency:true,due:draft.due,covered:10000,available:90000,amount:30000}
 assert.equal(calculateAdvance(partial,advanceDraft(partial)).missing,20000)
 assert.equal(advanceStatus(partial).label,"Parcial")
 assert.equal(advanceStatus({...partial,covered:30000,available:70000}).label,"Cubierta")
 assert.equal(advanceStatus({...partial,today:"2026-12-21"}).label,"Vencida")
 assert.equal(advanceStatus({...partial,same_currency:false}).label,"Revisar")
})
test("Importe, límite del alojamiento, fechas y centavos",()=>{
 const draft=advanceDraft({...request,arrival:day})
 assert.equal(draft.due,day)
 const fixed={...draft,mode:"fixed",value:"2500,15"}
 assert.equal(calculateAdvance(request,fixed).amount,2500.15)
 assert.equal(calculateAdvance({...request,total:101.05},draft).amount,30.32)
 for(const bad of [{due:"2026-12-18"},{due:"2026-12-22"},{value:"101"},{value:"0"},{value:"2.125"},{value:"2e2"}])assert.ok(calculateAdvance(request,{...draft,...bad}).error)
 assert.ok(calculateAdvance({...request,available:2000},fixed).error)
})
test("El atajo del anticipo requiere un solo folio de huésped abierto",()=>{
 const f={id:"a",status:"open",currency:"ARS",payer_type:"guest"}
 const charge={folio_id:"a",status:"active",currency:"ARS",source_type:"lodging",total:100000}
 assert.equal(singleLodgingFolio([f],[charge],"ARS"),"a")
 for(const override of [{payer_type:"company"},{currency:"USD"},{status:"closed"}])assert.equal(singleLodgingFolio([{...f,...override}],[charge],"ARS"),null)
 assert.equal(singleLodgingFolio([f],[charge,{...charge,folio_id:"b"}],"ARS"),null)
})
const cfg={schedule:{enabled:true,arrivalDays:2,arrivalTime:"08:30",thanksDays:3},templates:{arrival:{enabled:true},thanks:{enabled:true},payment:{enabled:true},cancelled:{enabled:true}}}
const guest={...stay,email_huesped:"guest@example.invalid",fecha_entrada:"2026-12-21"}
test("La agenda parte pausada, calcula en el día del hotel y reemplaza avisos al reprogramar",()=>{
 assert.equal(normalizeGuestEmails().schedule.enabled,false)
 assert.equal(normalizeGuestEmails({schedule:{arrivalTime:"24:50",arrivalDays:60}}).schedule.arrivalTime,"10:00")
 assert.equal(forecast([guest],day,zone,cfg,"Hotel")[0].time,"08:30")
 assert.ok(!renderGuestEmail("arrival",cfg,{arrival:"21/12/2026"}).subject.includes("mañana"))
 assert.equal(forecast([{...guest,fecha_entrada:"2026-12-22"}],day,zone,cfg,"Hotel").length,0)
 const checkout={...guest,estado:"finalizada",checkout_real_at:"2026-12-17T01:00:00Z"}
 assert.equal(forecast([checkout],day,zone,cfg,"Hotel")[0].kind,"thanks")
})
test("Cada pago se agenda una sola vez y una cancelación descarta el aviso de llegada",()=>{
 const event={id:1,kind:"payment",key:"4",at:"2026-12-20T01:15:00Z"}
 const events=[event,event,{...event,kind:"cancelled"}]
 const rows=forecast([guest,guest],day,zone,cfg,"Hotel",events)
 assert.deepEqual(rows.map(x=>[x.kind,x.time]),[["arrival","08:30"],["payment","22:15"]])
 assert.deepEqual(forecast([{...guest,estado:"cancelada"}],day,zone,cfg,"Hotel",events).map(x=>x.kind),["cancelled"])
 assert.equal(forecast([{...guest,email_huesped:""}],day,zone,cfg,"Hotel",events).length,0)
})
test("Seña y agenda requieren acceso por propiedad y carecen de envío o cargo externo",()=>{
 const sql=readFileSync("supabase/migrations/20261219020817_hl_starter_advances_mail_agenda.sql","utf8")
 for(const guard of ["private.hl_operational_property_access(pid)","private.property_has_module(pid,'finance')","hl_can_property_action(pid,'payments.create_request')","where property_id=pid and id=rid","x.property_id=pid and x.reservation_id=rid","i.source_type='lodging'","pg_advisory_xact_lock","on conflict do nothing","enable row level security","security invoker","from public,anon,authenticated"])assert.ok(sql.includes(guard),guard)
 assert.doesNotMatch(sql,/(insert into|update|delete from)\s+public\.|net\.http|cron\.schedule/i)
})
