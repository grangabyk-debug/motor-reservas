import test from "node:test"
import assert from "node:assert/strict"
import{MIN_PASSWORD_LENGTH,passwordRequirements,validNewPassword,readRememberedEmail,saveRememberedEmail,REMEMBER_EMAIL_KEY}from"../lib/accessExperience.mjs"
import{safePmsNext}from"../lib/safePmsNext.mjs"
test("new password validation includes length and requested classes",()=>{assert.equal(MIN_PASSWORD_LENGTH,15);assert.equal(validNewPassword("Alojamiento-2026!"),true);for(const p of ["Ab1!","letrassolamente123","123456789012345!","AlojamientoLargo!"])assert.equal(validNewPassword(p),false);assert.equal(passwordRequirements("").every(r=>!r.ok),true)})
test("remember only email and clear on opt out",()=>{const m=new Map(),s={getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};assert.equal(readRememberedEmail(s),"");saveRememberedEmail(s,"recepcion@example.invalid",true);assert.deepEqual([...m],[[REMEMBER_EMAIL_KEY,"recepcion@example.invalid"]]);assert.equal(readRememberedEmail(s),"recepcion@example.invalid");saveRememberedEmail(s,"",false);assert.equal(m.size,0)})
test("invalid or blocked storage does not fail login",()=>{const s={getItem(){throw Error("blocked")},setItem(){throw Error("blocked")},removeItem(){throw Error("blocked")}};assert.equal(readRememberedEmail(s),"");assert.doesNotThrow(()=>saveRememberedEmail(s,"a@b.com",true))})
test("only allow known internal return paths",()=>{assert.equal(safePmsNext("/pms-admin/correos"),"/pms-admin/correos");assert.equal(safePmsNext("https://evil.example"),"/pms-next");assert.equal(safePmsNext("//evil.example"),"/pms-next")})
