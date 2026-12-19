import test from "node:test";import assert from "node:assert/strict";import{listActions,activeFilterCount,stateLabel,folders,matchesReservationSearch}from "../app/pms-next/features/reservations/reservationListPresentation.mjs";test("operational actions follow reservation state",()=>{assert.equal(listActions({estado:"confirmada"},"active").primary,"checkin");assert.equal(listActions({estado:"alojado"},"active").primary,"checkout");assert.equal(listActions({estado:"finalizada"},"active").primary,null);assert.equal(listActions({estado:"alojado"},"active").noShow,false);assert.equal(listActions({estado:"confirmada",no_show:true},"noshow").primary,null);assert.equal(listActions({estado:"confirmada",no_show:true},"noshow").noShow,true);assert.equal(listActions({estado:"cancelada"},"trash").restore,true);assert.equal(listActions({estado:"cancelada"},"trash").record,true)});test("folder names and filters reflect existing choices",()=>{assert.deepEqual(folders.map(x=>x[0]),["active","noshow","trash"]);assert.equal(activeFilterCount("all","all"),0);assert.equal(activeFilterCount("due","today"),2);assert.equal(stateLabel({no_show:true}),"No Show");assert.equal(stateLabel({estado:"finalizada"}),"Finalizada")});
test("reservation search matches accents, multiple name terms, email, formatted phone and references",()=>{
 const item={id:42,numero_reserva:"HL-123",nombre_huesped:"María Pérez",email_huesped:"maria@example.invalid",telefono_huesped:"+54 9 11 5555-0123",codigo_canal:"OTA-789",rooms:[{nombre:"204"}]}
 for(const q of ["perez maria","MARÍA","maria@example.invalid","11 5555 0123","HL-123","OTA-789","204","42",""])assert.equal(matchesReservationSearch(item,q),true,q)
 for(const q of ["otro@example.invalid","Pérez 999","55550124"])assert.equal(matchesReservationSearch(item,q),false,q)
});

import{matchesListFilters,sortListRows,cleanColumns,defaultColumns,columnValue,reservationAmounts,paymentState,paymentLabel}from "../app/pms-next/features/reservations/reservationTableModel.mjs";
test("stay overlaps nights, checkout is excluded from occupancy",()=>{
 const r={fecha_entrada:"2026-12-15",fecha_salida:"2026-12-18",created_at:"2026-12-01T12:00:00Z",estado:"confirmada",rooms:[{tipo:"Doble"}],regimen:"Desayuno"}
 assert.equal(matchesListFilters(r,["stay"],{stay:{from:"2026-12-18",to:"2026-12-18"}}),false)
 assert.equal(matchesListFilters(r,["stay","category"],{stay:{from:"2026-12-17",to:"2026-12-18"},category:["Doble"]}),true)
 assert.equal(matchesListFilters(r,["arrival"],{arrival:{from:"2026-12-16"}}),false)
 assert.equal(matchesListFilters(r,["booked"],{booked:{from:"2026-12-01",to:"2026-12-01"}}),true)
 assert.equal(matchesListFilters({...r,no_show:true},["status"],{status:["confirmada"]}),false)
 assert.equal(matchesListFilters(r,[],{category:["Otra"]}),true)
});
test("sort amounts separately by currency and keep mandatory columns",()=>{
 const rows=[{id:1,moneda:"USD",precio_total:1,paid:0},{id:2,moneda:"ARS",precio_total:500,paid:200},{id:3,moneda:"ARS",precio_total:100,paid:0}]
 assert.deepEqual(sortListRows(rows,"total","desc").map(r=>r.id),[2,3,1])
 assert.equal(columnValue(rows[1],"balance"),300)
 assert.deepEqual(cleanColumns(["guest","total","total","invalid"]),["number","guest","total"])
 assert.deepEqual(cleanColumns(defaultColumns),defaultColumns)
});

import{normalizeTablePreferences,reservationPreferenceKey}from "../app/pms-next/features/reservations/reservationTablePreferences.mjs";
test("table preferences sanitize stale schema, invalid dates, required columns and page sizes",()=>{
 const p=normalizeTablePreferences({filters:{enabled:["arrival","invalid","status","status"],values:{arrival:{from:"2026-12-31",to:"2026-12-01"},status:["confirmada","confirmada",42]}},columns:["room","total","invalid"],sort:{key:"invalid",direction:"asc"},pageSize:500});
 assert.deepEqual(p.filters,{enabled:["arrival","status"],values:{status:["confirmada"]}});
 assert.deepEqual(p.columns,["guest","number","room","total"]);
 assert.deepEqual(p.sort,{key:"booked",direction:"asc"});assert.equal(p.pageSize,25);
 assert.deepEqual(normalizeTablePreferences(p),p);
 assert.deepEqual(normalizeTablePreferences({filters:{enabled:[],values:{status:["confirmada"]}}}).filters,{enabled:[],values:{}});
});
test("preferences are scoped by authenticated user and property",()=>{
 assert.notEqual(reservationPreferenceKey("u1","p1"),reservationPreferenceKey("u1","p2"));
 assert.notEqual(reservationPreferenceKey("u1","p1"),reservationPreferenceKey("u2","p1"));
 assert.equal(reservationPreferenceKey(null,"p1"),null);
 assert.notEqual(reservationPreferenceKey("a:b","c"),reservationPreferenceKey("a","b:c"));
});

