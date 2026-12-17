import test from "node:test";
import assert from "node:assert/strict";
import{makeProposal,proposalText}from"../lib/platformBilling/commercialProposal.mjs";
const base={propertyName:"Alojamiento",rooms:10,extras:[],monthlyCents:5990000};
test("canonical Starter reference and agreed monthly amount are distinct",()=>{const p=makeProposal({...base,monthlyCents:5000000});assert.equal(p.baseReference,5990000);assert.equal(p.monthlyCents,5000000);assert.equal(p.kind,"draft")});
test("additional modules require review and one-time amount stays separate",()=>{const p=makeProposal({...base,extras:["booking_engine"],monthlyCents:10980000,oneTimeCents:2000000,concept:"Implementación"});assert.equal(p.requiresReview,true);assert.equal(p.monthlyCents,10980000);assert.equal(p.oneTimeCents,2000000);assert.match(proposalText(p),/sujeto a disponibilidad/);assert.match(proposalText(p),/no constituye una contratación ni un enlace de pago/)});
test("reject unknown modules, duplicated modules and incomplete or invalid terms",()=>{for(const change of [{extras:["unknown"]},{extras:["booking_engine","booking_engine"]},{rooms:0},{monthlyCents:0},{monthlyCents:1.5},{oneTimeCents:100},{propertyName:" "}])assert.throws(()=>makeProposal({...base,...change}))});

test("el plan Base no permite volver a cotizar áreas incluidas",()=>{for(const id of ["maintenance","purchasing","groups"])assert.throws(()=>makeProposal({...base,extras:[id]}))});
