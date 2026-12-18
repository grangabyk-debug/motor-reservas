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

import {projectFrom, blockStyle, moveBlock} from '../app/pms-next/features/integrations/siteProject.mjs'
test('Website drafts preserve the new page tree, post content and theme through serialization',()=>{
 const property={display_name:'Hostería'}
 const builder=projectFrom(property,{},'Montaña')
 builder.posts.push({id:'uno',title:'Agenda',body:'Mayo'})
 builder.pages.push({id:'otra',name:'Visitas',blocks:[]})
 const snapshot=makeWebsiteSnapshot(property,{studio_config:{builder}},'Hostería')
 assert.deepEqual(projectFrom(property,JSON.parse(JSON.stringify(snapshot)).website),builder)
 assert.equal(projectFrom({display_name:'Otro'},{},'').pages.length,1)
})
test('Moving a block preserves undo state and mobile overrides leave desktop unchanged',()=>{
 const blocks=[{id:'a',style:{align:'right',mobile:{align:'left'}}},{id:'b'}]
 assert.deepEqual(moveBlock(blocks,'a',1).map(b=>b.id),['b','a'])
 assert.equal(moveBlock(blocks,'a',-1),blocks)
 assert.equal(blockStyle(blocks[0],'mobile').textAlign,'left')
 assert.equal(blockStyle(blocks[0],'desktop').textAlign,'right')
})

import {addColumn,columnsAcross,columnsOf} from '../app/pms-next/features/integrations/siteProject.mjs'
test('Website columns retain existing content, respect device layout and do not split the booking widget',()=>{
 const hero={kind:"hero",title:"Monte",image:"photo.webp"}
 let next=addColumn(hero,"left")
 assert.equal(next.cells[1].id,"main")
 assert.equal(columnsOf(hero).length,1)
 for(let i=0;i<5;i++)next=addColumn(next,"right")
 assert.equal(next.cells.length,4)
 assert.equal(next.image,hero.image)
 assert.equal(next.title,hero.title)
 assert.deepEqual(["desktop","tablet","mobile"].map(d=>columnsAcross(next,d)),[4,2,1])
 assert.equal(columnsAcross({...next,style:{mobile:{across:2}}},"mobile"),2)
 const booking={kind:"booking"}
 assert.equal(addColumn(booking,"right"),booking)
})

import {categoryOffers,publicPromotions} from '../app/pms-next/features/integrations/webOffers.mjs'
test('El sitio muestra solo promociones públicas vigentes y ofertas para la categoría buscada',()=>{
 const data={booking_enabled:true,vouchers:[{name:"Verano",valid_to:"2027-02-01"},{name:"Otra",visibility:{website:false}},{name:"Futura",valid_from:"2027-05-01"},{name:"Anterior",valid_to:"2026-09-01"}]}
 assert.deepEqual(publicPromotions(data,"2026-12-18").map(v=>v.name),["Verano"])
 assert.deepEqual(publicPromotions({...data,booking_enabled:false},"2026-12-18"),[])
 const results={rooms:[{type:"Triple",total:840},{type:"Doble",total:400},{type:"Triple",total:740,rate_plan_id:1,rate_plan_name:"Escapada"}]}
 assert.equal(categoryOffers(null,"Triple"),null)
 assert.equal(categoryOffers(results,"Suite").available,false)
 assert.deepEqual(categoryOffers(results,"Triple"),{available:true,from:740,plans:["Escapada"]})
})
