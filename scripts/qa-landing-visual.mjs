import {chromium} from "playwright";
import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
const base="http://127.0.0.1:3010";
const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
await mkdir("/tmp/hl-landing",{recursive:true});
try{
 for(const [label,width,height] of [["desktop",1440,1000],["notebook",1024,768],["mobile",390,844]]){
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1});
  const page=await context.newPage(),errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await context.route("**/*",route=>{const u=new URL(route.request().url());return ["127.0.0.1","images.pexels.com"].includes(u.hostname)?route.continue():route.abort()});
  await page.goto(base,{waitUntil:"domcontentloaded",timeout:30000});
  await page.getByRole("heading",{level:1,name:"Mucho más que un sistema. Acompañamos la gestión de tu hotel."}).waitFor();
  await page.getByRole("heading",{name:"Experiencia hotelera, tecnología propia.",exact:true}).waitFor();
  assert.equal(await page.locator("#nosotros img").count(),2);
  assert.equal(await page.locator("#plan img").count(),1);
  assert.equal(await page.locator("#nosotros img").nth(1).getAttribute("src"),"/marketing/founder-vanina-color.webp");
  assert.equal(await page.locator("#nosotros h2").innerText(),"Gabriel & Vanina");
  assert.equal(await page.locator("#nosotros img").first().getAttribute("src"),"/marketing/founder-gabriel-color.webp");
  assert.equal(await page.locator("#plan img").evaluate(el=>getComputedStyle(el.parentElement).position),"absolute");
  const wa=page.getByRole("link",{name:/Abrir WhatsApp Web/});assert.equal(await wa.getAttribute("href"),"https://web.whatsapp.com/");assert.equal(await wa.getAttribute("target"),"_blank");
  for(const name of ["Planning","Reservas","Recepción","Caja y finanzas","Housekeeping","Tarifas","Informes"]){const tab=page.getByRole("button",{name,exact:true});await tab.click();assert.equal(await tab.getAttribute("aria-pressed"),"true");await page.locator("#funciones figure img").evaluate(el=>{el.loading="eager"});await page.waitForFunction(()=>{const i=document.querySelector("#funciones figure img");return i?.complete&&i.naturalWidth===1440});}
  assert.equal(await page.getByText("Habitaciones por plan",{exact:true}).count(),0);
  assert.equal(await page.getByText(/^0[123] \/ /).count(),0);
  assert.equal(await page.locator('a[href^="mailto:"]').count(),0);
  assert.equal(await page.getByRole("link",{name:"Solicitar prueba de 14 días"}).getAttribute("href"),"/registro");assert.equal(await page.getByRole("link",{name:"Consultar por gestión hotelera"}).getAttribute("href"),"/registro?interes=gestion");
  assert.equal(await page.getByRole("link",{name:"Ingresar al PMS"}).getAttribute("href"),"/login");
  await page.getByRole("button",{name:"Ver recorrido del PMS",exact:true}).click();
  await page.locator("video").waitFor();
  await page.waitForFunction(()=>{const v=document.querySelector("video");return v?.readyState>=1&&v.duration>0},{},{timeout:20000});
  await page.getByRole("button",{name:"Volver a la captura",exact:true}).click();
  assert.equal(await page.locator("video").count(),0);
  if(width<761){await page.getByRole("button",{name:"Menú",exact:true}).click();await page.getByRole("navigation",{name:"Navegación principal"}).getByRole("link",{name:"Precios",exact:true}).click();}else await page.getByRole("navigation",{name:"Navegación principal"}).getByRole("link",{name:"Precios",exact:true}).click();
  assert.equal(new URL(page.url()).hash,"#plan");
  for(const link of await page.locator("main a[href^=\'#\']").all()){const hash=await link.getAttribute("href");assert.ok(await page.locator(hash).count(), "Missing destination "+hash);}
  const first=page.locator("#preguntas details").first();await first.locator("summary").click();assert.equal(await first.getAttribute("open"),"");
  const images=page.locator("img");assert.ok(await images.count()>=5);
  for(let i=0;i<await images.count();i++){const img=images.nth(i);await img.scrollIntoViewIfNeeded();await img.evaluate(el=>{el.loading="eager"});}
  await page.waitForFunction(()=>[...document.images].every(i=>i.complete&&i.naturalWidth>0),{},{timeout:20000});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,"Horizontal overflow: "+label);
  assert.equal(errors.length,0,errors.join("\n"));
  await page.locator("#preguntas details").first().locator("summary").click();
  await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:"/tmp/hl-landing/"+label+".png",fullPage:true,animations:"disabled"});
  await context.close();console.log("PASS: "+label+" layout, photographs, FAQ, navigation and assisted sales");
 }
}finally{await browser.close();}
