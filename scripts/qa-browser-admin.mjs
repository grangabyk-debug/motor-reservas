// Actual Chromium UI with synthetic sessions and REST responses. No emails, no hosted data.
import {chromium} from "playwright";
import assert from "node:assert/strict";
const base="http://127.0.0.1:3010";
const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
const now=Math.floor(Date.now()/1000),encode=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
const plans=[{plan_code:"base",label:"Habitación Llena",active:true}];
const modules=[{module_code:"core_pms",label:"PMS",base_required:true},{module_code:"finance",label:"Finanzas"},{module_code:"housekeeping",label:"Housekeeping"},{module_code:"ai",label:"IA"}];
const planModules=modules.slice(0,3).map(m=>({plan_code:"base",module_code:m.module_code,enabled:true}));
const payload={properties:[{id:"10000000-0000-4000-8000-000000000001",name:"Hotel QA Comercial",city:"Ciudad QA",account_enabled:true,maintenance_mode:false,rooms:8,members:2,reservations:15,subscription:{plan_code:"base",status:"active",price_amount:59900,price_currency:"ARS",billing_cycle:"monthly",room_limit:15},entitlements:[],pending_requests:[]},{id:"10000000-0000-4000-8000-000000000002",name:"Hostería QA Interna",account_enabled:true,maintenance_mode:false,rooms:4,members:1,reservations:9,subscription:null,entitlements:[],pending_requests:[]}],plans,modules,plan_modules:planModules,recent_activity:[]};
async function scenario(admin){
 const context=await browser.newContext({viewport:{width:1366,height:768}});
 const user={id:admin?"00000000-0000-4000-8000-000000000003":"00000000-0000-4000-8000-000000000001",aud:"authenticated",role:"authenticated",email:"qa@example.invalid",email_confirmed_at:"2026-01-01T00:00:00Z",created_at:"2026-01-01T00:00:00Z",updated_at:"2026-01-01T00:00:00Z",app_metadata:{provider:"email",providers:["email"]},user_metadata:{},identities:[]};
 const token=encode({alg:"HS256",typ:"JWT"})+"."+encode({sub:user.id,aud:"authenticated",role:"authenticated",iat:now,exp:now+3600,iss:"https://qa-build.invalid/auth/v1"})+"."+Buffer.alloc(32).toString("base64url");
 const session={access_token:token,token_type:"bearer",expires_in:3600,expires_at:now+3600,refresh_token:"qa-synthetic-refresh-token",user};
 const calls=[],unexpectedWrites=[],external=[],errors=[];
 await context.route("**/*",async route=>{
  const req=route.request(),u=new URL(req.url()),method=req.method();
  if(u.hostname==="127.0.0.1"){
   if(u.pathname.startsWith("/api/")){unexpectedWrites.push(u.pathname);return route.abort();}
   return route.continue();
  }
  if(u.hostname!=="qa-build.invalid"){external.push(u.hostname);return route.abort();}
  const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET,POST,OPTIONS","content-type":"application/json"};
  const respond=(body,status=200)=>route.fulfill({status,headers,body:JSON.stringify(body)});
  if(method==="OPTIONS")return route.fulfill({status:204,headers});
  calls.push(u.pathname);
  if(u.pathname==="/auth/v1/token"&&method==="POST")return respond(session);
  if(u.pathname==="/auth/v1/user"&&method==="GET")return respond(user);
  if(u.pathname==="/rest/v1/rpc/hl_is_platform_admin")return respond(admin);
  if(u.pathname==="/rest/v1/rpc/hl_platform_admin_properties")return respond(admin?payload:{error:"forbidden"});
  if(method==="GET"&&["/rest/v1/hotel_support_threads","/rest/v1/hotel_product_feedback"].includes(u.pathname))return respond([]);
  unexpectedWrites.push(method+" "+u.pathname);return respond({message:"Unexpected synthetic request"},403);
 });
 const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));
 try{
  await page.goto(base+"/login?next=%2Fpms-admin%2Fnuevo");
  await page.locator('input[type=email]').fill(user.email);
  await page.locator('input[type=password]').fill("Synthetic-QA-Password");
  await page.getByRole("button",{name:"Ingresar al PMS"}).click();
  await page.waitForURL(u=>u.pathname==="/pms-admin/nuevo");
  assert.equal(calls.filter(p=>p==="/auth/v1/token").length,1);
  if(!admin){
   await page.getByRole("heading",{name:"Acceso restringido"}).waitFor();
   assert.equal(await page.getByRole("button",{name:"Crear cliente"}).count(),0);
   await page.goto(base+"/pms-admin");
   await page.getByRole("heading",{name:"Acceso restringido"}).waitFor();
   assert.equal(calls.filter(p=>p==="/rest/v1/rpc/hl_platform_admin_properties").length,0,"Non-admin must not load customer data");
  }else{
   await page.getByRole("heading",{name:"Nuevo cliente",exact:true}).waitFor();
   const rooms=page.getByLabel("Habitaciones contratadas"),price=page.getByLabel("Precio acordado"),days=page.getByLabel("Días de prueba");
   assert.equal(await rooms.inputValue(),"15");assert.equal(await rooms.isDisabled(),true);
   assert.equal(await price.inputValue(),"59900");assert.equal(await days.inputValue(),"14");assert.equal(await days.isDisabled(),true);
   await page.getByLabel("Nombre del hotel").fill("Hotel QA");
   await page.getByLabel("Email",{exact:true}).fill("qa-owner@example.invalid");
   assert.equal(await page.getByLabel("Nombre del hotel").inputValue(),"Hotel QA");
   // Deliberately do not submit the onboarding form.
   const back=page.locator('a.hl-admin-brand[href="/pms-admin"]');
   await back.waitFor({state:"visible"});
   assert.equal(await back.getAttribute("href"),"/pms-admin");
   await back.click();
   await page.waitForURL(u=>u.pathname==="/pms-admin");
   await page.getByRole("heading",{name:"Administración central"}).waitFor();
   await page.getByRole("link",{name:"Soporte y consultas",exact:true}).click();await page.getByRole("heading",{name:"Soporte e ideas"}).waitFor();
   await page.goto(base+"/login");await page.waitForURL(u=>u.pathname==="/pms-admin");
   await page.getByRole("heading",{name:"Administración central"}).waitFor();
   assert.equal(await page.getByRole("navigation").getByRole("link",{name:"Entornos internos"}).count(),1);
   await page.getByRole("link",{name:"Clientes y suscripciones",exact:true}).click();
   await page.getByPlaceholder("Buscar hotel, ciudad, plan o nota…").fill("QA");
   await page.getByRole("heading",{name:"Hotel QA Comercial",exact:true}).waitFor();
   assert.equal(await page.getByRole("heading",{name:"Hostería QA Interna",exact:true}).count(),0);
   await page.locator("details summary").click();await page.getByRole("button",{name:"Guardar plan y módulos",exact:true}).waitFor();
   await page.getByLabel("Filtrar por estado").selectOption("past_due");assert.equal(await page.getByRole("heading",{name:"Hotel QA Comercial",exact:true}).count(),0);
   await page.getByRole("link",{name:"Entornos internos",exact:true}).click();await page.getByRole("heading",{name:"Hostería QA Interna",exact:true}).waitFor();
   await page.getByRole("link",{name:"Catálogo de módulos",exact:true}).click();await page.getByText("Fuera del plan Base",{exact:true}).waitFor();
   await page.getByRole("link",{name:"Auditoría interna",exact:true}).click();await page.getByRole("heading",{name:"Últimos cambios desde el panel",exact:true}).waitFor();
   await page.getByRole("link",{name:"Resumen general",exact:true}).click();await page.getByRole("heading",{name:"Administración central",exact:true}).waitFor();
   for(const [label,value] of [["Hoteles registrados","2"],["Hoteles operativos","2"],["Habitaciones activas","12"],["Reservas registradas","24"],["Accesos de usuarios","3"],["Clientes comerciales","1"],["Suscripciones activas","1"],["Pruebas vigentes","0"],["Solicitudes pendientes","0"],["Ingreso mensual contratado","ARS 59.900"]])assert.equal(await page.locator(`[data-metric="${label}"] strong`).innerText(),value);
   await page.screenshot({path:"/tmp/hl-landing/admin-desktop.png",fullPage:true});
   await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await page.screenshot({path:"/tmp/hl-landing/admin-summary-mobile.png",fullPage:true});await page.getByRole("button",{name:"Menú de administración"}).click();await page.getByRole("link",{name:"Clientes y suscripciones",exact:true}).click();await page.getByRole("heading",{name:"Hotel QA Comercial",exact:true}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await page.screenshot({path:"/tmp/hl-landing/admin-mobile.png",fullPage:true});
   assert.ok(calls.includes("/rest/v1/rpc/hl_platform_admin_properties"));
  }
  assert.deepEqual(unexpectedWrites,[]);assert.deepEqual(errors,[]);
  assert.equal(external.filter(h=>h.endsWith(".supabase.co")).length,0);
  console.log("PASS: "+(admin?"administrator form, plan defaults, customer list and support":"non-admin denied private routes without customer data requests"));
 }finally{await context.close()}
}
try{await scenario(false);await scenario(true)}finally{await browser.close()}
