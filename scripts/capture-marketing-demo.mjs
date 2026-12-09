// Isolated synthetic session; no production credentials, no hosted requests, no writes.
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
await mkdir("public/marketing",{recursive:true});
import {PUBLIC_LAUNCH_GROUPS} from "../app/pms-next/core/publicLaunchMenu.mjs";
const base="http://127.0.0.1:3010",uid="00000000-0000-4000-8000-000000000001",pid="10000000-0000-4000-8000-000000000001";
const user={id:uid,aud:"authenticated",role:"authenticated",email:"demo@example.invalid",app_metadata:{},user_metadata:{},created_at:"2025-01-01T00:00:00Z"};
const now=Math.floor(Date.now()/1000),enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url"),token=enc({alg:"HS256",typ:"JWT"})+"."+enc({sub:uid,exp:now+3600,iat:now,aud:"authenticated",role:"authenticated"})+".c3ludGhldGlj";
const modules=Object.fromEntries(["core_pms","finance","housekeeping","ai","guest_crm","revenue","channel_manager","website_booking","upselling","purchasing","automations","keys_access","maintenance","intelligence","groups"].map(x=>[x,true]));
const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
try{
 for(const [label,width,height,admin=false] of [["desktop",1440,900]]){
  const ctx=await browser.newContext({viewport:{width,height},reducedMotion:"reduce",recordVideo:{dir:"/tmp/hl-demo-recording",size:{width:1440,height:900}}});
  await ctx.addInitScript(({token,user,now})=>{localStorage.setItem("sb-qa-build-auth-token",JSON.stringify({access_token:token,refresh_token:"synthetic-refresh",token_type:"bearer",expires_at:now+3600,expires_in:3600,user}));}, {token,user,now});
  const errors=[],writes=[],supportOps=[],checkins=[];let thread=null,feedback=null,messages=[],roomState="sucia";const day=offset=>{const d=new Date();d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10)};let reservation={id:9001,property_id:pid,numero_reserva:"QA-9001",nombre_huesped:"QA limpieza",habitacion_id:101,habitaciones_ids:[101],habitaciones_detalle:[{habitacion_id:101,fecha_entrada:day(0),fecha_salida:day(2),huespedes:1,tarifa_noche:0}],fecha_entrada:day(0),fecha_salida:day(2),estado:"confirmada",cantidad_huespedes:1,precio_total:0,moneda:"ARS",no_show:false,created_at:new Date().toISOString(),room_checkout_dates:{}};
  await ctx.route("**/*",async route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.hostname==="127.0.0.1"&&u.pathname==="/api/hotel/support-notify"){supportOps.push("notify");return route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({ok:true,emailConfigured:false})})}if(u.hostname==="127.0.0.1"||u.hostname==="images.pexels.com")return route.continue();
   if(u.hostname!=="qa-build.invalid")return route.abort();
   const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET,HEAD,POST,OPTIONS","content-type":"application/json","content-range":"0-0/0"};
   if(request.method()==="OPTIONS")return route.fulfill({status:204,headers});
   const single=(request.headers().accept||"").includes("vnd.pgrst.object");
   const path=u.pathname;let data=single?null:[];
   if(path==="/auth/v1/user")data=user;
   else if(path==="/rest/v1/properties")data=[{id:pid,name:"Hotel del Lago · Demo",city:"Córdoba",owner_id:uid,created_at:"2025-01-01T00:00:00Z"}];
   else if(path==="/rest/v1/property_members")data=single?{role:"owner",user_id:uid,created_at:"2025-01-01T00:00:00Z"}:[{property_id:pid,user_id:uid,role:"owner",created_at:"2025-01-01T00:00:00Z"}];
   else if(path==="/rest/v1/property_settings")data=single?{settings:{preferences:{currency:"ARS",timezone:"America/Argentina/Buenos_Aires"}}}:[{settings:{}}];
   else if(path.endsWith("/rpc/hl_property_subscription_snapshot"))data={resolved_modules:modules,subscription:null,plans:[],modules:[],entitlements:[],requests:[]};
   else if(path.endsWith("/rpc/hl_my_property_controls"))data=[{property_id:pid,account_enabled:true,maintenance_mode:false}];
   else if(path.endsWith("/rpc/hl_is_platform_admin"))data=admin;
   else if(path.endsWith("/rpc/hl_platform_admin_properties"))data=admin?{properties:[],plans:[],modules:[],plan_modules:[],recent_activity:[]}:{error:"forbidden"};
   else if(path.endsWith("/rpc/hl_can_property_action"))data=false;
   else if(path==="/rest/v1/habitaciones"){const rooms=Array.from({length:12},(_,i)=>({id:101+i,property_id:pid,nombre:String(101+i),tipo:i%3===0?"Triple":"Doble",estado:["limpia","sucia","inspeccionada","limpieza"][i%4],activa:true,capacidad:i%3===0?3:2,precio:i%3===0?95000:70000,sort_order:i+1}));data=single?rooms[0]:rooms}
   else if(path==="/rest/v1/reservas"){const names=["Sofía Martín","Julián Castro","Camila Ríos","Mateo Pérez","Valentina Díaz","Bruno Gómez","Lucía Silva","Nicolás Ruiz","Emma Torres"];const rs=names.map((n,i)=>{const from=day((i%5)-2),to=day((i%5)+2),room=101+i;return {...reservation,id:9001+i,numero_reserva:"HL-"+(1001+i),nombre_huesped:n,habitacion_id:room,habitaciones_ids:[room],habitaciones_detalle:[{habitacion_id:room,fecha_entrada:from,fecha_salida:to,huespedes:2,tarifa_noche:70000}],fecha_entrada:from,fecha_salida:to,estado:i%5===4?"confirmada":i%5===3?"confirmada":"alojado",cantidad_huespedes:2,precio_total:280000,moneda:"ARS"};});data=single?rs[0]:rs;}
   else if(label==="desktop"&&path.endsWith("/rpc/hl_checkin_reservation_confirmed")){const b=request.postDataJSON();assert.equal(b.p_reserva_id,9001);assert.equal(b.p_confirm_dirty,true);checkins.push(b);reservation={...reservation,estado:"alojado",habitaciones_detalle:reservation.habitaciones_detalle.map(d=>({...d,checked_in_at:new Date().toISOString()}))};data=reservation}
   else if(label==="desktop"&&path.endsWith("/rpc/hl_create_support_thread")){const b=request.postDataJSON();assert.equal(b.p_property_id,pid);thread={id:"qa-thread",subject:b.p_subject,status:"waiting_support",priority:b.p_priority,created_by:uid,last_message_at:new Date().toISOString(),created_at:new Date().toISOString()};messages=[{id:"qa-msg",sender_kind:"hotel",body:b.p_body,created_at:thread.created_at}];supportOps.push("thread");data={thread_id:thread.id,message_id:"qa-msg"}}
   else if(label==="desktop"&&path==="/rest/v1/hotel_support_threads")data=single?thread:thread?[thread]:[];
   else if(label==="desktop"&&path==="/rest/v1/hotel_support_messages"){if(request.method()==="POST"){const b=request.postDataJSON();assert.equal(b.property_id,pid);assert.equal(b.sender_kind,"hotel");const m={id:"qa-follow",sender_kind:"hotel",body:b.body,created_at:new Date().toISOString()};messages.push(m);supportOps.push("followup");data=m}else data=messages}
   else if(label==="desktop"&&path==="/rest/v1/hotel_product_feedback"){if(request.method()==="POST"){const b=request.postDataJSON();assert.equal(b.property_id,pid);feedback={id:"qa-idea",...b,created_at:new Date().toISOString(),updated_at:new Date().toISOString()};supportOps.push("idea");data=null}else data=feedback?[feedback]:[]}
   else if(request.method()!=="GET"&&request.method()!=="HEAD"&&!path.includes("/rpc/")){writes.push(path);return route.fulfill({status:403,headers,body:JSON.stringify({message:"Synthetic writes forbidden"})})}
   if(request.method()==="HEAD")return route.fulfill({status:200,headers});
   return route.fulfill({status:200,headers,body:JSON.stringify(data)});
  });
  const page=await ctx.newPage();page.on("pageerror",e=>{errors.push(e.message);console.error("BROWSER ERROR",e.message)});
  await page.goto(base+"/pms-next?view=dashboard",{waitUntil:"domcontentloaded"});
  await page.locator('[data-workspace="dashboard"]:visible').waitFor({timeout:30000});
  for(const [file,view] of [["dashboard","dashboard"],["planning","planning"],["reservations","reservations"],["reception","receptionreports"],["finance","dailycash"],["housekeeping","housekeeping"],["rates","rates"],["reports","reports"]]){
   await page.goto(base+"/pms-next?view="+view,{waitUntil:"domcontentloaded"});
   await page.locator('[data-workspace="'+view+'"]:visible').waitFor({timeout:30000});
   await page.waitForTimeout(850);await page.mouse.move(1400,880);
   await page.screenshot({path:"public/marketing/"+file+".png",type:"png",animations:"disabled"});
   console.log("CAPTURE "+file);await page.waitForTimeout(1500);
  }
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);await ctx.close();
 }
}finally{await browser.close()}
