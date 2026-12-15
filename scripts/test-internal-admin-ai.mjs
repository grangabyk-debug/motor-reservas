import test from "node:test"
import assert from "node:assert/strict"
import {validateQuestion,providerRequest,extractAnswer} from "../app/api/admin/internal-ai/protocol.mjs"
const id="a1000000-0000-4000-8000-000000000001"
test("validación e ID de reintento",()=>{
 assert.deepEqual(validateQuestion({id,question:"  Hola  "}),{id,question:"Hola",contextId:null})
 for(const invalid of [{id:"invalid",question:"hola"},{id,question:" "},{id,question:"a".repeat(2001)},{id,question:"hola",contextId:"invalid"}])assert.equal(validateQuestion(invalid),null)
})
test("solicitud acotada, sin herramientas ni almacenamiento de Responses",()=>{
 const r=providerRequest("configured-model","consulta",{speaker:"QA A",history:Array.from({length:9},(_,i)=>({speaker:"QA",question:"q"+i,answer:"a"+i})),selected_context:"mensaje elegido"})
 const input=JSON.parse(r.input)
 assert.equal(r.store,false);assert.equal(r.max_output_tokens,1600);assert.equal(r.tools,undefined);assert.equal(input.history.length,6);assert.equal(input.history[0].question,"q3");assert.equal(input.selected_message,"mensaje elegido")
})
test("respuesta real de Responses y rechazo de estados incompletos",()=>{
 assert.equal(extractAnswer({status:"completed",output:[{type:"message",role:"assistant",content:[{type:"output_text",text:"respuesta"}]}]}),"respuesta")
 assert.equal(extractAnswer({status:"incomplete",output_text:"parcial"}),null)
 assert.equal(extractAnswer({status:"completed",output:[]}),null)
 assert.equal(extractAnswer({status:"completed",output_text:"x".repeat(4500)}).length,4000)
})
