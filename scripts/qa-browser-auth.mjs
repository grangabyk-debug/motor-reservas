// Browser-level QA with synthetic auth only. Never contacts the hosted Supabase project.
import {chromium} from "playwright";
import assert from "node:assert/strict";
const base="http://127.0.0.1:3010";
const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
const context=await browser.newContext({viewport:{width:1366,height:768}});
const external=[],authCalls=[],pageErrors=[];
await context.route("**/*",async route=>{
 const url=new URL(route.request().url());
 if(url.hostname==="127.0.0.1")return route.continue();
 if(url.hostname!=="qa-build.invalid"){external.push(url.hostname);return route.abort();}
 const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET,POST,OPTIONS","content-type":"application/json"};
 if(route.request().method()==="OPTIONS")return route.fulfill({status:204,headers});
 authCalls.push(url.pathname);
 if(url.pathname==="/auth/v1/token")return route.fulfill({status:400,headers,body:JSON.stringify({code:"invalid_credentials",msg:"Invalid login credentials",message:"Invalid login credentials"})});
 if(url.pathname==="/auth/v1/user")return route.fulfill({status:401,headers,body:JSON.stringify({message:"Invalid session",code:"session_not_found"})});
 return route.fulfill({status:403,headers,body:JSON.stringify({message:"Synthetic QA: no data access"})});
});
const page=await context.newPage();
page.on("pageerror",e=>pageErrors.push(e.message));
try{
 await page.goto(base+"/login?next=%2Fpms-admin%2Fnuevo");
 await page.getByRole("button",{name:"Ingresar al PMS"}).waitFor();
 await page.getByRole("button",{name:"Ingresar al PMS"}).click();
 assert.equal(authCalls.filter(p=>p==="/auth/v1/token").length,0,"Empty form must not submit");
 await page.locator('input[type=email]').fill("qa@example.invalid");
 await page.locator('input[type=password]').fill("Synthetic-Invalid-Password");
 await page.getByRole("button",{name:"Ingresar al PMS"}).click();
 await page.getByText("Email o contraseña incorrectos.",{exact:true}).waitFor();
 assert.equal(authCalls.filter(p=>p==="/auth/v1/token").length,1);
 assert.equal(new URL(page.url()).pathname,"/login");
 for(const path of ["/pms-admin","/pms-admin/nuevo"]){
   await page.goto(base+path);
   await page.waitForURL(u=>u.pathname==="/login");
   assert.equal(new URL(page.url()).searchParams.get("next"),path);
   assert.equal(await page.locator(".hl-admin-fab").count(),0);
 }
 assert.equal(pageErrors.length,0,pageErrors.join("\n"));
 assert.equal(external.filter(h=>h.endsWith(".supabase.co")).length,0,"Hosted DB requests forbidden");
 console.log("PASS: real Chromium form validation, invalid credentials, private route redirects, no hosted database access");
}finally{await browser.close();}
