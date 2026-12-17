import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const sql=readFileSync('supabase/migrations/20261217045031_hl_inbox_staff_desk.sql','utf8')
test('El acceso del equipo está restringido y no hay lectura pública de notas',()=>{
  assert.match(sql,/enable row level security/i)
  assert.match(sql,/revoke all on private.hl_inbox_staff_entries from public,anon,authenticated/)
  assert.match(sql,/private.user_has_property_role\(p_property_id/)
  assert.match(sql,/where property_id=p_property_id and conversation_id=v_id and review_at is null/)
})
test('Notas y agenda quedan aisladas del envío y la respuesta valida el portal',()=>{
  const staff=sql.slice(sql.indexOf("elsif p_action='notes'"))
  assert.doesNotMatch(staff,/reply_internal|insert into public.inbox_messages/)
  assert.match(sql,/if p_action in \('start','reply'\) then[^]*a.revoked_at is null and now\(\)>=a.valid_from and now\(\)<a.valid_until[^]*hl_guest_portal_reply_internal/)
  assert.equal(sql.split('hl_guest_portal_reply_internal').length,2)
})
