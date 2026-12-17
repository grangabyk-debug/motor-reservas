import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {forecast,dayOf} from "../app/pms-next/features/settings/emailAgenda.mjs"
import {GUEST_EMAIL_TYPES,renderGuestEmail} from "../app/pms-next/core/guestEmails.mjs"
const cfg={templates:{arrival:{enabled:true},thanks:{enabled:true}}}
const day="2026-12-17",zone="America/Argentina/Buenos_Aires"
const r={id:7,estado:"confirmada",fecha_entrada:"2026-12-18",email_huesped:"qa@example.invalid"}
test("No se prevén envíos con reservas anuladas, sin correo, fusionadas o no show",()=>{
 const rows=[r,{...r,no_show:true},{...r,estado:"cancelada"},{...r,email_huesped:""},{...r,merged_into_id:1}]
 assert.deepEqual(forecast(rows,day,zone,cfg,"Hotel").map(x=>x.kind),["arrival"])
 assert.equal(forecast(rows,day,zone,{},"Hotel").length,0)
})
test("Usa el día del hotel para la salida",()=>{
 const checkout_real_at="2026-12-17T01:10:00Z"
 assert.equal(dayOf(checkout_real_at,zone),"2026-12-16")
 assert.equal(forecast([{...r,estado:"finalizada",checkout_real_at}],day,zone,cfg,"Hotel")[0].kind,"thanks")
})
test("Plantillas del hotel sin habilitación implícita",()=>{
 assert.equal(GUEST_EMAIL_TYPES.length,7)
 for(const {id} of GUEST_EMAIL_TYPES){
  const row=renderGuestEmail(id,{},{});assert.equal(row.enabled,false);assert.ok(!row.text.includes("{{"))
 }
})
test("Portal limitado a entradas de huéspedes, con deduplicación y límite de respuesta",()=>{
 const sql=readFileSync("supabase/migrations/20261217045911_hl_portal_agent_rules_v1.sql","utf8")
 for(const part of ["new.event_type='message_sent'","msg.direction='inbound'","on conflict do nothing","private.hl_agent_enabled(pid,'maintenance')","c.mode='auto' and automatic","interval '5 minutes'","conv.property_id=pid","from public,anon,authenticated"])assert.ok(sql.includes(part))
})
