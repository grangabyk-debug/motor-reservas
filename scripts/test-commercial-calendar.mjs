import test from "node:test";import assert from "node:assert/strict";
import{officialDates,daySignals,filterCommercialDates,rateCoverage,prepareInitialRates,normalizeProvider,mergeCalendar,commercialCalendarYears}from "../app/pms-next/features/rates/commercialCalendar.mjs";
import{calendarIndex}from "../app/pms-next/features/rates/rateMatrixModel.mjs";
const dates=officialDates(2027),rooms=[{id:1,tipo:"Doble",activa:true,precio:100},{id:2,tipo:"Doble",activa:true,precio:100}];
test("Carnaval: long weekend and preceding night, no holiday overlap stacking",()=>{assert.equal(daySignals("2027-02-05",dates).longWeekend,true);assert.equal(daySignals("2027-02-06",dates).weekendNight,true);assert.equal(daySignals("2027-02-08",dates).holiday.name,"Carnaval");assert.equal(daySignals("2027-02-10",dates).longWeekend,false);assert.deepEqual(filterCommercialDates(["2027-02-05","2027-02-06","2027-02-07"],"weekend",dates),["2027-02-05","2027-02-06"])});
test("provider validates country, scope and date and never replaces verified date",()=>{const row={countryCode:"AR",nationalHoliday:true,holidayTypes:["Public"],name:"Other",date:"2027-02-08"};const rows=normalizeProvider([row,{...row,countryCode:"US"},{...row,date:"2027-02-31"},{...row,nationalHoliday:false}],2027);assert.equal(rows.length,1);assert.equal(mergeCalendar(2027,rows).find(r=>r.date===row.date).name,"Carnaval")});
test("onboarding uses persisted pricing coverage and intentional closed dates",()=>{const d="2027-01-01",closed={habitacion_id:2,stay_date:d,stop_sell:true};assert.equal(rateCoverage(rooms,[d],[]).complete,false);const coverage=rateCoverage(rooms,[d],[{habitacion_id:1,stay_date:d,price:100},closed]);assert.equal(coverage.complete,true);assert.equal(coverage.closed,1);assert.equal(rateCoverage([],[],[]).complete,false)});
test("initial rates fill only missing records, use base and priority without compounding",()=>{const d="2027-02-06",r={habitacion_id:1,stay_date:d,price:200},index=calendarIndex(rooms,[r]);const args={rooms,days:[d],calendar:dates,weekendPercent:15,holidayPercent:25,toFinal:v=>v*1.21,toNet:v=>v/1.21,percentage:(v,p)=>v*(1+p/100)};assert.equal(prepareInitialRates({...args,index}).payload.length,0);const first=prepareInitialRates({...args,index:calendarIndex(rooms,[])});assert.equal(first.payload.length,2);assert.equal(first.payload[0].price,125);assert.equal(prepareInitialRates({...args,index:calendarIndex(rooms,first.payload)}).payload.length,0);assert.equal(prepareInitialRates({...args,index:calendarIndex(rooms,[{habitacion_id:1,stay_date:d,stop_sell:true}])}).skipped.restrictedOrEmpty,1)});

test("calendar fetch year selection handles invalid dates and year boundaries",()=>{assert.deepEqual(commercialCalendarYears("2026-12-29","2027-01-05"),["2026","2027"]);assert.deepEqual(commercialCalendarYears("2027-02-30",""),[]);assert.deepEqual(commercialCalendarYears("2027-02-01","2027-02-15"),["2027"])});

test("official observed holiday dates suppress original dates from provider",()=>{const raw=["2027-06-17","2027-08-17","2027-10-12","2027-06-21"].map(date=>({date,name:"Provider",verified:false}));const merged=mergeCalendar(2027,raw);for(const date of raw.slice(0,3).map(x=>x.date))assert.equal(merged.some(x=>x.date===date),false);assert.equal(merged.find(x=>x.date==="2027-06-21").name,"Güemes");assert.equal(merged.find(x=>x.date==="2027-08-16").verified,true);assert.equal(merged.find(x=>x.date==="2027-10-11").verified,true)});

