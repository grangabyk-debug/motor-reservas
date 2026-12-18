import { check, day, find, envelope, closedPreview, parse, reservationsFrom, pairsFrom, roomsFrom } from "./despegarXml.mjs"

export function offset(date,n){
  return new Date(Date.parse(day(date))+n*86400000).toISOString().slice(0,10)
}

// Deliberately separate from all remote connections. These labels live for one request.
function sampleEvent({hotel,room,plan,start},status,revision) {
  const arrival=day(start), departure=offset(start,status==="Book"?2:1)
  const stay=status==="Cancel"?"":'<RoomStays><RoomStay><RoomRates><RoomRate RoomTypeCode="'+room+'" RatePlanCode="'+plan+
    '" NumberOfUnits="1"/></RoomRates><TimeSpan Start="'+arrival+'" End="'+departure+'"/><BasicPropertyInfo HotelCode="'+hotel+'"/></RoomStay></RoomStays>'
  return envelope("OTA_ResRetrieveRS",'<Success/><ReservationsList><HotelReservation ResStatus="'+status+'" LastModifyDateTime="'+arrival+'T00:00:0'+revision+'.000Z"'+
    (status==="Book"?' CreateDateTime="'+arrival+'T00:00:01.000Z"':'')+'><ResGlobalInfo><HotelReservationIDs><HotelReservationID ResID_Type="14" ResID_Value="1"/></HotelReservationIDs></ResGlobalInfo>'+
    stay+'</HotelReservation></ReservationsList>',"v1")
}

// Replay a single-room reservation in memory. No production inbox, notifications, or ACK.
export function replay(events,link,days) {
  const records=new Map(), seen=new Map(), trace=[]
  for (const e of events) {
    check(e.hotel===link.hotel && e.id && Number.isFinite(Date.parse(e.time)))
    const key=JSON.stringify([link.hotel,e.id,e.time])
    if (seen.has(key)) {check(seen.get(key)===JSON.stringify(e),"conflict");continue}
    const before=records.get(e.id)
    check(before ? before.status!=="Cancel" && e.status!=="Book" && Date.parse(e.time)>Date.parse(before.time) : e.status==="Book","sequence")
    check(["Book","Modify","Cancel"].includes(e.status))
    const nights=[]
    if(e.status!=="Cancel"){
      const stay=e.stays[0]
      check(e.stays.length===1 && stay.room===link.room && stay.plan===link.plan,"mapping")
      for(let d=stay.arrival;d<stay.departure;d=offset(d,1)){
        check(days.some(x=>x.stay_date===d),"range")
        nights.push(d)
      }
      check(nights.length>0)
    }
    records.set(e.id,{status:e.status,time:e.time,nights})
    seen.set(key,JSON.stringify(e))
    const left=days.map(d=>d.available-[...records.values()].filter(x=>x.nights.includes(d.stay_date)).length)
    check(left.every(n=>n>=0),"capacity")
    trace.push({status:e.status,left})
  }
  return {count:records.size, revisions:seen.size, duplicates:events.length-seen.size, trace}
}

export function runTrial(types, snapshot, start, currency) {
  check(Array.isArray(types) && Array.isArray(snapshot) && /^[A-Z]{3}$/.test(currency),"inventory")
  const results=[]
  for(const [index,type] of types.entries()){
    const name=type.name
    const rows=snapshot.filter(x=>x.room_type===name).sort((a,b)=>a.stay_date.localeCompare(b.stay_date))
    if(!name || types.filter(t=>t.name===name).length!==1 || rows.length!==2 ||
       !rows.every((x,i)=>x.stay_date===offset(start,i) && Number.isInteger(x.available) && x.available>=0)){
      results.push({name,issue:"Revisá el inventario de la categoría."});continue
    }
    const adults=Number(type.adults||type.capacity)
    if(!Number.isInteger(adults) || adults<1 || adults>100 || rows.some(r=>!Number.isFinite(Number(r.base_price)) || Number(r.base_price)<=0)){
      results.push({name,issue:"Falta una ocupación o tarifa positiva."});continue
    }
    const hotel="1",room=String(index+1),plan="1"
    const info=envelope("OTA_HotelDescriptiveInfoRS",'<Success/><HotelDescriptiveContents><HotelDescriptiveContent HotelCode="'+hotel+
      '"><FacilityInfo><GuestRooms><GuestRoom ID="'+room+'"><TypeRoom Name="QA"/></GuestRoom></GuestRooms></FacilityInfo></HotelDescriptiveContent></HotelDescriptiveContents>')
    const links=envelope("OTA_HotelAvailGetRS",'<Success/><AvailStatusMessages HotelCode="'+hotel+'"><AvailStatusMessage><StatusApplicationControl InvCode="'+room+
      '" RatePlanCode="'+plan+'"/></AvailStatusMessage></AvailStatusMessages>')
    const link={hotel,start,...pairsFrom(links,hotel,roomsFrom(info,hotel))[0]}
    for(const row of rows){
      const amount=Number(row.base_price)
      const probe=closedPreview({...link,date:row.stay_date,currency,amount,adults})
      const availability=parse(probe.availability,"OTA_HotelAvailNotifRQ",hotel,true)
      const prices=parse(probe.rates,"OTA_HotelRatePlanNotifRQ",hotel,true)
      const [capacity, restriction]=find(availability,"AvailStatusMessage")
      check(capacity.attrs.BookingLimit==="0" && find(restriction,"RestrictionStatus")[0].attrs.Status==="Close","sale")
      check(find(prices,"BaseByGuestAmt")[0].attrs.AmountAfterTax===amount.toFixed(2) &&
        find(prices,"RatePlan")[0].attrs.CurrencyCode===currency,"rate")
    }
    if(rows.some(r=>r.available<1)){
      results.push({name,issue:"Sin cupo para simular dos noches."});continue
    }
    const changes=["Book","Modify","Cancel"].map((s,i)=>reservationsFrom(sampleEvent(link,s,i+1),hotel)[0])
    const report=replay([changes[0],changes[0],changes[1],changes[2]],link,rows)
    const [a,b]=rows.map(r=>r.available)
    check(report.count===1 && report.revisions===3 && report.duplicates===1 &&
      JSON.stringify(report.trace.map(x=>x.left))===JSON.stringify([[a-1,b-1],[a-1,b],[a,b]]),"restore")
    results.push({name,rate:Number(rows[0].base_price),capacity:a,restored:report.trace.at(-1).left[0],revisions:report.revisions,duplicates:report.duplicates})
  }
  return {start,end:offset(start,2),currency,results}
}
