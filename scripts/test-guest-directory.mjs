import test from "node:test"
import assert from "node:assert/strict"
import{guestStayKind,guestHistory,guestDirectoryRows}from"../app/pms-next/features/guests/guestDirectoryModel.mjs"
const today="2026-12-15"
test("guest history distinguishes completed, in-house, no-show and unresolved arrivals",()=>{assert.equal(guestStayKind({estado:"confirmada",fecha_entrada:today},today),"upcoming");assert.equal(guestStayKind({estado:"confirmada",fecha_entrada:"2026-12-01"},today),"pending");assert.equal(guestStayKind({estado:"alojado",fecha_salida:"2026-12-01"},today),"inhouse");assert.equal(guestStayKind({estado:"finalizada",no_show:true},today),"no_show");assert.equal(guestStayKind({estado:"finalizada"},today),"completed");assert.equal(guestHistory([{id:1,guest_profile_id:"a",estado:"cancelada"},{id:2,guest_profile_id:"b"}],"a",today)[0].stayKind,"cancelada")})
test("directory search matches accents, phone digits and document numbers",()=>{const guests=[{full_name:"María Pérez",phone:"+54 9 11 1234-5678",document_number:"12345678",stays:1},{full_name:"Ana",stays:3}];assert.equal(guestDirectoryRows(guests,"maria")[0].full_name,"María Pérez");assert.equal(guestDirectoryRows(guests,"1112345678").length,1);assert.equal(guestDirectoryRows(guests,"12345678").length,1);assert.equal(guestDirectoryRows(guests,"",null,"stays")[0].full_name,"Ana")})

import{projectGuestProfiles,guestDuplicateCandidates,guestProfileStats}from"../app/pms-next/features/guests/guestDirectoryModel.mjs"
import{guestSelectionDraft,guestSelectionPayload}from"../app/pms-next/features/planning/guestSelectionModel.mjs"
test("unified guest history includes accompanying guest once without claiming reservation revenue",()=>{
 const p=[{id:"a",full_name:"Ana",status:"active"},{id:"b",full_name:"Beto",status:"active"},{id:"old",merged_into_id:"a"}]
 const booking={id:11,numero_reserva:"R-11",guest_profile_id:"a",fecha_entrada:"2026-11-01",fecha_salida:"2026-11-03",estado:"finalizada",precio_total:123.45,moneda:"ARS",canal_reserva:"Directa"}
 const guests=projectGuestProfiles(p,[booking,{...booking,id:12,estado:"cancelada",precio_total:400},{...booking,id:13,estado:"confirmada",fecha_entrada:"2026-12-20",fecha_salida:"2026-12-22"}],[{guest_profile_id:"b",reservation_id:11},{guest_profile_id:"b",reservation_id:11}],today)
 assert.equal(guests.length,2)
 const [a,b]=guests
 assert.equal(a.completed,1);assert.equal(a.cancellations,1);assert.equal(a.nextStay,"2026-12-20");assert.equal(a.nights,2);assert.equal(a.spentByCurrency.ARS,123.45)
 assert.equal(b.history.length,1);assert.equal(b.history[0].guestRole,"Acompañante");assert.deepEqual(b.spentByCurrency,{})
 assert.equal(guestDirectoryRows(guests,"R-11").length,2)
 assert.equal(guestDirectoryRows(guests,"",null,"name",{from:"2026-11-03",to:"2026-11-04"}).length,0)
 assert.equal(guestDirectoryRows(guests,"",null,"name",{from:"2026-11-02",to:"2026-11-02"}).length,2)
})
test("candidate signals do not treat a similar name alone as identity",()=>{
 const p={id:"a",full_name:"María",email:"family@example.invalid",document_number:"12345678"}
 const x={id:"b",full_name:"Otra persona",email:"FAMILY@example.invalid"}
 assert.deepEqual(guestDuplicateCandidates(p,[p,x,{id:"c",full_name:"María"},{id:"d",email:p.email,merged_into_id:"a"}]).map(y=>[y.profile.id,y.signals]),[["b",["Correo"]]])
})
test("reservation value keeps currencies separate and excludes in-house and cancelled",()=>{
 const row={guestRole:"Titular",fecha_entrada:"2026-11-01",fecha_salida:"2026-11-02",precio_total:10,moneda:"USD",stayKind:"completed"}
 const stats=guestProfileStats({},[row,{...row,moneda:"ARS",precio_total:2000},{...row,stayKind:"cancelada"},{...row,stayKind:"inhouse"}])
 assert.deepEqual(stats.spentByCurrency,{USD:10,ARS:2000});assert.equal(stats.nights,2);assert.equal(stats.stays,3)
})
test("explicit reservation guest selection protects identity and restricted profiles",()=>{
 const draft=guestSelectionDraft({id:"guest",full_name:"Ana Pérez",status:"active"})
 assert.deepEqual(guestSelectionPayload(draft),{guest_profile_id:"guest"})
 assert.throws(()=>guestSelectionPayload({...draft,firstName:"Julia"}),/identidad/)
 assert.throws(()=>guestSelectionPayload({...draft,guestProfileStatus:"restricted"}),/restringido/)
 assert.deepEqual(guestSelectionPayload({}),{})
})

test("country filter treats case differences as one country",()=>{const profiles=[{id:"a",country:"argentina",full_name:"A"},{id:"b",country:"ARGENTINA",full_name:"B"}];assert.equal(guestDirectoryRows(profiles,"",null,"name",{country:"Argentina"}).length,2)})

import{reviewedIdentity}from"../app/pms-next/features/guests/guestDirectoryModel.mjs"
test("reviewed identity rejects shared contact alone and contradictory documents",()=>{
 const a={full_name:"Ana QA",email:"qa@example.invalid",document_type:"DNI",document_number:"12345678",birth_date:"1990-01-01"}
 assert.equal(reviewedIdentity(a,{...a,full_name:"Otra",document_number:null,birth_date:null}).eligible,false)
 assert.equal(reviewedIdentity(a,{...a,document_number:"12345679"}).eligible,false)
 assert.equal(reviewedIdentity(a,{...a,email:"old@example.invalid"}).eligible,true)
})
test("logical consolidation preserves original reservation and deduplicates alias participants",()=>{
 const profiles=[{id:"main",full_name:"Principal",custom_status_id:"custom"},{id:"alias",full_name:"Anterior",email:"old@example.invalid",merged_into_id:"main"},{id:"older",full_name:"Primero",merged_into_id:"alias"}]
 const booking={id:1,guest_profile_id:"older",estado:"finalizada",fecha_entrada:"2026-11-01",fecha_salida:"2026-11-03",precio_total:99,moneda:"ARS"}
 const rows=projectGuestProfiles(profiles,[booking],[{guest_profile_id:"main",reservation_id:1},{guest_profile_id:"alias",reservation_id:1}],today)
 assert.equal(booking.guest_profile_id,"older");assert.equal(rows.length,1);assert.equal(rows[0].history.length,1);assert.equal(rows[0].history[0].guestRole,"Titular");assert.equal(rows[0].spentByCurrency.ARS,99);assert.equal(rows[0].aliases.length,2)
 assert.equal(guestDirectoryRows(rows,"old@example.invalid").length,1);assert.equal(guestDirectoryRows(rows,"",null,"name",{customStatus:"custom"}).length,1);assert.equal(guestDirectoryRows(rows,"",null,"name",{customStatus:"other"}).length,0)
})
