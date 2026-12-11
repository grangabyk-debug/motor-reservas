// Offline regression suite: run with node scripts/qa-modular-access.mjs
// Reads actual checked-out source; no network, credentials, or database writes.
import { readFileSync } from "node:fs";
function testNavigation(source){
  const api=new Function(source.replace(/\bexport\s+(?=(const|function)\b)/g,"")+"\nreturn {ALL_VIEWS,VIEW_MODULES,getAllowedViews,canOpenView,filterNavForRole,ROLE_VIEWS};")();
  const {ALL_VIEWS,VIEW_MODULES,getAllowedViews,canOpenView,filterNavForRole,ROLE_VIEWS}=api;
  const base=["core_pms","finance","housekeeping"];
  const extras=["ai","automations","channel_manager","groups","guest_crm","intelligence","keys_access","maintenance","purchasing","revenue","upselling","website_booking"];
  const catalog=[...base,...extras],roles=Object.keys(ROLE_VIEWS);
  const check=(condition,label)=>{if(!condition)throw new Error(label)};
  check(ALL_VIEWS.every(v=>catalog.includes(VIEW_MODULES[v])),"Unmapped or unknown module");
  let combinations=0, roleCases=0, checks=0;
  const baseline=new Set(getAllowedViews("owner",{__modules:Object.fromEntries(catalog.map(k=>[k,base.includes(k)])),guest_requests:true}));
  for(let mask=0;mask<2**extras.length;mask++){
    const enabled=new Set([...base,...extras.filter((_,i)=>mask&(1<<i))]);
    const flags={__modules:Object.fromEntries(catalog.map(k=>[k,enabled.has(k)])),guest_requests:true};
    for(const role of roles){
      const views=getAllowedViews(role,flags);
      const expected=ALL_VIEWS.filter(v=>ROLE_VIEWS[role].includes(v)&&enabled.has(VIEW_MODULES[v]));
      check(views.length===expected.length&&expected.every(v=>views.includes(v)),`Unexpected views ${mask}/${role}`);checks++;
      check(ALL_VIEWS.every(v=>canOpenView(role,v,flags)===views.includes(v)),`Deep-link mismatch ${mask}/${role}`);checks++;
      check(filterNavForRole(ALL_VIEWS.map(id=>({id})),role,flags).map(x=>x.id).every(v=>views.includes(v)),`Menu mismatch ${mask}/${role}`);checks++;
      check(!canOpenView(role,"__unknown__",flags),"Unknown view");checks++;
      if(role==="owner"){check([...baseline].every(v=>views.includes(v)),"Core regressed when adding modules");checks++;}
      roleCases++;
    }
    combinations++;
  }
  check(!canOpenView("owner","channelmanager",{}),"Fail-closed addon on missing snapshot");
  check(canOpenView("owner","planning",{}),"Core navigation fallback");
  check(!canOpenView("reception","channelmanager",{__modules:{channel_manager:false}},{reception:["channelmanager"]}),"Custom role cannot bypass subscription");
  check(!canOpenView("owner","requests",{__modules:{core_pms:true},guest_requests:false}),"Feature flag bypass");
  return {combinations,roleCases,assertions:checks+4,unmappedAddons:extras.filter(m=>!Object.values(VIEW_MODULES).includes(m))};
}
async function testAuth(source){
  const cases=[
    ["missing token",{},401],
    ["invalid session",{token:true,invalidUser:true},401],
    ["unknown hotel",{token:true,missingHotel:true},404],
    ["other hotel",{token:true,memberRole:null,notOwner:true},403],
    ["reception",{token:true,notOwner:true,memberRole:"reception"},403],
    ["base only",{token:true,module:false},403],
    ["missing module key",{token:true,missingModule:true},403],
    ["snapshot error",{token:true,snapshotError:true},503],
    ["forbidden snapshot",{token:true,forbiddenSnapshot:true},503],
    ["missing publishable key",{token:true,noKey:true},503],
    ["owner enabled",{token:true,module:true},200],
    ["manager enabled",{token:true,module:true,notOwner:true,memberRole:"manager"},200]
  ];
  const code=source.replace(/^import[^\n]*\n/gm,"").replace(/\bexport\s+(?=(const|function|async\s+function)\b)/g,"");
  for(const [label,c,expected] of cases){
    let snapshotCalls=0;
    const env={NEXT_PUBLIC_SUPABASE_URL:"https://example.invalid",SUPABASE_SECRET_KEY:"test-secret",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:c.noKey?"":"test-public"};
    const createClient=(url,key,opts)=>{
      if(key==="test-public"){
        if(opts?.global?.headers?.Authorization!=="Bearer test-token")throw Error("Missing caller auth");
        return {rpc:async(name,args)=>{snapshotCalls++;if(name!=="hl_property_subscription_snapshot"||args.p_property_id!=="hotel")throw Error("Incorrect scope");return c.snapshotError?{data:null,error:{message:"test"}}:{data:c.forbiddenSnapshot?{error:"forbidden"}:{resolved_modules:c.missingModule?{}:{channel_manager:c.module===true}},error:null}}};
      }
      if(key!=="test-secret")throw Error("Unexpected key");
      return {auth:{getUser:async(token)=>({data:{user:c.invalidUser?null:{id:"user"}},error:c.invalidUser?{message:"test"}:null})},from:table=>{const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:table==="properties"?(c.missingHotel?null:{id:"hotel",owner_id:c.notOwner?"other":"user"}):(c.memberRole?{role:c.memberRole}:null),error:null})};return q;}};
    };
    const fn=new Function("createClient","process","fetch",code+"\nreturn requirePropertyRole;")(createClient,{env},()=>{throw Error("External request forbidden")});
    const request={headers:{get:()=>c.token?"Bearer test-token":""}};
    let actual=200;try{await fn(request,"hotel")}catch(e){actual=e.status||500;}
    if(actual!==expected)throw Error(`${label}: ${actual} != ${expected}`);
    if((expected===401||expected===404||label==="other hotel"||label==="reception")&&snapshotCalls!==0)throw Error("Unauthorized caller reached snapshot");
  }
  return {cases:cases.length,passed:cases.length};
}
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
console.log(JSON.stringify({navigation:testNavigation(read("app/pms-next/core/navigation.js")),auth:await testAuth(read("lib/channexServer.js"))},null,2));
