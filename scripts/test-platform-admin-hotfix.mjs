import test from "node:test";
import assert from "node:assert/strict";
import {safePmsNext} from "../lib/safePmsNext.mjs";
import {platformAdminAccess} from "../lib/platformAdminAccess.mjs";
test("Only exact internal admin paths may be restored",()=>{
 for(const path of ["/pms-admin","/pms-admin/nuevo","/pms-next?view=planning"])assert.equal(safePmsNext(path),path);
 for(const path of ["https://evil.invalid","//evil.invalid","/pms-admin/other","/pms-admin%2fother","/api/platform/onboard-client"])assert.equal(safePmsNext(path),"/pms-next");
});
test("Admin access fails closed",async()=>{
 const client=(user,result)=>({auth:{getUser:async()=>({data:{user}})},rpc:async n=>{assert.equal(n,"hl_is_platform_admin");return result}});
 assert.equal(await platformAdminAccess(client(null,{data:true})),"login");
 assert.equal(await platformAdminAccess(client({id:"qa"},{data:true,error:null})),"allowed");
 for(const result of [{data:false},{data:"true"},{data:null},{data:true,error:{message:"denied"}}])assert.equal(await platformAdminAccess(client({id:"qa"},result)),"denied");
 assert.equal(await platformAdminAccess({auth:{getUser:async()=>{throw Error("unavailable")}}}),"denied");
});
