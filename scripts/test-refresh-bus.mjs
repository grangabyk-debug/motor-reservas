import test from "node:test"
import assert from "node:assert/strict"
import {createRefreshBus} from "../lib/refreshBus.mjs"
import {notificationIndexes} from "../lib/notificationIndexes.mjs"

function fixture(t,missing=false){
 t.mock.timers.enable({apis:["setTimeout","setInterval","Date"],now:1000000})
 let receive,status,channels=0,removed=0,peer
 const env=Object.assign(new EventTarget(),{
   Date,setInterval,clearInterval,setTimeout,clearTimeout,
   document:Object.assign(new EventTarget(),{visibilityState:"visible"}),
   BroadcastChannel:class{constructor(){peer=this} close(){} postMessage(v){assert.equal(typeof v,"string")}}
 })
 const client={
   auth:{onAuthStateChange(cb){cb("INITIAL_SESSION",{user:{id:"u"}});return {data:{subscription:{unsubscribe(){}}}}}},
   from(){return {select(){return {limit:async()=>({error:missing})}}}},
   channel(){channels++;return {on(_,filter,fn){assert.equal(filter.table,"hl_refresh_signals");receive=fn;return this},subscribe(fn){status=fn}}},
   async removeChannel(){removed++}
 }
 return {watch:createRefreshBus(client,env),env,signal:topic=>receive({new:{topic}}),status:s=>status(s),
  peer:topic=>peer.onmessage({data:topic}),stats:()=>[channels,removed],
  async tick(ms=0){await Promise.resolve();t.mock.timers.tick(ms);await Promise.resolve();await Promise.resolve()}}
}
test("one channel, private topic routing and cleanup",async t=>{
 const h=fixture(t),calls=[]
 const a=h.watch("team",()=>calls.push("team"),4000)
 const b=h.watch("support:b",()=>calls.push("b"),5000)
 await h.tick();h.status("SUBSCRIBED");await h.tick(100)
 h.signal("support:a");h.signal("team");h.signal("team");await h.tick(100)
 assert.deepEqual(calls,["team","b","team"])
 a();b();h.signal("team");await h.tick(10000)
 assert.deepEqual(h.stats(),[1,1]);assert.equal(calls.length,3)
})
test("disconnect restores old cadence, reconnect catches up and idles",async t=>{
 const h=fixture(t);let n=0
 const stop=h.watch("team",()=>n++,4000)
 await h.tick();h.status("SUBSCRIBED");await h.tick(100);await h.tick(15000);assert.equal(n,1)
 h.status("CHANNEL_ERROR");await h.tick(100);await h.tick(4000);await h.tick(100);assert.equal(n,3)
 h.status("SUBSCRIBED");await h.tick(100);await h.tick(5000);assert.equal(n,4)
 stop()
})
test("migration unavailable keeps periodic checks",async t=>{
 const h=fixture(t,true);let n=0
 const stop=h.watch("inbox",()=>n++,10000)
 await h.tick();await h.tick(10000);await h.tick(100);assert.equal(n,1);stop()
})
test("hidden peers skip redundant timers but receive alerts and resume once",async t=>{
 const h=fixture(t);let n=0
 const stop=h.watch("team",()=>n++,4000)
 await h.tick();h.status("SUBSCRIBED");await h.tick(100)
 h.env.document.visibilityState="hidden";await h.tick(58000);h.peer("team");await h.tick(2000)
 assert.equal(n,1);h.signal("team");await h.tick(100);assert.equal(n,2)
 h.env.document.visibilityState="visible";h.env.dispatchEvent(new Event("focus"));h.env.document.dispatchEvent(new Event("visibilitychange"))
 await h.tick(100);assert.equal(n,3);stop()
})
test("a signal during a pending read queues one final reload",async t=>{
 const h=fixture(t);let n=0,done
 const stop=h.watch("team",()=>++n===1?new Promise(r=>{done=r}):null,4000)
 await h.tick();h.status("SUBSCRIBED");await h.tick(100);h.signal("team");await h.tick(100)
 assert.equal(n,1);done();await h.tick(100);assert.equal(n,2);stop()
})
test("selective refresh keeps affected data and uses full fallback for unknowns",()=>{
 assert.deepEqual([...notificationIndexes(["pagos","habitaciones"])].sort(),[1,2,3,4,7,9])
 assert.ok(notificationIndexes(["reservas"]).has(8))
 assert.equal(notificationIndexes(["hotel_operational_events"]),null)
})
