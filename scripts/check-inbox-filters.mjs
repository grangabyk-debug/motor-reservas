import test from "node:test"
import assert from "node:assert/strict"
import {matchesThread,canRead} from "../app/pms-next/features/messages/inboxFilters.mjs"

const thread={id:1,status:"open",channel:"guest_portal",unread_count:2,contact_name:"Martín Pérez",contact_phone:"+54 (351) 123-4567",last_message_at:"2026-12-17T09:00:00Z"}
test("Búsqueda y bandejas por canal",()=>{
  for(const q of ["martin","PÉREZ","3511234567"])assert.ok(matchesThread(thread,"unread","guest_portal",q))
  assert.ok(!matchesThread(thread,"all","email",""))
  assert.ok(!matchesThread({...thread,status:"trash"},"unread","all",""))
  assert.ok(!matchesThread({...thread,unread_count:0},"unread","all",""))
})
test("Solo corresponde leer el último mensaje de la conversación abierta",()=>{
  const message={conversation_id:1,occurred_at:"2026-12-17T06:00:00-03:00"}
  assert.ok(canRead(thread,message))
  assert.ok(!canRead(thread))
  assert.ok(!canRead(thread,{...message,conversation_id:2}))
  assert.ok(!canRead(thread,{...message,occurred_at:"2026-12-17T08:59:59Z"}))
})
