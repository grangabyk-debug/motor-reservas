import test from "node:test"
import assert from "node:assert/strict"
import{ADMIN_REMINDER_MS,adminPriorityCount,adminRingDue}from"../app/pms-admin/adminAlertPolicy.mjs"
test("priority count combines new commercial and urgent support only",()=>{assert.equal(adminPriorityCount(1,2),3);assert.equal(adminPriorityCount(0,0),0)})
test("first pending alert sounds and reminders are due at three minutes",()=>{const base={enabled:true,pending:1,now:200000};assert.equal(adminRingDue({...base,last:null}),true);assert.equal(adminRingDue({...base,last:base.now-ADMIN_REMINDER_MS+1}),false);assert.equal(adminRingDue({...base,last:base.now-ADMIN_REMINDER_MS}),true)})
test("new event can ring immediately, handled or unauthorized never rings",()=>{const base={enabled:true,pending:1,last:100,now:200,force:true};assert.equal(adminRingDue(base),true);assert.equal(adminRingDue({...base,pending:0}),false);assert.equal(adminRingDue({...base,enabled:false}),false)})
