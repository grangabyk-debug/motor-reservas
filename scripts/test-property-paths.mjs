import test from "node:test"
import assert from "node:assert/strict"
import {propertyRoute,resolveProperty,setPropertyPath,reservationOf,viewOf} from "../lib/propertyPaths.mjs"
import {safePmsNext} from "../lib/safePmsNext.mjs"
import {PUBLIC_LAUNCH_VIEWS} from "../app/pms-next/core/publicLaunchMenu.mjs"
const url=path=>new URL(path,"https://example.invalid")
const a={hotel_code:20001,id:"a"}, b={hotel_code:20002,id:"b"}
test("explicit property wins over shared storage and never falls back",()=>{
  assert.equal(resolveProperty(url("/20002/calendar"),[a,b],"a"),b)
  assert.equal(resolveProperty(url("/pms-next?property=b"),[a,b],"a"),b)
  assert.equal(resolveProperty(url("/pms-next"),[a,b],"b"),b)
  for(const path of ["/20002/calendar","/20001/calendar?property=b","/pms-next?property=b","/20001/unknown","/20001/guests/2"])
    assert.equal(resolveProperty(url(path),[a],"a"),null)
})
test("all launch views survive reload and login",()=>{
  for(const view of [...PUBLIC_LAUNCH_VIEWS,"directbooking","integrationapi"]){
    const u=url("/pms-next?property=a&view="+view)
    setPropertyPath(u,a.hotel_code,view)
    assert.equal(u.search,"")
    assert.equal(propertyRoute(u.pathname).view,view)
    assert.equal(safePmsNext(u.pathname),u.pathname)
  }
  assert.equal(viewOf(url("/20001/calendar")),"planning")
  assert.equal(viewOf(url("/20001/availability")),"rates")
})
test("legacy folio link keeps context until leaving record",()=>{
  const u=url("/pms-next?view=reservations&reservation=42&reservationTab=folio")
  setPropertyPath(u,20001,viewOf(u),reservationOf(u))
  assert.equal(u.pathname+u.search,"/20001/reservations/42?reservationTab=folio")
  assert.equal(reservationOf(u),"42")
  setPropertyPath(u,20001,"rates")
  assert.equal(u.pathname+u.search,"/20001/availability")
})
test("invalid return destinations rejected",()=>{
  for(const path of ["//other.test/20001/calendar","/20001/reservations/0","/20001/reservations/9007199254740992","/00001/dashboard","/20001/api","/20001/guests/1"])
    assert.equal(safePmsNext(path),"/pms-next")
})
test("old bookmarks resolve only within membership and become random addresses",()=>{
  const property={id:"x",previous_hotel_code:30001,hotel_code:53897462}
  const u=url("/30001/reservations/8?reservationTab=folio")
  assert.equal(resolveProperty(u,[a,b],"a"),null)
  assert.equal(resolveProperty(u,[a,b,property],"a"),property)
  setPropertyPath(u,property.hotel_code,viewOf(u),reservationOf(u))
  assert.equal(u.pathname+u.search,"/53897462/reservations/8?reservationTab=folio")
  assert.equal(resolveProperty(u,[property],"a"),property)
  assert.equal(resolveProperty(u,[a,b],"a"),null)
})
