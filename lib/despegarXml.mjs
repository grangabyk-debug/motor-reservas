import sax from "sax"

export const NS = "http://www.despegar.com/hotels/ota/v1/"
export const MAX_XML = 2 * 1024 * 1024
export function check(ok, reason = "xml") {
  if (!ok) throw new Error(reason)
}
export function code(value) {
  check(typeof value === "string" && /^[1-9][0-9]{0,18}$/.test(value), "identifier")
  return value
}
export function day(value) {
  check(typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value, "date")
  return value
}
export const envelope = (name, content, version = "1.0") =>
  '<'+name+' xmlns="'+NS+'" Version="'+version+'">'+content+'</'+name+'>'

// Strict, bounded XML. Retain only fields used by this integration, never guest or card data.
const keep = new Set(("HotelCode HotelName ID Name MaxAdultOccupancy InvCode RatePlanCode RoomTypeCode " +
  "ResID_Type ResID_Value ResStatus CreateDateTime LastModifyDateTime Start End AmountAfterTax AmountBeforeTax " +
  "NumberOfGuests AgeQualifyingCode CurrencyCode NumberOfUnits MoreIndicator BookingLimit BookingLimitMessageType Status ChargeTypeCode").split(" "))
export function parse(xml, expected, hotel, request = false) {
  code(hotel)
  check(typeof xml === "string" && xml.length <= MAX_XML && !/<!DOCTYPE|<!ENTITY/i.test(xml))
  const p = sax.parser(true, {xmlns:true,strictEntities:true})
  let root, count=0
  const stack=[]
  p.onopentag = (tag) => {
    check(tag.uri === NS && stack.length < 40 && ++count <= 30000)
    const attrs=Object.create(null)
    for (const a of Object.values(tag.attributes)) {
      if (!a.uri && keep.has(a.local)) attrs[a.local]=a.value
    }
    if (attrs.HotelCode !== undefined) check(attrs.HotelCode === hotel, "foreign_hotel")
    const node={name:tag.local,attrs,children:[]}
    if (stack.length) stack.at(-1).children.push(node)
    else { check(!root && node.name===expected); root=node }
    stack.push(node)
  }
  p.onclosetag=()=>stack.pop()
  p.onerror=()=>{throw Error("xml")}
  p.write(xml).close()
  check(root && !stack.length)
  if (!request) {
    check(!find(root,"Errors").length && !find(root,"Error").length, "rejected")
    check(!find(root,"Warning").length, "partial")
    check(root.children.some(x=>x.name==="Success"),"unconfirmed")
  }
  return root
}
export function find(node, name) {
  return node.children.flatMap(x=>x.name===name ? [x] : find(x,name))
}
function one(node,name) {
  const matches=find(node,name)
  check(matches.length===1)
  return matches[0]
}
export function roomsFrom(xml,hotel) {
  const hotelNode=one(parse(xml,"OTA_HotelDescriptiveInfoRS",hotel),"HotelDescriptiveContent")
  check(hotelNode.attrs.HotelCode===hotel)
  const rooms=find(hotelNode,"GuestRoom").map(r=>({
    room:code(r.attrs.ID), name:(one(r,"TypeRoom").attrs.Name || r.attrs.ID).slice(0,120),
  }))
  check(new Set(rooms.map(x=>x.room)).size===rooms.length)
  return rooms
}
export function pairsFrom(xml,hotel,rooms) {
  const data=parse(xml,"OTA_HotelAvailGetRS",hotel)
  if(!find(data,"AvailStatusMessages").length){check(!find(data,"StatusApplicationControl").length);return []}
  const messages=one(data,"AvailStatusMessages")
  check(messages.attrs.HotelCode===hotel)
  return find(messages,"StatusApplicationControl").map(({attrs})=>{
    const room=code(attrs.InvCode)
    check(rooms.some(r=>r.room===room),"unknown_room")
    return {room,plan:code(attrs.RatePlanCode)}
  })
}
export function reservationsFrom(xml,hotel) {
  const root=parse(xml,"OTA_ResRetrieveRS",hotel)
  check(!["true","1"].includes(root.attrs.MoreIndicator), "pagination")
  return find(root,"HotelReservation").map(r=>{
    const keys=find(r,"HotelReservationID")
    const ids=keys.filter(x=>x.attrs.ResID_Type===(keys.some(k=>k.attrs.ResID_Type==="14")?"14":"24"))
    check(ids.length===1)
    const id=ids[0].attrs.ResID_Value
    check(typeof id==="string" && /^[a-zA-Z0-9._-]{1,90}$/.test(id))
    const status=r.attrs.ResStatus
    const time=r.attrs.LastModifyDateTime || (status==="Book" && r.attrs.CreateDateTime)
    check(["Book","Modify","Cancel"].includes(status) && typeof time==="string" && Number.isFinite(Date.parse(time)))
    const stays=find(r,"RoomStay").map(s=>{
      check(one(s,"BasicPropertyInfo").attrs.HotelCode===hotel,"foreign_hotel")
      const rate=one(s,"RoomRate").attrs, range=one(s,"TimeSpan").attrs
      check(rate.NumberOfUnits==="1" && day(range.Start)<day(range.End),"stay")
      return {room:code(rate.RoomTypeCode),plan:code(rate.RatePlanCode),arrival:range.Start,departure:range.End}
    })
    check(status==="Cancel" || stays.length>0)
    return {hotel,id,status,time,stays}
  })
}

