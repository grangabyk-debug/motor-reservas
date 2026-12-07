import test from "node:test";
import assert from "node:assert/strict";
import {validateOnboardClient} from "../app/api/platform/onboard-client/validateOnboardClient.mjs";
const body={propertyName:" Hotel QA ",ownerEmail:" QA@EXAMPLE.INVALID "};
test("launch defaults and non-overridable capacity and modules",()=>{
 const {value}=validateOnboardClient({...body,roomLimit:100,roomTier:"201+",modules:["ai","channel_manager"]});
 assert.equal(value.ownerEmail,"qa@example.invalid");assert.equal(value.propertyName,"Hotel QA");assert.equal(value.roomLimit,15);assert.equal(value.roomTier,"11-25");assert.deepEqual(value.modules,["core_pms","finance","housekeeping"]);assert.equal(value.trialDays,14);assert.equal(value.priceAmount,59900);
});
test("admin can retain an agreed price or disable trial",()=>{const {value}=validateOnboardClient({...body,priceAmount:55000,trialDays:0});assert.equal(value.priceAmount,55000);assert.equal(value.trialDays,0)});
test("invalid fields fail before any external call",()=>{
 for(const patch of [{trialDays:"bad"},{trialDays:1},{trialDays:15},{trialDays:14.1},{trialDays:true},{priceAmount:-1},{priceAmount:"NaN"},{priceAmount:"12.345"},{priceAmount:false},{planCode:"wrong"},{priceCurrency:"BTC"},{billingCycle:"weekly"},{ownerEmail:"bad"},{propertyName:""},{planCode:"custom",roomLimit:1.5},{planCode:"custom",modules:["bad code"]}])assert.ok(validateOnboardClient({...body,...patch}).error,JSON.stringify(patch));
 assert.ok(validateOnboardClient(null).error);
});
test("custom plans preserve valid separate agreements",()=>{const {value}=validateOnboardClient({...body,planCode:"custom",roomLimit:50,trialDays:30,priceCurrency:"USD",priceAmount:120,billingCycle:"annual",modules:["finance","finance","core_pms"]});assert.equal(value.roomTier,"26-50");assert.equal(value.trialDays,30);assert.deepEqual(value.modules,["finance","core_pms"])});
