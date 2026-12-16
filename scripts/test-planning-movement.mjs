import test from "node:test"
import assert from "node:assert/strict"
import{planningMoveDates,resizeCheckout,planningTargetIssue}from"../app/pms-next/features/planning/planningMovementModel.mjs"
const stay={id:1,habitacion_id:1,cantidad_huespedes:2,fecha_entrada:"2026-12-15",fecha_salida:"2026-12-18"}
test("date shift preserves nights, resize uses relative pointer movement",()=>{assert.deepEqual(planningMoveDates(stay,"2026-12-20"),{start:"2026-12-20",end:"2026-12-23"});assert.equal(planningMoveDates(stay,"invalid"),null);assert.equal(resizeCheckout(stay.fecha_salida,stay.fecha_entrada,0,40),"2026-12-18");assert.equal(resizeCheckout(stay.fecha_salida,stay.fecha_entrada,40,40),"2026-12-19");assert.equal(resizeCheckout(stay.fecha_salida,stay.fecha_entrada,-500,40),"2026-12-16")})
test("drop preview ignores own reservation and rejects conflicts and unavailable rooms",()=>{const room={id:1,capacidad:2},overlaps=(o,id,start,end)=>o.habitacion_id===id&&o.fecha_entrada<end&&o.fecha_salida>start;assert.equal(planningTargetIssue(stay,room,"2026-12-15",[stay],overlaps),null);assert.match(planningTargetIssue(stay,room,"2026-12-15",[stay,{...stay,id:2,is_room_block:true}],overlaps),/bloqueo/);assert.match(planningTargetIssue(stay,{...room,estado:"mantenimiento"},"2026-12-15",[],overlaps),/no disponible/);assert.match(planningTargetIssue(stay,{...room,capacidad:1},"2026-12-15",[],overlaps),/Capacidad/)})

test("a clipped checkout is never shortened by a click",()=>{assert.equal(resizeCheckout("2027-02-01","2026-12-15",0,40,"2026-12-31"),"2027-02-01")})

import{PLANNING_DATE_WINDOWS,normalizePlanningWindow,planningWindowStep}from"../app/pms-next/features/planning/planningZoom.mjs"
test("planning date windows stay bounded and arrows advance by the selected window",()=>{assert.deepEqual(PLANNING_DATE_WINDOWS,[4,7,14,21,28]);for(const n of PLANNING_DATE_WINDOWS){assert.equal(normalizePlanningWindow(String(n)),n);assert.equal(planningWindowStep(n,1),n);assert.equal(planningWindowStep(n,-1),-n)}for(const n of [undefined,0,52,NaN])assert.equal(normalizePlanningWindow(n),14)})