// This is the complete network allowlist. Pulling a date window never acknowledges a reservation.
export function inquiries(hotel, start, end) {
  code(hotel)
  check(day(start)<=day(end))
  const dates='<DateRange Start="'+start+'" End="'+end+'"/>'
  const ref='<HotelRef HotelCode="'+hotel+'"/>'
  return [
    ["hotel-info/get",envelope("OTA_HotelDescriptiveInfoRQ",'<HotelDescriptiveInfos><HotelDescriptiveInfo HotelCode="'+hotel+'"/></HotelDescriptiveInfos>',"1.002")],
    ["availability/list",envelope("OTA_HotelAvailGetRQ","<HotelAvailRequests><HotelAvailRequest>"+ref+"</HotelAvailRequest></HotelAvailRequests>","1.000")],
    ["inventory/get",envelope("OTA_HotelInvCountRQ","<HotelInvCountRequests><HotelInvCountRequest>"+dates+ref+"</HotelInvCountRequest></HotelInvCountRequests>","1.002")],
    ["reservations/get",envelope("OTA_ReadRQ",'<ReadRequests><HotelReadRequest HotelCode="'+hotel+'"><SelectionCriteria SelectionType="All" DateType="LastUpdateDate" Start="'+start+'" End="'+end+'"/></HotelReadRequest></ReadRequests>')],
  ]
}

export function ratesQuery(hotel,plan,start,end) {
  check(day(start)<=day(end))
  return ["rate-plans/get",envelope("OTA_HotelRatePlanRQ",'<RatePlans><RatePlan><DateRange Start="'+start+'" End="'+end+'"/>'+
    '<RatePlanCandidates><RatePlanCandidate RatePlanCode="'+code(plan)+'"/></RatePlanCandidates>'+
    '<HotelRef HotelCode="'+code(hotel)+'"/></RatePlan></RatePlans>',"2")]
}

// Local preview only. Never convert currency or turn free inventory into published allotment.
export function closedPreview({hotel,room,plan,date,currency,amount,adults}) {
  check(Number.isInteger(adults) && adults>0 && adults<=100)
  check(Number.isFinite(amount) && amount>0 && amount<1e10 && /^[A-Z]{3}$/.test(currency))
  const scope=' Start="'+day(date)+'" End="'+date+'" InvCode="'+code(room)+'"'
  const rc=' RatePlanCode="'+code(plan)+'"'
  const hc=' HotelCode="'+code(hotel)+'"'
  return {
    availability:envelope("OTA_HotelAvailNotifRQ",'<AvailStatusMessages'+hc+'>'+
      '<AvailStatusMessage BookingLimit="0" BookingLimitMessageType="SetLimit"><StatusApplicationControl'+scope+'/></AvailStatusMessage>'+
      '<AvailStatusMessage><StatusApplicationControl'+scope+rc+'/><RestrictionStatus Status="Close"/></AvailStatusMessage></AvailStatusMessages>'),
    rates:envelope("OTA_HotelRatePlanNotifRQ",'<RatePlans'+hc+'><RatePlan ChargeTypeCode="19" CurrencyCode="'+currency+'"'+rc+'>'+
      '<Rates><Rate'+scope+'><BaseByGuestAmts><BaseByGuestAmt NumberOfGuests="'+adults+'" AgeQualifyingCode="10" AmountAfterTax="'+amount.toFixed(2)+'"/></BaseByGuestAmts></Rate></Rates></RatePlan></RatePlans>'),
  }
}
