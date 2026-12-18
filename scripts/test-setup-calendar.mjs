import test from "node:test"
import assert from "node:assert/strict"
import {unpackSetupCalendar,stageProgress} from "../app/pms-next/features/onboarding/setupCalendar.mjs"
import {setupChecklist} from "../app/pms-next/features/onboarding/setupProgress.mjs"
import {setupRateSignature} from "../app/pms-next/features/onboarding/initialRateSetup.mjs"
import {rateCoverage} from "../app/pms-next/features/rates/commercialCalendar.mjs"
const days=["2026-12-17","2026-12-18","2026-12-19"]
const rooms=[1,2,3].map(id=>({id,tipo:"Doble",activa:true}))
test("setup preserves closed nights, inherited prices and ambiguous nights",()=>{
 const raw=[[1,120,false,[0,2],"a"],[2,150,false,[2],"b"],[3,null,true,[1],"c"]]
 const current=unpackSetupCalendar(raw,days)
 const normal=[[1,120,false,0],[3,null,true,1],[1,120,false,2],[2,150,false,2]].map(([habitacion_id,price,stop_sell,n])=>({habitacion_id,price,stop_sell,stay_date:days[n]}))
 const summary=rateCoverage(rooms,days,current.rates)
 assert.deepEqual(summary,rateCoverage(rooms,days,normal))
 assert.equal(summary.ambiguous,1)
 assert.equal(summary.closed,1)
 assert.equal(summary.consecutiveDays,1)
 const signature=setupRateSignature({...current,days,rooms})
 raw[0][4]="new"
 assert.notEqual(signature,setupRateSignature({...unpackSetupCalendar(raw,days),days,rooms}))
})
test("invalid data is never interpreted as an empty calendar",()=>{
 assert.throws(()=>unpackSetupCalendar(null,days))
 assert.throws(()=>unpackSetupCalendar([[1,10,false,[365],""]],days))
 assert.equal(unpackSetupCalendar([],days).rates.length,0)
})
test("five stages cover every setup requirement exactly once",()=>{
 const checks=setupChecklist({})
 const groups=stageProgress(checks)
 assert.equal(groups.length,5)
 assert.deepEqual(groups.flatMap(g=>g.items),checks)
 assert.equal(groups.some(g=>g.done),false)
})
