import test from "node:test"
import assert from "node:assert/strict"
import {positionReservationPreview as place} from "../app/pms-next/features/planning/reservationPreviewPosition.mjs"
test("preview chooses a side for upper reservations and above for lower ones",()=>{
 const v={width:1280,height:645},c={width:440,height:190}
 assert.equal(place({left:300,right:470,top:220,bottom:250},c,v).placement,"right")
 assert.equal(place({left:300,right:470,top:550,bottom:580},c,v).placement,"above")
 assert.equal(place({left:1000,right:1200,top:180,bottom:210},c,v).placement,"left")
 assert.equal(place({left:0,right:1280,top:140,bottom:170},c,v).placement,"below")
})
test("never covers the anchor or leaves viewport even at edges and with long bookings",()=>{
 for(const width of [800,1024,1280,1440,1920])for(const height of [400,500,645,768,1080])for(let y=0;y<height;y+=31)for(let x=-80;x<width;x+=67)for(const aw of [38,120,280,700]){
  const a={left:x,right:x+aw,top:y,bottom:y+30},c={width:440,height:190},p=place(a,c,{width,height})
  if(!p)continue
  assert.ok(p.left>=12&&p.top>=12&&p.left+c.width<=width-12&&p.top+c.height<=height-12)
  assert.ok(p.left>=a.right||p.left+c.width<=a.left||p.top>=a.bottom||p.top+c.height<=a.top)
 }
})
test("suppresses preview if no non-overlapping position exists",()=>assert.equal(place({left:0,right:800,top:100,bottom:130},{width:440,height:190},{width:800,height:230}),null))
