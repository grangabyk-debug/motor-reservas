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
   else if(path==="/rest/v1/properties")data=[{id:pid,name:"Hotel QA",city:"Ciudad QA",owner_id:uid,created_at:"2025-01-01T00:00:00Z"}];
   else if(path==="/rest/v1/property_members")data=single?{role:"owner",user_id:uid,created_at:"2025-01-01T00:00:00Z"}:[{property_id:pid,user_id:uid,role:"owner",created_at:"2025-01-01T00:00:00Z"}];
   else if(path==="/rest/v1/property_settings")data=single?{settings:{preferences:{currency:"ARS",timezone:"America/Argentina/Buenos_Aires"}}}:[{settings:{}}];
   else if(path.endsWith("/rpc/hl_property_subscription_snapshot"))data={resolved_modules:modules,subscription:null,plans:[],modules:[],entitlements:[],requests:[]};
   else if(path.endsWith("/rpc/hl_my_property_controls"))data=[{property_id:pid,account_enabled:true,maintenance_mode:false}];
   else if(path.endsWith("/rpc/hl_is_platform_admin"))data=admin;
   else if(path.endsWith("/rpc/hl_platform_admin_properties"))data=admin?{properties:[],plans:[],modules:[],plan_modules:[],recent_activity:[]}:{error:"forbidden"};
   else if(path.endsWith("/rpc/hl_can_property_action"))data=false;
   else if(label==="desktop"&&path==="/rest/v1/habitaciones"){const room={id:101,property_id:pid,nombre:"QA 101",tipo:"Doble",estado:roomState,activa:true,capacidad:2,precio:0,sort_order:1};data=single?room:[room]}
   else if(label==="desktop"&&path==="/rest/v1/reservas")data=single?reservation:[reservation];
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
   const dashboard=page.locator('[data-workspace="dashboard"]:visible');const desk=dashboard.getByRole("region",{name:"Recepción diaria"});await desk.getByText("QA limpieza",{exact:true}).waitFor();assert.equal(await desk.locator("[data-desk-column]").count(),3);assert.equal(await desk.locator('[data-desk-column="inhouse"]').getByText("QA limpieza",{exact:true}).count(),0);await desk.getByRole("textbox",{name:"Buscar en recepción"}).fill("No existe QA");await desk.getByText("Sin coincidencias",{exact:true}).first().waitFor();assert.equal(await desk.getByText("QA limpieza",{exact:true}).count(),0);await desk.getByRole("button",{name:"Limpiar búsqueda"}).click();await desk.getByText("QA limpieza",{exact:true}).waitFor();await desk.getByRole("button",{name:"Mañana",exact:true}).click();await desk.getByRole("button",{name:"Hoy",exact:true}).click();await desk.locator('[data-desk-column="arrivals"]').getByRole("button",{name:/QA limpieza/}).click();await page.locator('[data-workspace="reservations"]:visible').waitFor();await page.goto(base+"/pms-next?view=dashboard");await dashboard.waitFor();console.log("PASS reception queues, search, dates and reservation navigation");
   const menu=page.locator("aside nav").first();
   const cta=page.getByRole("button",{name:/Nueva reserva/}).first();await cta.waitFor();await page.waitForFunction(()=>document.querySelector("[data-sidebar]"));
   assert.equal(await cta.evaluate(el=>getComputedStyle(el).backgroundColor),"rgb(255, 207, 113)");
   const active=menu.getByRole("button",{name:"Dashboard",exact:true});assert.equal(await active.evaluate(el=>getComputedStyle(el).backgroundColor),"rgb(255, 207, 113)");
   assert.equal(await page.locator("[data-sidebar]").getAttribute("data-sidebar"),"collapsed");await menu.getByRole("button",{name:"Huéspedes",exact:true}).hover();const tip=page.getByRole("tooltip").filter({hasText:"Huéspedes"});await tip.waitFor();assert.equal(await tip.evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)!==null}),true);await page.getByRole("button",{name:"Expandir menú lateral"}).click();assert.equal(await page.locator("[data-sidebar]").getAttribute("data-sidebar"),"expanded");await page.getByRole("button",{name:"Compactar menú lateral"}).click();assert.equal(await page.locator("[data-sidebar]").getAttribute("data-sidebar"),"collapsed");console.log("PASS compact default, visible tooltip and manual expansion");
   const buttons=menu.locator("button");assert.equal(await buttons.count(),PUBLIC_LAUNCH_GROUPS.flatMap(g=>g.items).length);
   for(const item of PUBLIC_LAUNCH_GROUPS.flatMap(g=>g.items)){
    await menu.getByRole("button",{name:item.label,exact:true}).click();
    await page.locator('[data-workspace="'+item.id+'"]:visible').waitFor();console.log('PASS opened '+item.id);
   }
   await page.goto(base+"/pms-next?view=onboarding");const onboarding=page.locator('[data-workspace="onboarding"]:visible');await onboarding.getByText("Habitaciones cargadas",{exact:true}).waitFor();assert.equal(await onboarding.getByText("Motor de reservas",{exact:true}).count(),0);assert.equal(await onboarding.getByRole("link",{name:"Configurar habitaciones",exact:true}).count(),0);await onboarding.getByRole("link",{name:"Configurar preferencias",exact:true}).click();await page.locator('[data-workspace="settings"]:visible').waitFor();assert.equal(new URL(page.url()).searchParams.get("settings_tab"),"preferences");console.log("PASS onboarding Base opens correct settings section");
   await page.goto(base+"/pms-next?view=reservations");const reservationView=page.locator('[data-workspace="reservations"]:visible');await reservationView.getByText("QA limpieza",{exact:true}).waitFor();await reservationView.getByRole("button",{name:/Check-in/}).click();const confirm=page.getByRole("dialog",{name:"Confirmar check-in"});await confirm.getByText("¿Deseás hacer el check-in con habitación sucia?",{exact:true}).waitFor();assert.equal(await confirm.getByRole("button",{name:"Confirmar ingreso excepcional"}).isDisabled(),true);assert.equal(checkins.length,0);await confirm.getByRole("checkbox",{name:/Confirmo que deseo/}).check();await confirm.getByRole("button",{name:"Confirmar ingreso excepcional"}).click();await confirm.waitFor({state:"hidden"});assert.equal(checkins.length,1);await page.goto(base+"/pms-next?view=planning");const plan=page.locator('[data-workspace="planning"]:visible');await plan.locator('[aria-label="Housekeeping: Sucia"]').waitFor();roomState="limpieza";await page.evaluate(()=>window.dispatchEvent(new Event("focus")));await plan.locator('[aria-label="Housekeeping: En limpieza"]').waitFor();roomState="limpia";await page.evaluate(()=>window.dispatchEvent(new Event("focus")));await plan.locator('[aria-label="Housekeeping: Limpia"]').waitFor();roomState="inspeccionada";await page.evaluate(()=>window.dispatchEvent(new Event("focus")));await plan.locator('[aria-label="Housekeeping: Inspeccionada"]').waitFor();console.log("PASS dirty checkin requires explicit consent; planning refreshes all four room states");
   const planningBar=plan.getByText("QA limpieza",{exact:true}).first();await planningBar.waitFor();await planningBar.click();const sheet=plan.getByRole("dialog",{name:"Ficha de reserva en Planning"});await sheet.getByRole("heading",{name:"QA limpieza",exact:true}).waitFor();assert.equal(new URL(page.url()).searchParams.get("view"),"planning");await sheet.getByRole("button",{name:"Ampliar",exact:true}).click();assert.equal(await sheet.getByRole("button",{name:"Reducir",exact:true}).count(),1);await sheet.getByRole("button",{name:"Cerrar reserva",exact:true}).click();await sheet.waitFor({state:"hidden"});await planningBar.click();await sheet.getByRole("heading",{name:"QA limpieza",exact:true}).waitFor();await sheet.getByRole("button",{name:"Ficha completa ↗",exact:true}).click();await page.locator('[data-workspace="reservations"]:visible').getByRole("heading",{name:"QA limpieza",exact:true}).waitFor();await page.goto(base+"/pms-next?view=planning");await plan.waitFor();console.log("PASS reservation opens over Planning, expands, closes and opens full record");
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
   await page.goto(base+"/pms-next?view=support");const support=page.locator('[data-workspace="support"]:visible');await support.getByRole("button",{name:"+ Consulta",exact:true}).click();await page.getByLabel("Asunto",{exact:true}).fill("Consulta QA hotel");await page.getByLabel("Contanos qué pasó",{exact:true}).fill("Mensaje QA hotel");await page.getByRole("button",{name:"Enviar consulta",exact:true}).click();await support.getByText("Consulta registrada. Podés seguir la respuesta desde acá.",{exact:true}).waitFor();await support.getByText("Mensaje QA hotel",{exact:true}).waitFor();
   messages.push({id:"qa-reply",sender_kind:"support",body:"Respuesta QA recibida",created_at:new Date().toISOString()});thread.status="waiting_hotel";await support.getByPlaceholder("Escribí tu mensaje…").fill("Seguimiento QA");await page.evaluate(()=>window.dispatchEvent(new Event("focus")));await support.getByText("Respuesta QA recibida",{exact:true}).waitFor();assert.equal(await support.getByPlaceholder("Escribí tu mensaje…").inputValue(),"Seguimiento QA");await support.getByRole("button",{name:"Enviar",exact:true}).click();await support.getByText("Seguimiento QA",{exact:true}).waitFor();
   await support.getByRole("button",{name:"Ideas y mejoras",exact:true}).click();await support.getByRole("button",{name:"+ Proponer mejora",exact:true}).click();await page.getByLabel("Título",{exact:true}).fill("Propuesta QA");await page.getByLabel("¿Qué te gustaría mejorar?",{exact:true}).fill("Mejora QA");await page.getByRole("button",{name:"Enviar propuesta",exact:true}).click();await support.getByText("Propuesta QA",{exact:true}).waitFor();feedback.status="reviewing";feedback.support_note="En evaluación QA";await page.evaluate(()=>window.dispatchEvent(new Event("focus")));await support.getByText("En evaluación QA",{exact:true}).waitFor();assert.ok(supportOps.includes("thread")&&supportOps.includes("followup")&&supportOps.includes("idea"));console.log("PASS hotel support creation, reply refresh, draft preservation, followup and feedback");await page.goto(base+"/pms-next?view=channelmanager");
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
