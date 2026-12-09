// Real browser, synthetic persistent backend. Never contacts a production hotel.
import {chromium} from "playwright";
import assert from "node:assert/strict";
const base="http://127.0.0.1:3010",uid="00000000-0000-4000-8000-000000000042",pid="10000000-0000-4000-8000-000000000042";
const user={id:uid,aud:"authenticated",role:"authenticated",email:"qa@example.invalid",app_metadata:{},user_metadata:{},created_at:"2025-01-01T00:00:00Z"};
const now=Math.floor(Date.now()/1000),enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url"),token=enc({alg:"HS256",typ:"JWT"})+"."+enc({sub:uid,exp:now+3600,iat:now,aud:"authenticated",role:"authenticated"})+".c3ludGhldGlj";
const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
try{
 const ctx=await browser.newContext({viewport:{width:1366,height:900},reducedMotion:"reduce"});
 await ctx.addInitScript(({token,user,now})=>localStorage.setItem("sb-qa-build-auth-token",JSON.stringify({access_token:token,refresh_token:"synthetic-refresh",token_type:"bearer",expires_at:now+3600,expires_in:3600,user})),{token,user,now});
 let hotel={id:pid,name:"Hotel QA",city:"",description:"",owner_id:uid,created_at:"2025-01-01T00:00:00Z"},settings={branding:{hotel_photo_url:null},other_feature:{keep:true}},room={id:101,property_id:pid,nombre:"101",tipo:"Doble",capacidad:2,precio:50000,activa:true,estado:"libre"},failWrite=true;
 const writes=[],errors=[];
 await ctx.route("**/*",async route=>{
  const req=route.request(),u=new URL(req.url()),method=req.method(),path=u.pathname;
  if(u.hostname==="127.0.0.1")return route.continue();
  if(u.hostname!=="qa-build.invalid")return route.abort();
  const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET,HEAD,POST,PATCH,OPTIONS","content-type":"application/json","content-range":"0-0/0"};
  const reply=(data,status=200)=>route.fulfill({status,headers,body:JSON.stringify(data)});
  if(method==="OPTIONS"||method==="HEAD")return route.fulfill({status:200,headers});
  const single=(req.headers().accept||"").includes("vnd.pgrst.object");let data=single?null:[];
  if(path==="/auth/v1/user")data=user;
  else if(path==="/rest/v1/properties"){
   if(method==="PATCH"){writes.push("property");assert.equal(u.searchParams.get("id"),"eq."+pid);const patch=req.postDataJSON();assert.ok(patch.city.trim());if(failWrite){failWrite=false;return reply({message:"Error de guardado QA"},400)}hotel={...hotel,...patch};return reply(hotel)}
   data=single?hotel:[hotel];
  }else if(path==="/rest/v1/property_settings"){
   if(method==="POST"){writes.push("settings");const body=req.postDataJSON();assert.equal(body.property_id,pid);assert.deepEqual(body.settings.other_feature,{keep:true});settings=body.settings;return reply({settings})}
   data=single?{settings}:[{settings}];
  }else if(path==="/rest/v1/property_members")data=single?{role:"owner",user_id:uid}:[{property_id:pid,user_id:uid,role:"owner"}];
  else if(path==="/rest/v1/habitaciones")data=single?room:[room];
  else if(path.endsWith("/rpc/hl_property_subscription_snapshot"))data={resolved_modules:{core_pms:true,finance:true,housekeeping:true},subscription:{plan_code:"base",status:"active"},plans:[],modules:[],entitlements:[],requests:[]};
  else if(path.endsWith("/rpc/hl_update_property_pricing_tax_contract")){writes.push("tax-contract");const b=req.postDataJSON();assert.equal(b.p_property_id,pid);assert.equal(b.p_enabled,false);assert.equal(b.p_vat_rate,0);assert.equal(b.p_price_tax_mode,"tax_included");settings={...settings,taxes:{...(settings.taxes||{}),enabled:false,vat_rate:0,price_tax_mode:"tax_included",show_breakdown:false},pricing:{rate_currency:"ARS"}};data={settings,rate_currency:"ARS",taxes_enabled:false,vat_rate:0,price_tax_mode:"tax_included"}}
  else if(path.endsWith("/rpc/hl_my_property_controls"))data=[{property_id:pid,account_enabled:true,maintenance_mode:false}];
  else if(path.endsWith("/rpc/hl_is_platform_admin")||path.endsWith("/rpc/hl_can_property_action"))data=false;
  else if(method!=="GET"&&!path.includes("/rpc/"))return reply({message:"Unexpected synthetic write"},403);
  return reply(data)
 });
 const page=await ctx.newPage();page.on("pageerror",e=>errors.push(e.message));
 const onboarding=()=>page.locator('[data-workspace="onboarding"]:visible'), config=()=>page.locator('[data-workspace="settings"]:visible');
 const finish=()=>onboarding().getByRole("button",{name:"Finalizar puesta en marcha",exact:true});
 await page.goto(base+"/pms-next?view=onboarding");
 await finish().waitFor();assert.equal(await finish().isDisabled(),true);assert.equal(await onboarding().getByRole("link",{name:"Configurar habitaciones",exact:true}).count(),0);
 await onboarding().getByRole("link",{name:"Configurar datos",exact:true}).click();
 const city=config().getByLabel(/^Ciudad/ ),save=()=>config().getByRole("button",{name:"Guardar y continuar",exact:true});
 await city.waitFor();await save().waitFor();assert.equal(await city.getAttribute("required"),"");assert.equal(await save().isDisabled(),true);await city.fill("   ");assert.equal(await save().isDisabled(),true);assert.deepEqual(writes,[]);
 await city.fill("Villa General Belgrano");await config().getByLabel("Descripción (opcional)").fill("Descripción persistente QA");await save().click();await config().getByText("Error de guardado QA",{exact:true}).waitFor();assert.equal(await city.inputValue(),"Villa General Belgrano");assert.equal(new URL(page.url()).searchParams.get("view"),"settings");await save().click();await finish().waitFor();assert.equal(hotel.city,"Villa General Belgrano");assert.equal(hotel.description,"Descripción persistente QA");assert.equal(await onboarding().getByRole("link",{name:"Configurar datos",exact:true}).count(),0);assert.equal(await finish().isDisabled(),true);
 await onboarding().getByRole("link",{name:"Configurar preferencias",exact:true}).click();const zone=config().getByLabel(/^Zona horaria/ );await zone.waitFor();await zone.fill("Inválida/QA");assert.equal(await save().isDisabled(),true);await zone.fill("America/Argentina/Buenos_Aires");await config().getByLabel(/^Check-in/ ).fill("14:00");await save().click();await finish().waitFor();assert.equal(settings.preferences.checkin_time,"14:00");assert.equal(await onboarding().getByRole("link",{name:"Configurar preferencias",exact:true}).count(),0);assert.equal(await finish().isDisabled(),true);
 await onboarding().getByRole("link",{name:"Revisar impuestos",exact:true}).click();await config().getByLabel("Activar impuestos en la propiedad").uncheck();await save().click();await finish().waitFor();assert.equal(settings.taxes.enabled,false);assert.equal(await finish().isDisabled(),false);assert.equal(await onboarding().getByText("Configuración guardada",{exact:true}).count(),6);
 await page.reload();await finish().waitFor();assert.equal(await finish().isDisabled(),false);assert.equal(await onboarding().getByText("Configuración guardada",{exact:true}).count(),6);assert.equal(await onboarding().getByRole("link").count(),0);
 await finish().click();await page.locator('[data-workspace="dashboard"]:visible').waitFor();
 await page.goto(base+"/pms-next?view=settings&settings_tab=property");await config().getByLabel(/^Ciudad/ ).waitFor();assert.equal(await config().getByLabel(/^Ciudad/ ).inputValue(),"Villa General Belgrano");assert.equal(await config().getByLabel("Descripción (opcional)").inputValue(),"Descripción persistente QA");
 assert.deepEqual(writes,["property","property","settings","tax-contract","settings"]);assert.deepEqual(errors,[]);await ctx.close();console.log("PASS required setup: blank values blocked, failed save retains inputs, persistent success, saved defaults confirmed, six steps completed after reload");
}finally{await browser.close()}
