import test from "node:test"
import assert from "node:assert/strict"
import {auditText,auditNotifications} from "../app/pms-next/components/system/nightAuditDigest.mjs"
const day="2026-12-14"
const result={local_date:day,rows:[{audit_date:day,phase:"preventive",status:"recorded",attempt_no:1,counts:{no_confirmed_net_payment:3}},{audit_date:"2026-12-13",phase:"review",status:"pending",attempt_no:2,counts:{departure_pending:1},open_cash_sessions:2},{audit_date:"2026-12-13",phase:"summary",status:"pending",attempt_no:1}]}
test("no missing data represented as success",()=>{assert.throws(()=>auditText(null));assert.match(auditText({local_date:day,rows:[]}),/No hay revisiones registradas/);assert.equal(auditNotifications(null).length,0)})
test("summary uses recorded counts without declaring closing",()=>{const text=auditText(result);assert.match(text,/Reservas sin pago confirmado ni depósito retenido: 3/);assert.match(text,/Cajas abiertas: 2/);assert.match(text,/no está verificado/);assert.doesNotMatch(text,/cierre exitoso/i)})
test("notification ids stable, honor reads and omit summary duplicates",()=>{const notices=auditNotifications(result,new Set(["night-audit:2026-12-13:review:2"]));assert.equal(notices.length,2);assert.equal(notices[1].read,true);assert.equal(notices[0].target,"finance");assert.equal(notices[0].financeTab,"nightaudit");assert.equal(notices[0].read,false)})
test("clean review does not invent an alert",()=>assert.deepEqual(auditNotifications({rows:[{audit_date:day,phase:"preventive",status:"recorded",counts:{arrival_pending:0}},{audit_date:day,phase:"review",status:"recorded"}]}),[]))
