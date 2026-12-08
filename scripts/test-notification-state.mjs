import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
async function load(path){const text=await readFile(new URL(path,import.meta.url),"utf8");return import("data:text/javascript;base64,"+Buffer.from(text).toString("base64"));}
const read=await load("../app/pms-next/components/system/notificationReadState.js");
const sound=await load("../app/pms-next/components/system/notificationSound.js");
test("ordinary balance alert remains read across midnight",()=>{
 assert.equal(read.balanceReadKey(303,"2026-12-07",false),read.balanceReadKey(303,"2026-12-08",false));
 assert.notEqual(read.balanceReadKey(303,"2026-12-07",true),read.balanceReadKey(303,"2026-12-08",true));
 assert.ok(read.normalizeReadIds(["balance-303-2026-12-07"]).has("balance-303"));
 assert.ok(!read.normalizeReadIds(["balance-303"]).has("balance-checkout-303-2026-12-08"));
});
test("read acknowledgements are retrieved beyond the API cap",async()=>{
 const rows=Array.from({length:1201},(_,i)=>({id:i+1})),ranges=[];
 const result=await read.loadReadRows(()=>({async range(a,b){ranges.push([a,b]);return {data:rows.slice(a,b+1),error:null}}}));
 assert.equal(result.data.length,1201);assert.deepEqual(ranges,[[0,499],[500,999],[1000,1499]]);
 const failed=await read.loadReadRows(()=>({async range(){return {data:null,error:"network"}}}));
 assert.equal(failed.data,null);assert.equal(failed.error,"network");
});
test("sound preferences stay independent by hotel and retain safe defaults",()=>{
 assert.deepEqual(sound.normalizeSound({tone:"invalid",minutes:1}),{enabled:true,tone:"reception",minutes:3});
 sound.setSoundPreference("hotel-a",{enabled:false,tone:"classic",minutes:5});
 sound.setSoundPreference("hotel-b",{enabled:true,tone:"chime",minutes:2});
 assert.deepEqual(sound.getSoundPreference("hotel-a"),{enabled:false,tone:"classic",minutes:5});
 assert.deepEqual(sound.getSoundPreference("hotel-b"),{enabled:true,tone:"chime",minutes:2});
 assert.deepEqual(sound.getSoundPreference("hotel-c"),{enabled:true,tone:"reception",minutes:3});
});
