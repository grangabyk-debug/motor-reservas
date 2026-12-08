import test from "node:test";
import assert from "node:assert/strict";
import {argentinaDate,quoteStatus} from "../app/pms-next/core/fxQuote.mjs";
test("Argentina civil date does not advance at UTC midnight",()=>assert.equal(argentinaDate(new Date("2026-12-08T01:30:00Z")),"2026-12-07"));
test("latest banking publication is clearly distinct from today",()=>{const q=quoteStatus({rate:1645,asOf:"2026-12-04"},"2026-12-07");assert.equal(q.usable,true);assert.equal(q.previous,true);assert.equal(q.age,3);assert.equal(quoteStatus({rate:1645,asOf:"2026-12-07"},"2026-12-07").previous,false)});
test("invalid and stale exchange quotes cannot enable cross-currency payments",()=>{for(const q of [null,{rate:0,asOf:"2026-12-07"},{rate:Infinity,asOf:"2026-12-07"},{rate:1645},{rate:1645,asOf:"2026-12-08"},{rate:1645,asOf:"2026-02-30"},{rate:1535,asOf:"2026-09-09"}])assert.equal(quoteStatus(q,"2026-12-07").usable,false)});
