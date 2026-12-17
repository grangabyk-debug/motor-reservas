import test from "node:test";import assert from "node:assert/strict";import{normalizeZoom,zoomStep,zoomScrollLeft,zoomPercent,wheelPixels}from "../app/pms-next/features/planning/planningZoom.mjs";
test("zoom reuses existing bounds and baseline",()=>{assert.equal(normalizeZoom(0),38);assert.equal(normalizeZoom(200),80);assert.equal(normalizeZoom(12),28);assert.equal(zoomStep(80,1),80);assert.equal(zoomStep(28,-1),28);assert.equal(zoomStep(38,1),40);assert.equal(zoomStep(38,-1),36);assert.equal(zoomPercent(38),100)});
test("date under cursor stays at same timeline offset",()=>{const left=380,offset=190,next=zoomScrollLeft(left,offset,38,50);assert.equal((next+offset)/50,(left+offset)/38);assert.equal(zoomScrollLeft(next,offset,50,38),left);assert.equal(zoomScrollLeft(0,190,38,28),0);assert.equal(zoomScrollLeft(900,400,38,80,1000),1000)});
test("wheel delta handles mouse and trackpad units",()=>{assert.equal(wheelPixels(3,1),48);assert.equal(wheelPixels(-1,2,300),-300);assert.equal(wheelPixels(20,0),20)});

import{sortRoomsForView,groupRoomsForView,normalizeRoomViewOrder}from"../app/pms-next/core/roomOrder.js";
test("shared room order is deterministic across Planning and both rate tabs",()=>{const rooms=[{id:1,nombre:"303",tipo:"Cuádruple",floor_sort:3,floor_name:"3"},{id:2,nombre:"102",tipo:"Doble",floor_sort:1,floor_name:"1"},{id:3,nombre:"201",tipo:"Triple",floor_sort:2,floor_name:"2"},{id:4,nombre:"101",tipo:"Doble",floor_sort:1,floor_name:"1"}];for(const mode of ["category","floor","number"]){assert.deepEqual(groupRoomsForView(rooms,mode).flatMap(g=>g.rooms.map(r=>r.id)),sortRoomsForView(rooms,mode).map(r=>r.id))}assert.deepEqual(sortRoomsForView(rooms).map(r=>r.id),[4,2,3,1]);assert.equal(normalizeRoomViewOrder("unknown"),"category");assert.equal(groupRoomsForView(rooms,"number")[0].flat,true);assert.equal(rooms[0].id,1)});

test("group boundaries preserve the precise sorted room order even for spelling variants",()=>{const rooms=[{id:1,nombre:"1",tipo:"Doble",floor_sort:1},{id:2,nombre:"2",tipo:"doble",floor_sort:2},{id:3,nombre:"3",tipo:"Doble",floor_sort:3}];assert.deepEqual(groupRoomsForView(rooms).flatMap(g=>g.rooms.map(r=>r.id)),sortRoomsForView(rooms).map(r=>r.id))});

import{rateDayWidth}from"../app/pms-next/features/rates/rateViewport.mjs";
test("monthly rate viewport defaults to about fifteen days without changing thirty-day data range",()=>{for(const width of [900,1160,1440,1920]){const room=150,day=rateDayWidth(width,room,30,38);assert.ok(Math.abs((width-room-8)/day-15)<0.4);assert.ok(room+30*day>width);assert.ok(rateDayWidth(width,room,30,28)<day);assert.ok(rateDayWidth(width,room,30,80)>day)}assert.equal(rateDayWidth(1160,150,30,38),rateDayWidth(1160,150,30,0));assert.ok(rateDayWidth(360,125,30,38)>=30);assert.ok(rateDayWidth(1160,150,7,38)>rateDayWidth(1160,150,30,38))});

import {nextPlanningZoom,planningWheelStep,planningDayCount,ZOOM_MIN,ZOOM_DEFAULT,ZOOM_MAX} from "../app/pms-next/features/planning/planningZoom.mjs"
import {applyPlanningSetting,normalizePlanningPreferences,planningDisplayPreferences} from "../app/pms-next/features/planning/planningPreferencesModel.mjs"
import {planningPeriodDayWidth} from "../app/pms-next/features/planning/planningCalendarPresentation.mjs"

test("a single wheel notch works in both directions and tiny trackpad deltas accumulate",()=>{
 for(const mode of [0,1,2]){
  const up=planningWheelStep(null,-1,mode,10)
  assert.equal(up.step,1)
  assert.equal(planningWheelStep(up,1,mode,20).step,-1)
  if(mode)assert.equal(planningWheelStep(up,-1,mode,20).step,1)
 }
 let state=planningWheelStep(null,1,0,0)
 for(let i=1;i<64;i++){
  state=planningWheelStep(state,1,0,i)
  assert.equal(state.step,0)
 }
 assert.equal(planningWheelStep(state,1,0,64).step,-1)
 assert.equal(planningWheelStep(state,1,0,500).step,-1)
})

