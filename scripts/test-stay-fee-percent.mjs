import test from "node:test";
import assert from "node:assert/strict";
import {stayFeePercent} from "../app/pms-next/features/reservations/stayFeePercent.mjs";
test("free early and late stay options stay free",()=>{assert.equal(stayFeePercent(0),0);assert.equal(stayFeePercent("0"),0)});
test("only absent or invalid settings use the default",()=>{for(const v of [null,undefined,"","bad",Infinity,false])assert.equal(stayFeePercent(v),35);assert.equal(stayFeePercent(20),20);assert.equal(stayFeePercent(120),100);assert.equal(stayFeePercent(-5),0)});