import{reservationXlsx}from "../app/pms-next/features/reservations/reservationXlsx.mjs";
test("native Excel package has valid ZIP directory, XML cells, and no formulas from user text",()=>{
 const bytes=reservationXlsx([["Reserva","Huésped","Total"],["00012","=1+1 & <Pérez>",125.5]]);
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),decoder=new TextDecoder(),files={};let p=0;
 while(v.getUint32(p,true)===0x04034b50){
  const length=v.getUint32(p+18,true),nl=v.getUint16(p+26,true),el=v.getUint16(p+28,true),name=decoder.decode(bytes.slice(p+30,p+30+nl)),start=p+30+nl+el;files[name]=decoder.decode(bytes.slice(start,start+length));p=start+length;
 }
 assert.equal(Object.keys(files).length,5);assert.equal(v.getUint32(p,true),0x02014b50);
 const end=bytes.length-22;assert.equal(v.getUint32(end,true),0x06054b50);assert.equal(v.getUint16(end+10,true),5);assert.equal(v.getUint32(end+16,true),p);
 const sheet=files["xl/worksheets/sheet1.xml"];assert.match(sheet,/t="inlineStr"><is><t xml:space="preserve">00012/);assert.match(sheet,/=1\+1 &amp; &lt;Pérez&gt;/);assert.match(sheet,/<c r="C2"><v>125.5<\/v><\/c>/);assert.doesNotMatch(sheet,/<f[ >]/);
});

import{filterOptions}from "../app/pms-next/features/reservations/reservationTableModel.mjs";
test("reservation tag filters use stable ids and preserve archived history",()=>{const a={id:1,tags:[{id:"tag-a",label:"Llegada tarde",active:true},{id:"tag-b",label:"VIP",active:false}]};const b={id:2,tags:[{id:"tag-a",label:"Llegada tarde",active:true}]};assert.deepEqual(filterOptions([a,b],"tags"),[["tag-a","Llegada tarde"],["tag-b","VIP (archivada)"]]);assert.equal(matchesListFilters(a,["tags"],{tags:["tag-b"]}),true);assert.equal(matchesListFilters(b,["tags"],{tags:["tag-b"]}),false);assert.equal(matchesListFilters(a,["tags"],{tags:["VIP"]}),false);assert.equal(columnValue(a,"tags"),"Llegada tarde, VIP");assert.equal(columnValue({},"tags"),"")});

import{exportFinanceModel,financialExportColumns,financialExportValue}from "../app/pms-next/features/reservations/reservationExportFinance.mjs";
test("export balances and held deposits are separated by currency and exclude void/applied amounts",()=>{
 const rows=[{id:1,moneda:"ARS"},{id:2,moneda:"USD"}], data={folios:[{id:"a",reservation_id:1,currency:"ARS"},{id:"b",reservation_id:1,currency:"USD"}],items:[{folio_id:"a",reservation_id:1,currency:"ARS",status:"active",total:150.25},{folio_id:"a",reservation_id:1,currency:"ARS",status:"void",total:99},{folio_id:"b",reservation_id:1,currency:"USD",status:"active",total:20}],allocations:[{folio_id:"a",reservation_id:1,currency:"ARS",amount:50.10},{folio_id:"b",reservation_id:1,currency:"USD",amount:25}],deposits:[{reserva_id:1,currency:"USD",status:"held",amount:8},{reserva_id:1,currency:"USD",status:"applied",amount:7},{reserva_id:1,currency:"ARS",status:"refunded",amount:100}]};
 const m=exportFinanceModel(rows,data);assert.deepEqual(m.currencies,["ARS","USD"]);assert.equal(financialExportValue(m,1,"folioBalance","ARS"),100.15);assert.equal(financialExportValue(m,1,"folioBalance","USD"),-5);assert.equal(financialExportValue(m,1,"heldDeposit","USD"),8);assert.equal(financialExportValue(m,1,"heldDeposit","ARS"),0);assert.equal(financialExportValue(m,2,"folioBalance","USD"),"");assert.equal(financialExportColumns(["folioBalance","heldDeposit"],m).length,4);
 assert.throws(()=>exportFinanceModel(rows,{...data,allocations:[{...data.allocations[0],currency:"USD"}]}),/conciliación/);
});

test("favorite tag preferences are bounded, unique and exclude invalid values",()=>{const ids=Array.from({length:6},(_,i)=>"00000000-0000-0000-0000-"+String(i+1).padStart(12,"0"));assert.deepEqual(normalizeTablePreferences({favorites:["invalid",ids[0],...ids]}).favorites,ids.slice(0,5));});

import {roomArrivalState,roomSelection} from "../app/pms-next/features/reservations/reservationRoomArrivalModel.mjs"