test("button and wheel updates compose, reset, and preserve the other period across reloads",()=>{
 let prefs=normalizePlanningPreferences({rangeDays:14,zoom:56})
 const step=direction=>value=>nextPlanningZoom(value,direction)
 const apply=update=>{prefs=applyPlanningSetting(prefs,"zoom",update)}
 const percent=()=>zoomPercent(planningDisplayPreferences(prefs).zoom)
 apply(step(1));apply(step(1))
 assert.equal(percent(),120)
 apply(step(-1));assert.equal(percent(),110)
 apply(ZOOM_DEFAULT);assert.equal(percent(),100)
 apply(step(-1));assert.equal(percent(),90)
 prefs=normalizePlanningPreferences(JSON.parse(JSON.stringify(prefs)))
 assert.equal(percent(),90)
 prefs=applyPlanningSetting(prefs,"rangeDays",52)
 assert.equal(percent(),147)
 apply(step(1));assert.equal(percent(),150)
 prefs=applyPlanningSetting(prefs,"rangeDays",7)
 assert.equal(percent(),90)
 assert.equal(nextPlanningZoom(ZOOM_MIN,-1),ZOOM_MIN)
 assert.equal(nextPlanningZoom(ZOOM_MAX,1),ZOOM_MAX)
})

test("zooming out fills the calendar with extra dates, without moving the selected period or refetching per notch",()=>{
 for(const range of [4,7,14,21,28,52]){
  const loaded=planningDayCount(range,ZOOM_MIN)
  assert.equal(planningDayCount(range,ZOOM_DEFAULT),range)
  for(let level=ZOOM_MIN;level<=ZOOM_MAX;level=nextPlanningZoom(level,1)){
   const rendered=planningDayCount(range,level)
   assert.ok(rendered<=loaded&&rendered>=range)
   if(range===52)assert.equal(rendered,52)
   for(const width of [390,1188,1440,1920]){
    const column=planningPeriodDayWidth(width,178,range,level)
    assert.ok(column*rendered>=width-178-0.01)
    if(level<ZOOM_MAX)assert.ok(planningPeriodDayWidth(width,178,range,nextPlanningZoom(level,1))>column)
   }
   if(level===ZOOM_MAX)break
  }
 }
 assert.equal(planningDayCount(14,nextPlanningZoom(38,-1)),16)
 assert.equal(planningDayCount(14,nextPlanningZoom(nextPlanningZoom(38,-1),-1)),18)
})

import {planningPreferencesKey,readPlanningPreferences,savePlanningChanges,syncPlanningPreferences} from "../app/pms-next/features/planning/planningPreferencesModel.mjs"

function testPreferences(){
 const data=new Map(),writes=[]
 return {writes,getItem:key=>data.get(key)??null,setItem(key,value){data.set(key,value);writes.push(key)}}
}

test("a legacy tab cannot undo a wheel change after the gesture ends or after reload",()=>{
 for(const rangeDays of [4,7,14,21,28,52])for(const direction of [-1,1]){
  const storage=testPreferences(),key=planningPreferencesKey("u","p")
  const legacy={rangeDays,zoom:38,compactRows:true}
  storage.setItem(key,JSON.stringify(legacy))
  const initial=readPlanningPreferences(storage,key,"p")
  const changed=applyPlanningSetting(initial,"zoom",value=>nextPlanningZoom(value,direction))
  savePlanningChanges(storage,key,initial,changed)
  assert.deepEqual(storage.writes,[key,key+(rangeDays===52?":zoom":":periodZoom")])
  // A tab predating periodZoom sends its own settings after the user stops scrolling.
  storage.setItem(key,JSON.stringify({...legacy,compactRows:false}))
  const fromDisk=readPlanningPreferences(storage,key,"p")
  const active=syncPlanningPreferences(changed,fromDisk)
  for(const prefs of [active,fromDisk]){
   assert.equal(zoomPercent(planningDisplayPreferences(prefs).zoom),100+10*direction)
   assert.equal(prefs.compactRows,false)
  }
  const reset=applyPlanningSetting(active,"zoom",ZOOM_DEFAULT)
  savePlanningChanges(storage,key,active,reset)
  assert.equal(planningDisplayPreferences(readPlanningPreferences(storage,key,"p")).zoom,ZOOM_DEFAULT)
 }
})

test("independent zoom keys respect user, property, extended view and previous settings",()=>{
 const storage=testPreferences(),key=planningPreferencesKey("a","p")
 storage.setItem(key,JSON.stringify({rangeDays:14,zoom:56,periodZoom:34.2,compactRows:false}))
 const start=readPlanningPreferences(storage,key,"p")
 assert.equal(start.zoom,56)
 assert.equal(start.periodZoom,34.2)
 const short=applyPlanningSetting(start,"zoom",41.8)
 savePlanningChanges(storage,key,start,short)
 const long=applyPlanningSetting({...short,rangeDays:52},"zoom",45.6)
 savePlanningChanges(storage,key,short,long)
 // A stale tab changes an unrelated setting.
 savePlanningChanges(storage,key,start,{...start,compactRows:true})
 const reopened=readPlanningPreferences(storage,key,"p")
 assert.deepEqual([reopened.zoom,reopened.periodZoom,reopened.compactRows],[45.6,41.8,true])
 for(const other of [planningPreferencesKey("b","p"),planningPreferencesKey("a","q"),""]){
  const separate=readPlanningPreferences(storage,other,"p")
  assert.deepEqual([separate.zoom,separate.periodZoom],[38,38])
 }
 const active=syncPlanningPreferences({...start,showFilters:true},reopened)
 assert.deepEqual([active.zoom,active.periodZoom,active.showFilters],[56,34.2,true])
 assert.equal(readPlanningPreferences({getItem(){throw Error("disabled")}},key,"p").periodZoom,38)
})
