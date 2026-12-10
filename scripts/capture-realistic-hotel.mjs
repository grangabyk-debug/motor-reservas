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
  const ctx=await browser.newContext({viewport:{width,height},timezoneId:"America/Argentina/Buenos_Aires",reducedMotion:"reduce",recordVideo:{dir:"/tmp/hl-demo-recording",size:{width:1440,height:900}}});
  await ctx.addInitScript(({token,user,now})=>{localStorage.setItem("sb-qa-build-auth-token",JSON.stringify({access_token:token,refresh_token:"synthetic-refresh",token_type:"bearer",expires_at:now+3600,expires_in:3600,user}));}, {token,user,now});
  const errors=[],writes=[],supportOps=[],checkins=[];let thread=null,feedback=null,messages=[],roomState="sucia";const day=offset=>{const d=new Date();d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10)};let reservation={id:9001,property_id:pid,numero_reserva:"QA-9001",nombre_huesped:"QA limpieza",habitacion_id:101,habitaciones_ids:[101],habitaciones_detalle:[{habitacion_id:101,fecha_entrada:day(0),fecha_salida:day(2),huespedes:1,tarifa_noche:0}],fecha_entrada:day(0),fecha_salida:day(2),estado:"confirmada",cantidad_huespedes:1,precio_total:0,moneda:"ARS",no_show:false,created_at:new Date().toISOString(),room_checkout_dates:{}};
  const names=["Sofía Martín","Julián Castro","Camila Ríos","Mateo Pérez","Valentina Díaz","Bruno Gómez","Lucía Silva","Nicolás Ruiz","Emma Torres","Tomás Vidal","Paula Medina","Diego Luna","Ana Costa","Marcos Rey","Clara Navarro","Elena Paz","Martín Leiva","Julia Ramos","Santiago Gil","Laura Roca"]
  const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())
  const date=n=>new Date(Date.parse(today+"T12:00:00Z")+n*86400000).toISOString().slice(0,10)
  const roomRows=Array.from({length:12},(_,i)=>({id:101+i,property_id:pid,nombre:String(101+i),tipo:i%3===0?"Triple":"Doble",estado:["sucia","inspeccionada","limpieza","limpia","sucia","inspeccionada","limpia","sucia","limpieza","inspeccionada","limpia","inspeccionada"][i],activa:true,capacidad:i%3===0?3:2,precio:i%3===0?95000:70000,sort_order:i+1,floor_id:i<6?1:2}))
  let nextId=9100,rs=[],pays=[],moves=[]
  const channels=["directa","whatsapp","booking","telefono","empresa","airbnb","expedia"];const stamp=(d,h=10,m=0)=>date(d)+"T"+String(h).padStart(2,"0")+":"+String(m).padStart(2,"0")+":00-03:00"
  function add(ids,from,to,name,state){
   const id=nextId++,room=roomRows.find(r=>r.id===ids[0]),rate=room.precio,amount=rate*(to-from)*ids.length,guest=name||names[id%names.length].split(" ")[0]+" "+["Almada","Bustos","Cabrera","Domínguez","Escobar","Ferreyra","Giménez","Herrera","Ibarra","Jara","Ledesma","Méndez","Núñez","Ortiz","Ponce","Quiroga","Roldán","Suárez","Varela","Zárate"][Math.floor((id-9100)/names.length)]
   const item={...reservation,id,numero_reserva:"HL-"+id,nombre_huesped:guest,email_huesped:null,telefono_huesped:null,habitacion_id:room.id,habitaciones_ids:ids,habitaciones_detalle:ids.map(r=>({habitacion_id:r,fecha_entrada:date(from),fecha_salida:date(to),huespedes:2,tarifa_noche:rate})),fecha_entrada:date(from),fecha_salida:date(to),estado:state||(to<0?"finalizada":from<0?"alojado":id%5===0?"pendiente":"confirmada"),cantidad_huespedes:2*ids.length,precio_total:amount,tarifa_noche:rate,moneda:"ARS",canal_reserva:channels[id%channels.length],tipo_estadia:"overnight",no_show:false,regimen:id%4===0?"RO":"BB",noches:to-from,hora_llegada_estimada:"14:00",hora_salida_estimada:"10:00",created_at:stamp(Math.min(-1,from-(id%17+2)),9,id%60),notas:["","Cama matrimonial","Llegada después de las 18 h","Solicita desayuno temprano"][id%4],room_checkout_dates:{}}
   rs.push(item);if(to<0||id%4!==0){const value=Math.round(amount*(to<0||id%3===1?1:.35));pays.push({id:id+50000,property_id:pid,reserva_id:id,monto:value,payment_amount:value,moneda:"ARS",payment_currency:"ARS",estado:"confirmado",metodo:["Efectivo","Transferencia","Tarjeta de crédito","Mercado Pago"][(id+Math.floor(id/4))%4],refunded_amount:0,created_by:uid,created_at:stamp(to<0?to:from<=2&&from>=-4?0:Math.min(-1,from-2),9+id%9,id%60)})}
   return item
  }
  const extend=add([101],3,7,"Lucía Vega","confirmada"),move=add([103],12,15,"Andrés Molina","confirmada")
  add([105,106],2,6,"Grupo del Lago","confirmada")
  // Deliberately leave varied holes, including three distinct gaps for the recorded operations.
  // Current-day arrivals, departures and guests in house give the calendar genuine lifecycle colors.
  add([102],-3,0,"Sofía Martín","alojado");add([102],0,3,"Julián Castro","confirmada")
  add([108],-2,0,"Camila Ríos","alojado");add([108],1,4,"Mateo Pérez","pendiente")
  add([109],0,2,"Valentina Díaz","confirmada")
  for(const room of roomRows){
   const blocked=new Set()
   if(room.id===101)for(let d=3;d<10;d++)blocked.add(d)
   if([103,104].includes(room.id))for(let d=12;d<16;d++)blocked.add(d)
   if([105,106].includes(room.id))for(let d=2;d<6;d++)blocked.add(d)
   if(room.id===102)for(let d=-3;d<3;d++)blocked.add(d)
   if(room.id===108)for(let d=-2;d<4;d++)blocked.add(d)
   if(room.id===109)for(let d=0;d<2;d++)blocked.add(d)
   for(let d=-65;d<50;){
    if(blocked.has(d)){d++;continue}
    if(((d+room.id*7+500)%13)<3){d++;continue}
    let end=d+1,len=2+((d+room.id+99)%5)
    while(end<50&&end<d+len&&!blocked.has(end))end++
    add([room.id],d,end);d=end+((d+room.id+500)%4===0?2:1)
   }
  }
  const occupied=rs.reduce((n,r)=>n+r.habitaciones_detalle.reduce((s,x)=>s+Math.max(0,(Math.min(Date.parse(x.fecha_salida),Date.parse(date(50)))-Math.max(Date.parse(x.fecha_entrada),Date.parse(date(-2))))/86400000),0),0)
  const occupancy=occupied/(roomRows.length*52);console.log("DEMO planning occupancy",occupancy,"reservations",rs.length);assert(occupancy>.62&&occupancy<.86)
  const staff=[{id:uid,full_name:"Marina López",role:"owner"},{id:"00000000-0000-4000-8000-000000000002",full_name:"Laura Benítez",role:"housekeeping"},{id:"00000000-0000-4000-8000-000000000003",full_name:"Paula Fernández",role:"housekeeping"}]
  const taskSpecs=[[101,"checkout","urgent","scheduled","Preparar para llegada"],[105,"clean","urgent","assigned","Prioridad de recepción"],[103,"stayover","normal","in_progress","Cambio de ropa blanca"],[109,"clean","high","in_progress","Repaso de baño"],[108,"checkout","high","scheduled","Salida del huésped"],[104,"inspection","normal","inspection","Control final"],[102,"clean","normal","done",""],[106,"stayover","normal","done",""],[110,"clean","normal","done",""],[111,"inspection","normal","done",""]]
  const tasks=taskSpecs.map(([room_id,task_type,priority,status,notes],i)=>({id:"hk-"+i,property_id:pid,room_id,reservation_id:rs.find(r=>r.habitaciones_ids.includes(room_id)&&r.fecha_entrada<=today&&r.fecha_salida>=today)?.id||null,task_type,priority,status,notes,assigned_to:staff[i%2+1].id,scheduled_for:stamp(0,10+i%5),started_at:["in_progress","inspection","done"].includes(status)?stamp(0,9):null,completed_at:status==="done"?stamp(0,11):null,checklist:[],created_at:stamp(0,8),updated_at:stamp(0,12)}))
  const requests=[{id:"req-1",property_id:pid,room_id:107,title:"Toallas adicionales",detail:"Dos toallas de baño",status:"open",priority:"normal",assigned_area:"housekeeping",assigned_to:staff[1].id,due_at:stamp(0,16),created_at:stamp(0,12),updated_at:stamp(0,12)},{id:"req-2",property_id:pid,room_id:111,title:"Almohada adicional",detail:"Entregada al huésped",status:"resolved",priority:"normal",assigned_area:"housekeeping",assigned_to:staff[2].id,created_at:stamp(0,9),updated_at:stamp(0,11),resolved_at:stamp(0,11)}]
  const cash=[{id:1,property_id:pid,movement_type:"expense",method:"Efectivo",amount:18500,currency:"ARS",concept:"Compra de insumos de limpieza",created_by:uid,created_at:stamp(0,10),session_id:1},{id:2,property_id:pid,movement_type:"expense",method:"Transferencia",amount:32700,currency:"ARS",concept:"Lavandería",created_by:uid,created_at:stamp(0,11),session_id:1},{id:3,property_id:pid,movement_type:"income",method:"Efectivo",amount:12000,currency:"ARS",concept:"Servicio de cochera",created_by:uid,created_at:stamp(0,12),session_id:1}]
  const rates=roomRows.flatMap(r=>Array.from({length:62},(_,i)=>{const stay_date=date(i-10),weekend=[5,6].includes(new Date(stay_date+"T12:00:00Z").getUTCDay());return{id:r.id*1000+i,property_id:pid,habitacion_id:r.id,stay_date,price:r.precio+(weekend?15000:0)+(i>24?5000:0),min_stay:weekend?2:1,stop_sell:false,closed_to_arrival:false,closed_to_departure:false,notes:weekend?"Fin de semana":null}}))
  // Apply the read filters the real UI sends, so all counters and reports derive from the same fixture.
  function filtered(rows,u){
   let list=rows.slice()
   for(const [key,value] of u.searchParams){if(["select","order","limit","offset","on_conflict"].includes(key))continue;const i=value.indexOf(".");if(i<0)continue;const op=value.slice(0,i),v=value.slice(i+1);if(!rows.some(r=>Object.hasOwn(r,key)))continue
    list=list.filter(r=>{const raw=r[key],x=String(raw??""),y=v;if(op==="eq")return x===y;if(op==="neq")return x!==y;if(op==="in")return y.slice(1,-1).split(",").map(s=>s.replace(/^"|"$/g,"")).includes(x);if(["gt","gte","lt","lte"].includes(op)){const a=key.endsWith("_at")||key==="scheduled_for"?Date.parse(x):x,b=key.endsWith("_at")||key==="scheduled_for"?Date.parse(y):y;return op==="gt"?a>b:op==="gte"?a>=b:op==="lt"?a<b:a<=b}return true})
   }
   const order=u.searchParams.get("order");if(order){const [k,direction]=order.split(",")[0].split(".");list.sort((a,b)=>(typeof a[k]==="number"?a[k]-b[k]:String(a[k]??"").localeCompare(String(b[k]??"")))*(direction==="desc"?-1:1))}
   const offset=Number(u.searchParams.get("offset")||0),limit=Number(u.searchParams.get("limit")||list.length);return list.slice(offset,offset+limit)
  }
  await ctx.route("**/*",async route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.hostname==="127.0.0.1"&&u.pathname==="/api/hotel/support-notify"){supportOps.push("notify");return route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({ok:true,emailConfigured:false})})}if(u.hostname==="127.0.0.1")return route.continue();
   if(u.hostname!=="qa-build.invalid")return route.abort();
   const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET,HEAD,POST,OPTIONS","content-type":"application/json","content-range":"0-0/0"};
   if(request.method()==="OPTIONS")return route.fulfill({status:204,headers});
   const single=(request.headers().accept||"").includes("vnd.pgrst.object");
   const path=u.pathname;let data=single?null:[];
   if(path==="/auth/v1/user")data=user;
   else if(path==="/rest/v1/properties")data=[{id:pid,name:"Hotel del Lago · Demo",city:"Córdoba",owner_id:uid,created_at:"2025-01-01T00:00:00Z"}];
   else if(path==="/rest/v1/property_members"){const rows=staff.map(p=>({property_id:pid,user_id:p.id,role:p.role,created_at:"2025-01-01T00:00:00Z"}));data=single?rows[0]:filtered(rows,u)}
   else if(path==="/rest/v1/property_settings")data=single?{settings:{preferences:{currency:"ARS",timezone:"America/Argentina/Buenos_Aires"}}}:[{settings:{}}];
   else if(path.endsWith("/rpc/hl_property_subscription_snapshot"))data={resolved_modules:modules,subscription:null,plans:[],modules:[],entitlements:[],requests:[]};
   else if(path.endsWith("/rpc/hl_my_property_controls"))data=[{property_id:pid,account_enabled:true,maintenance_mode:false}];
   else if(path.endsWith("/rpc/hl_is_platform_admin"))data=admin;
   else if(path.endsWith("/rpc/hl_platform_admin_properties"))data=admin?{properties:[],plans:[],modules:[],plan_modules:[],recent_activity:[]}:{error:"forbidden"};
   else if(path.endsWith("/rpc/hl_can_property_action"))data=false;
   else if(path==="/rest/v1/habitaciones")data=single?roomRows.find(r=>r.id===Number(u.searchParams.get("id")?.slice(3)))||roomRows[0]:roomRows;
   else if(path==="/rest/v1/hotel_floors")data=[{id:1,name:"Piso 1",sort_order:1,active:true},{id:2,name:"Piso 2",sort_order:2,active:true}];
   else if(path==="/rest/v1/pagos")data=filtered(pays,u);
   else if(path==="/rest/v1/reservas"){const found=filtered(rs,u);data=single?found[0]||null:found;}
   else if(path==="/rest/v1/profiles")data=filtered(staff,u);
   else if(path==="/rest/v1/hotel_housekeeping_tasks")data=filtered(tasks,u);
   else if(path==="/rest/v1/hotel_guest_requests")data=filtered(requests,u);
   else if(path==="/rest/v1/hotel_cash_movements")data=filtered(cash,u);
   else if(path==="/rest/v1/hotel_cash_sessions")data=[{id:1,property_id:pid,opened_by:uid,opened_at:stamp(0,8),opening_amount:80000,opening_amount_usd:0,status:"open"}];
   else if(path==="/rest/v1/hotel_rate_calendar")data=filtered(rates,u);
   else if(path.endsWith("/rpc/hl_planning_move_reservation_priced_atomic")){
    const body=request.postDataJSON(),id=Number(body.p_reserva_id),r=rs.find(x=>x.id===id),room=Number(body.p_habitacion_id),from=body.p_fecha_entrada,to=body.p_fecha_salida
    assert(r&&roomRows.some(x=>x.id===room)&&from<to)
    assert(!rs.some(x=>x.id!==id&&x.habitaciones_ids.includes(room)&&x.fecha_entrada<to&&x.fecha_salida>from),"Overlapping move in demonstration")
    const rate=r.tarifa_noche,nights=(Date.parse(to)-Date.parse(from))/86400000
    data={...r,habitacion_id:room,habitaciones_ids:[room],habitaciones_detalle:[{habitacion_id:room,fecha_entrada:from,fecha_salida:to,huespedes:2,tarifa_noche:rate}],fecha_entrada:from,fecha_salida:to,precio_total:rate*nights}
    rs=rs.map(x=>x.id===id?data:x);moves.push({id,room,from,to})
   }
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
  await ctx.addInitScript(pid=>localStorage.setItem("hl:pms-next:planning-settings:"+pid,JSON.stringify({zoom:38,expanded:true,showFilters:false,showAvailability:true,showPrice:false,shadeWeekends:true})),pid)
  await page.goto(base+"/pms-next?view=planning",{waitUntil:"domcontentloaded"});
  const target=page.getByRole("button",{name:/^Lucía Vega, /}).first(),moving=page.getByRole("button",{name:/^Andrés Molina, /}).first()
  await target.waitFor({timeout:30000});await moving.waitFor();await page.mouse.move(1385,875);await page.waitForTimeout(500)
  await page.screenshot({path:"public/marketing/planning-new.png",type:"png",animations:"disabled"})
  await page.evaluate(()=>{const cursor=document.createElement("div");cursor.id="demo-cursor";cursor.style.cssText="position:fixed;left:0;top:0;width:16px;height:16px;border:2px solid white;border-radius:50%;background:#5032bd;box-shadow:0 0 0 3px #5032bd55;z-index:2147483647;pointer-events:none;transform:translate(-50%,-50%)";document.body.append(cursor);document.addEventListener("mousemove",e=>{cursor.style.left=e.clientX+"px";cursor.style.top=e.clientY+"px"},{capture:true});const label=document.createElement("div");label.id="demo-caption";label.style.cssText="position:fixed;left:50%;bottom:26px;transform:translateX(-50%);max-width:80vw;padding:12px 22px;background:#142338f5;color:white;border:1px solid #ffffff50;border-radius:9px;font:600 19px system-ui;box-shadow:0 5px 25px #0005;z-index:2147483646;pointer-events:none;text-align:center";document.body.append(label)})
  const caption=async t=>page.evaluate(t=>document.getElementById("demo-caption").textContent=t,t)
  await caption("Planning · Disponibilidad y reservas de un vistazo");await page.waitForTimeout(1500)
  await caption("Pasá el cursor sobre una reserva para ver su resumen");await target.hover();await page.locator("[data-reservation-preview]").waitFor({state:"visible",timeout:7000});await page.waitForTimeout(1600)
  await caption("Abrí la ficha sin salir del Planning");await target.click();await page.getByRole("dialog",{name:"Ficha de reserva en Planning"}).waitFor();await page.waitForTimeout(2200);await page.getByRole("button",{name:"Cerrar ficha y volver al Planning"}).click();await page.waitForTimeout(500)
  await caption("Extendé la estadía arrastrando el extremo de la reserva")
  const handle=target.locator('[aria-label="Cambiar fecha de salida: arrastrá para alargar o acortar"]'),box=await handle.boundingBox();assert(box)
  const row=await target.evaluate(el=>({left:el.parentElement.getBoundingClientRect().left,width:parseFloat(getComputedStyle(el.parentElement).getPropertyValue("--day-width"))}))
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2,{steps:15});await page.mouse.down();await page.mouse.move(row.left+(10+.75)*row.width,box.y+box.height/2,{steps:28});await page.waitForTimeout(500);await page.mouse.up()
  await page.getByRole("dialog").filter({hasText:"Alargar estadía"}).waitFor();await page.waitForTimeout(1400);await page.getByRole("button",{name:/Confirmar \d+ noches/}).click();await page.waitForTimeout(1000)
  assert(moves.some(x=>x.id===extend.id&&x.to>extend.fecha_salida),"extension not confirmed")
  await caption("Arrastrá una reserva a otra habitación disponible")
  const drop=page.getByRole("button",{name:"104 "+date(12),exact:true})
  await moving.dragTo(drop,{targetPosition:{x:20,y:12}});await page.waitForTimeout(650)
  const dialog=page.getByRole("dialog").filter({hasText:"Upgrade de categoría"})
  if(await dialog.isVisible()){await page.waitForTimeout(1000);await dialog.getByRole("button",{name:/mantener|conservar/i}).first().click()}
  await page.waitForTimeout(1100)
  assert(moves.some(x=>x.id===move.id&&x.room===104),"move not confirmed")
  await caption("Todo desde el mismo calendario");await page.mouse.move(1385,875);await page.waitForTimeout(1000)
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);console.log("DEMO interactions verified",moves)
  const video=page.video();await page.close();await video.saveAs("/tmp/hl-demo-recording/planning-tour.webm");
  const shot=await ctx.newPage();shot.on("pageerror",e=>{errors.push(e.message);console.error("BROWSER ERROR",e.message)});
  for(const [file,view,marker] of [["dashboard","dashboard","Operación ahora"],["reservations","reservations","Reservas"],["reception","receptionreports","Informes de recepción"],["finance","dailycash","Caja diaria"],["housekeeping","housekeeping","Panel de Housekeeping"],["rates","rates","Tarifas y disponibilidad"],["reports","reports","Informes de gestión"]]){
    await shot.goto(base+"/pms-next?view="+view,{waitUntil:"domcontentloaded"});await shot.locator(`[data-workspace="${view}"]:visible`).waitFor({timeout:30000});await shot.waitForTimeout(1200);await shot.mouse.move(1420,890);const body=await shot.locator(`[data-workspace="${view}"]:visible`).innerText();console.log("CAPTURE",file,body.slice(0,750).replaceAll("\n"," | "));assert(body.toLowerCase().includes(marker.toLowerCase()),"Missing "+marker);if(file==="reservations")assert(!body.includes("Posibles reservas duplicadas ·"),"Unexpected duplicate guests");if(file==="housekeeping")assert(body.includes("Toallas adicionales")&&body.includes("Preparar para llegada"),"Missing operational housekeeping tasks");if(file==="finance")assert(body.includes("Lavandería")||body.includes("Compra de insumos"),"Missing cash movements");await shot.screenshot({path:"public/marketing/"+file+"-new.png",type:"png",animations:"disabled"});
  }
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);await ctx.close()
 }
}finally{await browser.close()}