import{initialSetupReady,setupRateSignature,setupRatePlan,initialRateBatches}from"../app/pms-next/features/onboarding/initialRateSetup.mjs"
import{dateWindow}from"../app/pms-next/features/rates/rateMatrixModel.mjs"
const setup={propertyId:"test",rooms:[{id:1,nombre:"101",tipo:"Doble",capacidad:2,precio:100,activa:true},{id:2,nombre:"102",tipo:"Doble",capacidad:2,precio:120,activa:true},{id:3,nombre:"103",tipo:"Doble",capacidad:2,precio:130,activa:false}],settings:{preferences:{currency:"ARS",timezone:"America/Argentina/Buenos_Aires",checkin_time:"15:00",checkout_time:"11:00"},taxes:{enabled:false,country:"AR"},setup_confirmations:{preferences:true,taxes:true}},days:dateWindow("2027-01-01",365),rates:[]};const opt={toFinal:v=>v,toNet:v=>v,percentage:(v,p)=>v*(1+p/100)};
test("onboarding reuses each active room reference for all 365 dates without duplicate input",()=>{assert.equal(initialSetupReady(setup),true);const p=setupRatePlan(setup,opt);assert.equal(p.payload.length,730);assert.equal(p.payload.filter(x=>x.habitacion_id===2).every(x=>x.price===120),true);assert.equal(p.payload.some(x=>x.habitacion_id===3),false);assert.equal(initialSetupReady({...setup,settings:{}}),false);assert.throws(()=>setupRatePlan({...setup,settings:{}},opt));assert.equal(setupRatePlan({...setup,rates:p.payload},opt).payload.length,0)});
test("onboarding respects existing prices and restrictions and detects changed snapshot",()=>{const rates=[{habitacion_id:1,stay_date:setup.days[0],price:200,stop_sell:true},{habitacion_id:2,stay_date:setup.days[0],stop_sell:true}];const next={...setup,rates};const p=setupRatePlan(next,opt);assert.equal(p.payload.length,728);assert.equal(p.payload.some(x=>x.stay_date===setup.days[0]),false);assert.notEqual(setupRateSignature(next),setupRateSignature(setup));assert.notEqual(setupRateSignature({...setup,propertyId:"other"}),setupRateSignature(setup))});
test("large generation batches preserve entire dates and do not exceed write limit",()=>{const payload=Array.from({length:31},(_,i)=>setup.days.map(stay_date=>({habitacion_id:i,stay_date}))).flat();const batches=initialRateBatches(payload);assert.equal(batches.flat().length,payload.length);assert.equal(batches.every(x=>x.length<=10000),true);assert.equal(batches.every((x,i)=>!i||batches[i-1].at(-1).stay_date!==x[0].stay_date),true)})

test("future coverage counts only uninterrupted dates for every active room",()=>{const days=dateWindow("2027-01-01",365),rows=days.slice(0,365).flatMap(stay_date=>rooms.map(r=>({habitacion_id:r.id,stay_date,price:100})));assert.equal(rateCoverage(rooms,days,rows).consecutiveDays,365);const tomorrow=dateWindow(days[1],365);assert.equal(rateCoverage(rooms,tomorrow,rows).consecutiveDays,364);const broken=rows.filter(r=>r.stay_date!==days[5]);assert.equal(rateCoverage(rooms,days,broken).consecutiveDays,5);const closed=[...broken,...rooms.map(r=>({habitacion_id:r.id,stay_date:days[5],stop_sell:true}))];assert.equal(rateCoverage(rooms,days,closed).consecutiveDays,365);assert.equal(rateCoverage([],days,rows).consecutiveDays,0)});

import {officialSpecialEvents,argentinaToday,reviewNights,recordedReview,eventReviewState,upcomingSpecialReviews,withSpecialReview} from "../app/pms-next/features/rates/specialDatesModel.mjs"
import {readFileSync} from "node:fs"

