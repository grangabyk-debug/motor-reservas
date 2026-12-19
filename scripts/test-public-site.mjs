import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {screens,products,lodging,route,examples,photos,photoUrl,faq} from "../app/marketing/tour.mjs"
import {BASE_TIERS,ADDONS} from "../app/marketing/planQuote.mjs"

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8")
const proxy=read("proxy.js")
test("every public tour is explicitly permitted without opening private routes",()=>{
 const routes=Object.keys({...products,...lodging}).map(route)
 assert.equal(new Set(routes).size,10)
 for(const path of [...routes,"/soluciones","/robots.txt","/sitemap.xml"])assert.ok(proxy.includes(JSON.stringify(path)),path)
 for(const dir of ["producto","alojamientos"]){
  const page=read("app/"+dir+"/[slug]/page.jsx")
  assert.match(page,/dynamicParams=false/)
  assert.match(page,/Object\.hasOwn/)
 }
 assert.match(read("app/page.jsx"),/if\(slug\)return <HotelSite/)
 assert.doesNotMatch(read("app/sitemap.js"),/pms-next|pms-admin|login|\/book\//)
})
test("illustrated steps point at demo assets and have distinct anchors",()=>{
 for(const [slug,[name,title,description,steps]] of Object.entries({...products,...lodging})){
  assert.ok(name&&title&&description&&steps.length>=3)
  assert.equal(steps.length,new Set(steps).size)
  if(slug!=="recepcion")assert.equal(examples[slug].length,steps.length)
  for(const step of steps)assert.ok(screens[step]?.[2],slug+" "+step)
 }
 assert.equal(products.recepcion[3].length,6)
 for(const [label,title,,file] of Object.values(screens)){
  assert.ok(label&&title)
  assert.ok(proxy.includes('"/marketing/'+file+'.webp"'),file)
 }
 for(const file of ["turno","copia"]){
  const data=readFileSync(new URL("../public/marketing/"+file+".webp",import.meta.url))
  assert.equal(data.subarray(8,12).toString(),"WEBP")
 }
 const media=read("app/marketing/TourMedia.jsx")
 assert.match(media,/showModal/)
 assert.match(media,/Cerrar imagen/)
 assert.doesNotMatch(media,/supabase|\/api\//i)
})
test("pricing boundaries, previous color portraits and illustrative photos",()=>{
 assert.ok(faq.some(([,a])=>a.includes("más de "+BASE_TIERS.at(-1)[0])))
 assert.ok(ADDONS.every(x=>x.status))
 assert.ok(faq.some(([,a])=>a.includes("ARCA")&&a.includes("en validación")))
 const team=read("app/marketing/SiteParts.jsx")
 assert.ok(team.includes('name.toLowerCase()+"-color.webp"'))
 assert.match(read("app/impulso-hotelero/page.jsx"),/<Team\/>/)
 for(const name of ["gabriel","vanina"]){
  const image="/marketing/founder-"+name+"-color.webp"
  assert.ok(proxy.includes(JSON.stringify(image)))
  assert.ok(read("app/registro/SignupForm.jsx").includes(image))
 }
 for(const [key,[,alt]] of Object.entries(photos)){
  assert.ok(alt.length>10)
  assert.ok(["images.pexels.com","images.unsplash.com"].includes(new URL(photoUrl(key)).hostname))
 }
})
