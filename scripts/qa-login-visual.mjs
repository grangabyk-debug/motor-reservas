import {chromium} from "playwright";
import assert from "node:assert/strict";
const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
try{
 for(const [width,height] of [[1440,900],[1024,768],[390,844]]){
 const context=await browser.newContext({viewport:{width,height},reducedMotion:"reduce"});
 const auth=[];let errors=[];
 await context.route("**/*",async route=>{
 const u=new URL(route.request().url());
 if(u.hostname==="127.0.0.1"||u.hostname==="images.pexels.com")return route.continue();
 if(u.hostname!=="qa-build.invalid")return route.abort();
 const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET,POST,OPTIONS","content-type":"application/json"};
 if(route.request().method()==="OPTIONS")return route.fulfill({status:204,headers});
 auth.push(u.pathname);
 if(u.pathname==="/auth/v1/token")return route.fulfill({status:400,headers,body:JSON.stringify({code:"invalid_credentials",message:"Invalid login credentials"})});
 return route.fulfill({status:401,headers,body:JSON.stringify({message:"Invalid session"})});
 });
 const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));
 await page.goto("http://127.0.0.1:3010/login");
 await page.getByRole("heading",{name:"Entrá a tu hotel",exact:true}).waitFor();
 assert.equal(await page.locator('a[aria-label="Habitación Llena, inicio"] img').count(),1);
 assert.equal(await page.getByRole("button",{name:"Ingresar al PMS",exact:true}).evaluate(el=>getComputedStyle(el).backgroundColor),"rgb(255, 207, 113)");
 await page.getByLabel("Email",{exact:true}).fill("qa@example.invalid");
 await page.getByLabel("Contraseña",{exact:true}).fill("Synthetic-invalid");
 await page.getByRole("button",{name:"Mostrar",exact:true}).click();
 assert.equal(await page.locator("#hl-password").getAttribute("type"),"text");
 await page.getByRole("button",{name:"Ocultar",exact:true}).click();
 assert.equal(await page.locator("#hl-password").getAttribute("type"),"password");
 await page.getByRole("button",{name:"Ingresar al PMS",exact:true}).click();
 await page.getByRole("alert").waitFor();
 assert.equal(auth.filter(x=>x==="/auth/v1/token").length,1);
 assert.equal(new URL(page.url()).pathname,"/login");
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 assert.equal(errors.length,0,errors.join("\n"));
 await page.getByLabel("Email",{exact:true}).fill("");await page.getByLabel("Contraseña",{exact:true}).fill("");
 await page.screenshot({path:"/tmp/hl-landing/login-"+width+".png",fullPage:true,animations:"disabled"});
 await context.close();console.log("PASS login "+width+" password visibility, invalid credentials, responsive layout");
 }
}finally{await browser.close()}
