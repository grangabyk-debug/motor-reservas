import {chromium} from "playwright"
import assert from "node:assert/strict"
import {mkdir} from "node:fs/promises"
import {products,lodging,route} from "../app/marketing/tour.mjs"

const base=new URL(process.env.HL_LANDING_URL||"http://127.0.0.1:3010")
const browser=await chromium.launch({headless:true})
const folder="/tmp/hl-landing"
await mkdir(folder,{recursive:true})
try{
 for(const width of [320,390,768,1161,1440]){
  const context=await browser.newContext({viewport:{width,height:844},locale:"es-AR"})
  const page=await context.newPage(),errors=[]
  page.setDefaultTimeout(12000)
  page.on("pageerror",error=>errors.push(error.message))
  await context.route("**/*",request=>{
   const req=request.request(),url=new URL(req.url())
   if(!["GET","HEAD"].includes(req.method()))return request.abort()
   return url.origin===base.origin||["images.pexels.com","images.unsplash.com"].includes(url.hostname)?request.continue():request.abort()
  })
  const open=async path=>{
   const result=await page.goto(new URL(path,base).href,{waitUntil:"domcontentloaded"})
   assert.equal(result.status(),200,path)
   assert.equal(new URL(page.url()).pathname,path.split("?")[0])
   await page.locator("h1").first().waitFor()
   assert.equal(await page.locator("h1").count(),1)
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),width+" "+path)
  }
  await open("/")
  await page.locator("#contenido img").evaluate(img=>img.decode())
  await page.screenshot({path:folder+"/inicio-"+width+".png"})
  assert.equal(await page.locator("#nosotros img").count(),2)
  for(const name of ["gabriel","vanina"]){
   const photo=page.locator('#nosotros img[src="/marketing/founder-'+name+'-color.webp"]')
   await photo.scrollIntoViewIfNeeded()
   await photo.evaluate(img=>img.decode())
  }
  for(const slug of ["hosterias","hostels","cabanas"]){
   await page.getByLabel("Foto siguiente").click()
   assert.equal(await page.locator("#contenido [aria-live]").getAttribute("href"),route(slug))
   await page.locator("#contenido img").evaluate(img=>img.decode())
  }
  const tabs=page.getByRole("group",{name:"Vistas del sistema"}).getByRole("button")
  assert.equal(await tabs.count(),7)
  for(const tab of await tabs.all()){
   await tab.click()
   assert.equal(await tab.getAttribute("aria-pressed"),"true")
   await page.locator("#funciones figure>button img").evaluate(img=>img.decode())
  }
  await page.locator("#funciones figure>button").click()
  await page.locator("dialog[open]").waitFor()
  await page.keyboard.press("Escape")
  assert.equal(await page.locator("dialog[open]").count(),0)
  if(width<=1160)await page.locator('[aria-controls="hl-navigation"]').click()
  await page.locator('[aria-controls="hl-section-0"]').click()
  await page.locator('#hl-section-0 a[href="/producto/recepcion"]').click()
  await page.waitForURL("**/producto/recepcion")
  assert.equal(await page.locator("figure>button").count(),7)
  for(const image of await page.locator("figure>button img").all()){
   await image.scrollIntoViewIfNeeded()
   await image.evaluate(img=>img.decode())
  }
  for(const path of ["/soluciones","/precios","/impulso-hotelero","/registro","/mapa-del-sitio","/integraciones",...Object.keys({...products,...lodging}).map(route)])await open(path)
  await open("/impulso-hotelero")
  if(width<=1160)await page.locator('[aria-controls="hl-navigation"]').click()
  await page.getByRole("navigation",{name:"Navegación principal"}).getByRole("link",{name:"Quiénes somos"}).click()
  await page.waitForURL(new URL("/#nosotros",base).href)
  await page.waitForFunction(()=>{
   const r=document.getElementById("nosotros")?.getBoundingClientRect()
   return r&&r.top>=0&&r.top<innerHeight/2
  })
  await open("/precios?habitaciones=15&extras=booking_engine")
  await page.waitForFunction(()=>document.querySelector("#plan-room-count")?.value==="15")
  const demo=page.locator('aside a[href*="habitaciones=15"]').first()
  assert.match(await demo.getAttribute("href"),/extras=booking_engine/)
  await demo.click()
  await page.getByLabel("Resumen de tu plan").waitFor()
  assert.deepEqual(errors,[])
  await context.close()
 }
}finally{await browser.close()}
