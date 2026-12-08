// Isolated synthetic session; no production credentials, no hosted requests, no writes.
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {PUBLIC_LAUNCH_GROUPS} from "../app/pms-next/core/publicLaunchMenu.mjs";
const base="http://127.0.0.1:3010",uid="00000000-0000-4000-8000-000000000001",pid="10000000-0000-4000-8000-000000000001";
const user={id:uid,aud:"authenticated",role:"authenticated",email:"qa@example.invalid",app_metadata:{},user_metadata:{},created_at:"2025-01-01T00:00:00Z"};
const now=Math.floor(Date.now()/1000),enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url"),token=enc({alg:"HS256",typ:"JWT"})+"."+enc({sub:uid,exp:now+3600,iat:now,aud:"authenticated",role:"authenticated"})+".c3ludGhldGlj";
const modules=Object.fromEntries(["core_pms","finance","housekeeping","ai","guest_crm","revenue","channel_manager","website_booking","upselling","purchasing","automations","keys_access","maintenance","intelligence","groups"].map(x=>[x,true]));
const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
try{
 for(const [label,width,height,admin=false] of [["desktop",1440,900],["mobile",390,844],["admin-desktop",1024,768,true],["admin-mobile",390,844,true]]){
  const ctx=await browser.newContext({viewport:{width,height},reducedMotion:"reduce"});
  await ctx.addInitScript(({token,user,now})=>{localStorage.setItem("sb-qa-build-auth-token",JSON.stringify({access_token:token,refresh_token:"synthetic-refresh",token_type:"bearer",expires_at:now+3600,expires_in:3600,user}));}, {token,user,now});
  const errors=[],writes=[];
  await ctx.route("**/*",async route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.hostname==="127.0.0.1"||u.hostname==="images.pexels.com")return route.continue();
   if(u.hostname!=="qa-build.invalid")return route.abort();
   const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET,HEAD,POST,OPTIONS","content-type":"application/json","content-range":"0-0/0"};
   if(request.method()==="OPTIONS")return route.fulfill({status:204,headers});
   const single=(request.headers().accept||"").includes("vnd.pgrst.object");
   const path=u.pathname;let data=single?null:[];
   if(path==="/auth/v1/user")data=user;
   else if(path==="/rest/v1/properties")data=[{id:pid,name:"Hotel QA",city:"Ciudad QA",owner_id:uid,created_at:"2025-01-01T00:00:00Z"}];
   else if(path==="/rest/v1/property_members")data=single?{role:"owner",user_id:uid,created_at:"2025-01-01T00:00:00Z"}:[{property_id:pid,user_id:uid,role:"owner",created_at:"2025-01-01T00:00:00Z"}];
   else if(path==="/rest/v1/property_settings")data=single?{settings:{preferences:{currency:"ARS",timezone:"America/Argentina/Buenos_Aires"}}}:[{settings:{}}];
   else if(path.endsWith("/rpc/hl_property_subscription_snapshot"))data={resolved_modules:modules,subscription:null,plans:[],modules:[],entitlements:[],requests:[]};
   else if(path.endsWith("/rpc/hl_my_property_controls"))data=[{property_id:pid,account_enabled:true,maintenance_mode:false}];
   else if(path.endsWith("/rpc/hl_is_platform_admin"))data=admin;
   else if(path.endsWith("/rpc/hl_platform_admin_properties"))data=admin?{properties:[],plans:[],modules:[],plan_modules:[],recent_activity:[]}:{error:"forbidden"};
   else if(path.endsWith("/rpc/hl_can_property_action"))data=false;
   else if(request.method()!=="GET"&&request.method()!=="HEAD"&&!path.includes("/rpc/")){writes.push(path);return route.fulfill({status:403,headers,body:JSON.stringify({message:"Synthetic writes forbidden"})})}
   if(request.method()==="HEAD")return route.fulfill({status:200,headers});
   return route.fulfill({status:200,headers,body:JSON.stringify(data)});
  });
  const page=await ctx.newPage();page.on("pageerror",e=>{errors.push(e.message);console.error("BROWSER ERROR",e.message)});
  await page.goto(base+"/pms-next?view=dashboard",{waitUntil:"domcontentloaded"});
  await page.locator('[data-workspace="dashboard"]:visible').waitFor({timeout:30000});
  if(admin){
   const link=()=>page.getByRole("link",{name:"Volver a administración central",exact:true});
   if(label==="admin-mobile")await page.getByRole("navigation",{name:"Navegación principal móvil"}).getByRole("button",{name:"Más",exact:true}).click();
   await link().waitFor({state:"visible"});assert.equal(await link().getAttribute("href"),"/pms-admin");await link().click();await page.waitForURL(u=>u.pathname==="/pms-admin");await page.getByRole("heading",{name:"Administración central",exact:true}).waitFor();
   await page.getByRole("link",{name:"Abrir PMS",exact:true}).click();await page.waitForURL(u=>u.pathname==="/pms-next");await page.locator('[data-workspace="dashboard"]:visible').waitFor();
   if(label==="admin-mobile")await page.getByRole("navigation",{name:"Navegación principal móvil"}).getByRole("button",{name:"Más",exact:true}).click();
   await link().waitFor({state:"visible"});assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);console.log("PASS "+label+" authorized round trip between PMS and central admin");await ctx.close();continue;
  }
  assert.equal(await page.getByRole("link",{name:"Volver a administración central",exact:true}).count(),0);
  if(label==="desktop"){
   const menu=page.locator("aside nav").first();
   const buttons=menu.locator("button");assert.equal(await buttons.count(),12);
   for(const item of PUBLIC_LAUNCH_GROUPS.flatMap(g=>g.items)){
    await menu.getByRole("button",{name:item.label,exact:true}).click();
    await page.locator('[data-workspace="'+item.id+'"]:visible').waitFor();console.log('PASS opened '+item.id);
   }
   await menu.getByRole("button",{name:"Caja y finanzas",exact:true}).click();
   await page.getByRole("button",{name:"Resumen, cobros y gastos",exact:true}).click();
   await page.locator('[data-workspace="finance"]:visible').waitFor();
   for(const name of ["Resumen","Pagos","Gastos"])await page.locator('[data-workspace="finance"]:visible').getByRole("button",{name,exact:true}).waitFor();
   for(const name of ["Automatización","Cobros online","Facturas y documentos","Fiscal Argentina / LATAM"])assert.equal(await page.locator('[data-workspace="finance"]:visible').getByRole("button",{name,exact:true}).count(),0);
   await menu.getByRole("button",{name:"Informes",exact:true}).click();
   await page.getByRole("button",{name:"Recepción",exact:true}).click();
   await page.locator('[data-workspace="receptionreports"]:visible').waitFor();
   await page.getByRole("button",{name:"Actividad",exact:true}).click();
   await page.locator('[data-workspace="audit"]:visible').waitFor();
   await menu.getByRole("button",{name:"Configuración",exact:true}).click();
   assert.equal(await page.getByRole("button",{name:"Portal del huésped",exact:true}).count(),0);
   await page.locator('[data-workspace="settings"]:visible').getByRole("button",{name:"Habitaciones",exact:true}).click();
   assert.equal(await page.getByText("Venta online",{exact:true}).count(),0);
   await page.goto(base+"/pms-next?view=channelmanager");
   await page.locator('[data-workspace="dashboard"]:visible').waitFor();
   assert.equal(new URL(page.url()).searchParams.get("view"),"dashboard");
   assert.equal(await page.locator('[data-workspace="channelmanager"]').count(),0);
  }else{
   const dock=page.getByRole("navigation",{name:"Navegación principal móvil"});
   await dock.getByRole("button",{name:"Más",exact:true}).click();
   const more=page.locator('section[aria-label="Más secciones"]');
   for(const item of PUBLIC_LAUNCH_GROUPS.slice(1).flatMap(g=>g.items))await more.getByRole("button",{name:item.label,exact:true}).waitFor();
   assert.equal(await more.getByRole("button",{name:"Channel Manager",exact:true}).count(),0);
   assert.equal(await more.getByRole("link",{name:"Volver a administración central",exact:true}).count(),0);
   await more.getByRole("button",{name:"Caja y finanzas",exact:true}).click();
   await page.locator('[data-workspace="dailycash"]:visible').waitFor();
  }
  await page.screenshot({path:"/tmp/hl-landing/menu-"+label+".png",fullPage:false,animations:"disabled"});
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
  await ctx.close();console.log("PASS "+label+" synthetic launch navigation, real workspace mounts, hidden views and no writes");
 }
}finally{await browser.close()}