test("opening Reservations or closing check-in with no selection leaves the arrival state empty",()=>{
 const day="2026-12-17"
 const reservation={estado:"confirmada",habitacion_id:7,fecha_entrada:day,fecha_salida:"2026-12-18"}
 for(const item of [null,undefined]){
  const closed=roomArrivalState(item,day)
  assert.deepEqual(closed,{active:[],checked:[],pending:[],eligible:[],partial:false})
  assert.deepEqual(roomSelection(closed,["7"]),[])
 }
 const opened=roomArrivalState(reservation,day)
 assert.deepEqual(roomSelection(opened,["7"]),[7])
 const unassigned=roomArrivalState({...reservation,planning_pending_rooms:[{source:8}]},day)
 assert.deepEqual(roomSelection(unassigned,["7"]),[])
 assert.deepEqual(roomArrivalState(null,day).eligible,[])
})

test("no show preserves the contract but excludes waived or absent penalties from collection",()=>{
 for(const status of ["none","waived",undefined]){
  const r=Object.freeze({estado:"confirmada",no_show:true,no_show_penalty_status:status,no_show_penalty_amount:80,precio_total:300,paid:0})
  assert.deepEqual(reservationAmounts(r),{total:0,balance:0,payment:"free"})
  assert.equal(columnValue(r,"total"),0)
  assert.equal(columnValue(r,"balance"),0)
  assert.equal(paymentLabel(paymentState(r,0)),"Sin cargo")
  const row={...r,payment:paymentState(r,0)}
  assert.equal(matchesListFilters(row,["payment"],{payment:["due"]}),false)
  assert.equal(matchesListFilters(row,["payment"],{payment:["free"]}),true)
  assert.equal(r.precio_total,300)
  assert.deepEqual(reservationAmounts(r,22),{total:0,balance:-22,payment:"credit"})
 }
})
test("charged penalty, returned money and re-opening use the correct amount in cents",()=>{
 const r={estado:"confirmada",no_show:true,no_show_penalty_status:"charged",no_show_penalty_amount:"80.01",precio_total:"320.01",paid:"80.01"}
 assert.deepEqual(reservationAmounts(r),{total:80.01,balance:0,payment:"paid"})
 assert.deepEqual(reservationAmounts(r,80),{total:80.01,balance:0.01,payment:"pending"})
 assert.equal(paymentState(r,0),"due")
 assert.equal(paymentLabel(paymentState(r,90)),"Saldo a favor")
 assert.deepEqual(reservationAmounts({...r,no_show:false}),{total:320.01,balance:240,payment:"pending"})
 assert.equal(paymentState({precio_total:0},0),"paid")
})
import{cancellationLines,serviceLines}from "../app/pms-next/features/reservations/reservationPriceLines.mjs"
test("cancelled folio compares only the applicable penalty, never the previous nightly rate",()=>{
 const r={estado:"cancelada",tarifa_noche:500,precio_total:0,cancellation_penalty_status:"none"}
 assert.deepEqual(cancellationLines(r),[])
 assert.deepEqual(cancellationLines({...r,cancellation_penalty_status:"waived"}),[])
 assert.equal(paymentState(r,0),"free")
 const charged={...r,precio_total:121,precio_sin_impuestos_nacionales:100,cancellation_penalty_status:"charged"}
 assert.deepEqual(cancellationLines(charged).map(x=>[x.amount,x.finalAmount]),[[100,121]])
 assert.equal(paymentState(charged,121),"paid")
 assert.equal(cancellationLines({...r,estado:"confirmada"}),null)
})
test("pending assignment keeps record access and in-house stays offer departure without cancellation",()=>{
 const r={estado:"confirmada",planning_pending_rooms:[{category:"Doble"}]}
 assert.equal(columnValue(r,"room"),"Por asignar")
 assert.equal(columnValue({...r,rooms:[{nombre:"101"}]},"room"),"101, Por asignar")
 assert.equal(listActions(r,"active").primary,null)
 assert.equal(listActions(r,"active").record,true)
 assert.equal(listActions({...r,planning_pending_rooms:[]},"active").primary,"checkin")
 assert.equal(listActions({estado:"alojado"},"active").cancel,false)
 assert.equal(listActions({estado:"alojado"},"active").primary,"checkout")
 assert.equal(listActions({estado:"pendiente"},"active").cancel,true)
})

test("price breakdown keeps the original stay separate from penalties",()=>{
 const booking={estado:"confirmada",noches:2,tarifa_noche:100,servicios:[{total:15,nombre:"Desayuno"}]}
 const absence={...booking,no_show:true,servicios:[...booking.servicios,{total:60,no_show_penalty:true}]}
 assert.deepEqual(serviceLines(booking).map(x=>x.amount),[200,15])
 assert.deepEqual(serviceLines(absence).map(x=>x.amount),[200,15])
 assert.deepEqual(serviceLines({...booking,estado:"cancelada",cancellation_penalty_status:"none"}),[])
 assert.deepEqual(serviceLines({...booking,estado:"cancelada",cancellation_penalty_status:"charged",precio_total:121,precio_sin_impuestos_nacionales:100}).map(x=>x.finalAmount),[121])
})
