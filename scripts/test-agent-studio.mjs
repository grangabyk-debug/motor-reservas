import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {initial,candidates,simulate,approved,answerFor,accept,replaceSource,ruleIssue,move,validUrl,issue,tones,channels} from "../app/pms-next/features/messages/agentStudio.mjs"

const base=()=>initial({mode:"off",rules:[]},"Ejemplo")
const fixture=()=>({...base(),instructions:"No publicar",sources:[
 {id:"uno",private:true,body:"¿Hay piscina? Solo equipo."},
 {id:"dos",private:false,body:"¿Hay piscina? Abre a las 10.\n¿Hay desayuno? De 7 a 9."}
]})
const facts={checkin:"14:00:00",checkout:"10:00",city:"Ciudad"}
const rule={name:"Aire",enabled:true,terms:["no enfría"],reply:"Te ayudamos.",priority:"high",ticket:true}
test("perfil independiente por hotel y canales apagados por defecto",()=>{
 const a=base(),b=base()
 assert.equal(Object.keys(tones).length,5)
 assert.deepEqual(Object.keys(a.channels),Object.keys(channels))
 assert.ok(Object.values(a.channels).every(v=>v==="off"))
 a.channels.portal="suggest"
 assert.equal(b.channels.portal,"off")
 assert.equal(initial({draft:a},"Otro"),a)
})
test("el PMS propone solo datos configurados y el hotel aprueba",()=>{
 const d=base()
 assert.deepEqual(candidates(d,{checkin:"26:00"}),[])
 const rows=candidates(d,facts)
 assert.equal(rows.length,3)
 assert.match(rows[0].answer,/14:00/)
 assert.equal(approved(d).length,0)
 assert.equal(simulate(d,rows[0].question).kind,"Revisión humana")
})
test("ningún texto interno entra al generador o a la sugerencia",()=>{
 const d=fixture(),rows=candidates(d,facts)
 assert.equal(rows.length,5)
 assert.doesNotMatch(JSON.stringify(rows),/Solo equipo|No publicar/)
 assert.equal(approved({...d,faqs:[{...rows[0],source:"uno"},{...rows[1],active:false}]}).length,0)
 assert.deepEqual(candidates({...d,sources:[d.sources[0]]}),[])
})
test("el cambio de visibilidad retira las respuestas dependientes",()=>{
 const d=fixture()
 d.faqs=candidates(d,facts)
 const next=replaceSource(d,"dos",{...d.sources[1],private:true})
 assert.equal(next.faqs.length,3)
 assert.equal(candidates({...d,...next},facts).length,0)
 assert.equal(simulate({...d,...next},"¿Hay piscina?").kind,"Revisión humana")
})
test("aceptar una propuesta no duplica ni reemplaza respuestas escritas",()=>{
 const list=[{id:"a",question:"¿Hay piscina?",answer:"Cerrada",group:"Hotel"},{id:"b",question:"¿Hay desayuno?",answer:"",group:"Servicios"}]
 const result=accept(list,candidates(fixture()),()=>"id")
 assert.equal(result[0].answer,"Cerrada")
 assert.equal(result[1].answer,"De 7 a 9.")
 assert.equal(result[1].group,"Servicios")
 assert.equal(result.length,2)
 assert.equal(list[1].answer,"")
})
test("tono y normalización de preguntas sin inventar datos",()=>{
 const list=candidates(fixture(),facts)
 assert.match(answerFor(list,"ingreso","professional").suggestion,/^Buen día. .*14:00/)
 assert.equal(answerFor(list,"hay piscina","concise").suggestion,"Abre a las 10.")
 assert.equal(answerFor(list,"precio de una habitación","friendly"),null)
 assert.equal(answerFor([...list,...list],"hay piscina","friendly"),null)
})
test("prevalece la primera coincidencia literal activa y se puede reordenar",()=>{
 const d={...base(),rules:[{...rule,enabled:false},{...rule,name:"Primero"},rule]}
 assert.equal(simulate(d,"No enfría").name,"Primero")
 d.rules=move(d.rules,2,-1)
 assert.equal(simulate(d,"NO ENFRÍA").name,"Aire")
 assert.equal(simulate(d,"No enfría").ticket,"Alta")
 assert.equal(simulate(d,"No enfria").kind,"Revisión humana")
 assert.equal(move(d.rules,0,-1),d.rules)
})
test("se rechazan frases inválidas y documentos demasiado grandes",()=>{
 assert.equal(issue(base()),"")
 assert.ok(ruleIssue({...rule,terms:["a"]}))
 assert.ok(ruleIssue({...rule,terms:Array(13).fill("agua")}))
 assert.ok(issue({...base(),sources:[{body:"a".repeat(150001)}]}))
})
test("las referencias web excluyen credenciales, tokens y otros protocolos",()=>{
 assert.equal(validUrl("https://example.invalid/hotel"),true)
 for(const u of ["http://example.invalid","javascript:alert(0)","https://a:b@example.invalid","https://example.invalid/?token=falso","https://example.invalid/#x"])assert.equal(validUrl(u),false)
})
test("guardado y aplicación separados, tabla privada y sin integración externa",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8")
 const sql=read("supabase/migrations/20261219004411_olivia_guest_agent_studio.sql")
 for(const marker of ["enable row level security","private.property_has_module(pid,'ai')","item.revision is distinct from","arg->'confirmed' is distinct from","op='apply'","a->>'private'='false'","from public,anon,authenticated","security invoker","private.user_has_property_role","m.conversation_id=t.id","t.property_id=h.property_id"])assert.ok(sql.includes(marker),marker)
 assert.doesNotMatch(sql,/cron\.|net\.http|insert into public\./i)
 assert.ok(read("supabase/migrations/20261219005009_olivia_studio_included_automation.sql").includes("private.property_has_module(pid,''ai'')"))
 for(const file of ["AgentDesk.jsx","agentStudio.mjs","AgentControls.jsx","AgentKnowledge.jsx"])assert.doesNotMatch(read("app/pms-next/features/messages/"+file),/fetch\(|starter-ai|dangerouslySetInnerHTML|window\.open/)
})