test("official named dates distinguish the government holiday from suggested nights and group long weekends",()=>{
 const events=officialSpecialEvents("2026-12-17"),christmas=events[0],newYear=events[1],carnival=events.find(e=>e.name==="Carnaval"),easter=events.find(e=>e.name.startsWith("Semana Santa"))
 assert.equal(christmas.name,"Navidad")
 assert.deepEqual([christmas.from,christmas.to,christmas.nightFrom,christmas.nightTo,christmas.daysUntil],["2026-12-25","2026-12-27","2026-12-24","2026-12-26",8])
 assert.deepEqual([newYear.nightFrom,newYear.nightTo],["2026-12-31","2027-01-02"])
 assert.deepEqual(carnival.holidays.map(d=>d.date),["2027-02-08","2027-02-09"])
 assert.deepEqual([carnival.from,carnival.to,carnival.nightFrom,carnival.nightTo],["2027-02-06","2027-02-09","2027-02-05","2027-02-08"])
 assert.equal(easter.holidays.find(d=>d.date==="2027-03-25").kind,"nonworking")
 assert.equal(easter.holidays.find(d=>d.date==="2027-03-26").kind,"holiday")
 assert.equal(events.some(e=>e.holidays.some(d=>["2027-06-17","2027-08-17","2027-10-12"].includes(d.date))),false)
 assert.equal(new Set(events.map(e=>e.key)).size,events.length)
 assert.ok(events.every(e=>e.holidays.every(d=>d.verified&&d.source==="official-reference")))
 assert.equal(argentinaToday(new Date("2027-01-01T02:00:00Z")),"2026-12-31")
})
test("an unverified provider date cannot become a holiday adjustment or alert",()=>{
 const unverified={date:"2027-02-03",name:"Sin confirmar",source:"nager",verified:false}
 const all=[...officialDates(2027),unverified]
 assert.equal(daySignals(unverified.date,all).holiday,undefined)
 assert.equal(daySignals(unverified.date,all).specialNight,false)
 assert.deepEqual(filterCommercialDates([unverified.date],"holiday",all),[])
 const args={rooms,days:[unverified.date],index:calendarIndex(rooms,[]),calendar:all,weekendPercent:15,holidayPercent:25,toFinal:v=>v,toNet:v=>v,percentage:(v,p)=>v*(1+p/100)}
 assert.equal(prepareInitialRates(args).payload[0].price,100)
})
test("one quiet reminder only for upcoming unreviewed dates; reviewed dates disappear unless actual coverage is missing",()=>{
 const today="2026-12-17",events=officialSpecialEvents(today),event=events[0],days=reviewNights(event,today),rows=days.flatMap(stay_date=>rooms.map(r=>({habitacion_id:r.id,stay_date,price:100}))),base={taxes:{country:"AR"},preferences:{timezone:"America/Argentina/Buenos_Aires"}}
 assert.deepEqual(upcomingSpecialReviews(events,today,base).map(e=>e.name),["Navidad","Año Nuevo"])
 const marked=withSpecialReview(base,event,true,"2026-12-17T12:00:00Z")
 assert.equal(recordedReview(event,marked),true)
 assert.equal(recordedReview(events[1],marked),false)
 assert.deepEqual(marked.preferences,base.preferences)
 assert.equal(recordedReview(event,base),false)
 assert.equal(eventReviewState(event,today,marked,{rooms,rates:rows}).reviewed,true)
 assert.equal(upcomingSpecialReviews(events,today,marked,{rooms,rates:rows}).some(e=>e.key===event.key),false)
 const missing=eventReviewState(event,today,marked,{rooms,rates:rows.filter(row=>row.stay_date!==days[0])})
 assert.equal(missing.reviewed,false)
 assert.equal(missing.missing,2)
 assert.equal(upcomingSpecialReviews(events,today,marked,{rooms,rates:[]}).some(e=>e.key===event.key),true)
 assert.equal(upcomingSpecialReviews(events,today,marked,{rooms:[],rates:[]}).length,0)
 assert.equal(recordedReview(event,withSpecialReview(marked,event,false,"2026-12-17T12:00:00Z")),false)
})
test("special dates selector and dashboard use one shared model, no automatic price updates or AI requests",()=>{
 const source=path=>readFileSync(new URL("../app/pms-next/"+path,import.meta.url),"utf8")
 const ws=source("features/rates/useSpecialDatesController.js"),dialog=source("features/rates/SpecialDatesDialog.jsx"),dashboard=source("features/dashboard/DashboardOperationsPulse.jsx"),review=source("features/rates/specialDateReviewData.js"),host=source("components/system/StarterAssistantHost.jsx")
 assert.match(ws,/specialEvent:event.key/)
 assert.match(ws,/mode:"percent",value:"",specialFilter:"all"/)
 assert.match(dialog,/node\.showModal\(\)/)
 assert.match(dialog,/onEdit\(event\)/)
 assert.match(dashboard,/active&&can\("rates"\)&&canManageRates/)
 assert.match(dashboard,/ratesSpecial:true/)
 assert.match(review,/eq\("property_id",propertyId\)\.eq\("updated_at",row.updated_at\)/)
 assert.doesNotMatch(review,/from\("hotel_rate_calendar"\)\.update|writeCalendar\(/)
 assert.match(host,/d.mode==="ask"&&typeof d.question==="string"/)
 assert.match(ws,/mode:"ask",question/)
})
