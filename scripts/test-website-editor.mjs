import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {makeWebsiteSnapshot,cleanSnapshot,publicStatus,publishLabel} from '../app/pms-next/features/integrations/websiteStudioModel.js'
test('Saving a draft never nests previous versions or restores identity or verified domain state',()=>{
 const engine={slug:"a",id:1,property_id:"a",display_name:"Hostería"}
 const site={published_version:8,domain_status:"verified",mode:"managed",enabled:true,languages:["es","pt"],sections:[]}
 let draft=makeWebsiteSnapshot(engine,site,"Hotel")
 const first=JSON.stringify(draft)
 for(let i=0;i<30;i++)draft=makeWebsiteSnapshot(engine,{...site,draft_snapshot:draft,published_snapshot:draft},"Hotel")
 assert.equal(JSON.stringify(draft),first)
 assert.deepEqual(draft.engine,{display_name:"Hostería"})
 assert.equal(draft.website.published_version,undefined)
 assert.equal(draft.website.domain_status,undefined)
 assert.deepEqual(cleanSnapshot({engine,website:{...site,draft_snapshot:draft},description:"Hotel"}),draft)
})
test("Live state stays independent from editor mode",()=>{
 const live=publicStatus({mode:"managed",enabled:true,published_version:3})
 assert.deepEqual(live,{live:true,version:3})
 assert.equal(publishLabel({mode:"managed",enabled:false},live.live),"Pausar sitio")
 assert.equal(publishLabel({mode:"managed",enabled:true},live.live),"Volver a publicar")
 assert.equal(publishLabel({mode:"managed",enabled:true},false),"Publicar")
 assert.equal(publicStatus(null).live,false)
 assert.equal(publicStatus({mode:"external",enabled:true}).live,false)
})
test("Public site routes allow exactly one slug",async()=>{
 const code=await readFile("proxy.js","utf8")
 const mod=await import("data:text/javascript;base64,"+Buffer.from(code.replace(/^import.*$/m,'const NextResponse={next:()=>"ok",redirect:()=>"redirect"}')).toString("base64"))
 const request=pathname=>mod.proxy({headers:new Headers({host:"motor-reservas-app-git-staging-gag7.vercel.app"}),nextUrl:{pathname,clone:()=>({})}})
 assert.equal(request("/hotel/qa-full-76028011"),"ok")
 assert.equal(request("/hotel/test/edit"),"redirect")
 assert.equal(request("/hotel/"),"redirect")
 assert.equal(request("/book/qa-full-76028011"),"ok")
})
