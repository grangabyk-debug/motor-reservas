// Dates and review keys are derived only from the verified national reference.
import {officialDates,shiftDay,rateCoverage,OFFICIAL_CALENDAR_URL,TOURISM_CALENDAR_URL} from "./commercialCalendar.mjs"
import {rangeDates} from "./rateMatrixModel.mjs"
export const SPECIAL_NOTICE_DAYS=45
export const SPECIAL_REVIEW_FIELD="special_date_reviews"
const diff=(a,b)=>Math.round((Date.parse(a)-Date.parse(b))/86400000)
const weekend=d=>[0,6].includes(new Date(d+"T12:00:00Z").getUTCDay())
export function argentinaToday(date=new Date()){
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date)
 const get=key=>parts.find(p=>p.type===key)?.value
 return [get("year"),get("month"),get("day")].join("-")
}
export function officialSpecialEvents(today){
 const year=Number(String(today).slice(0,4))
 if(!Number.isInteger(year)||!rangeDates(today,today).length)return []
 const until=shiftDay(today,365),dates=[year-1,year,year+1,year+2].flatMap(officialDates).filter(d=>d.verified===true&&d.source==="official-reference")
 const map=new Map(dates.map(d=>[d.date,d])),off=d=>weekend(d)||map.has(d),seen=new Set(),events=[]
 for(const row of dates){
  if(seen.has(row.date))continue
  let from=row.date,to=row.date
  while(off(shiftDay(from,-1)))from=shiftDay(from,-1)
  while(off(shiftDay(to,1)))to=shiftDay(to,1)
  const holidays=rangeDates(from,to).map(day=>map.get(day)).filter(Boolean)
  holidays.forEach(d=>seen.add(d.date))
  const names=[...new Set(holidays.map(d=>d.name))]
  const easter=names.some(n=>n==="Viernes Santo")
  const name=easter?["Semana Santa",...names.filter(n=>!["Jueves Santo","Viernes Santo"].includes(n))].join(" · "):names.join(" · ")
  // Suggested lodging nights are distinct from the observed holiday dates.
  // Include the eve; exclude the final return-day night in a multi-day break.
  const nightFrom=shiftDay(from,-1),nightTo=from===to?to:shiftDay(to,-1)
  if(nightTo<today||nightFrom>until)continue
  const longWeekend=diff(to,from)>=2&&rangeDates(from,to).some(weekend)
  events.push({key:holidays.map(d=>d.date).join("_"),name,from,to,nightFrom,nightTo,holidays,daysUntil:Math.max(0,diff(from,today)),longWeekend,sourceUrl:holidays.every(d=>d.date.startsWith("2027"))?TOURISM_CALENDAR_URL:OFFICIAL_CALENDAR_URL})
 }
 return events.sort((a,b)=>a.from.localeCompare(b.from))
}
export function reviewNights(event,today){return rangeDates(event.nightFrom<today?today:event.nightFrom,event.nightTo)}
export function recordedReview(event,settings){
 const row=settings?.[SPECIAL_REVIEW_FIELD]?.[event.key]
 return Boolean(row&&row.from===event.nightFrom&&row.to===event.nightTo&&typeof row.reviewed_at==="string")
}
export function eventReviewState(event,today,settings,snapshot){
 const recorded=recordedReview(event,settings)
 if(!snapshot)return {reviewed:recorded,known:false,missing:0}
 const nights=reviewNights(event,today)
 const coverage=rateCoverage(snapshot.rooms||[],nights,snapshot.rates||[])
 return {reviewed:recorded&&coverage.complete,known:coverage.total>0,missing:coverage.missing,coverage}
}
export function upcomingSpecialReviews(events,today,settings,snapshot){
 return events.filter(event=>event.daysUntil<=SPECIAL_NOTICE_DAYS&&event.nightTo>=today).map(event=>({...event,review:eventReviewState(event,today,settings,snapshot)})).filter(event=>!event.review.reviewed&&(!snapshot||event.review.known))
}
export function withSpecialReview(settings,event,reviewed,at){
 const existing=settings?.[SPECIAL_REVIEW_FIELD],reviews=existing&&typeof existing==="object"&&!Array.isArray(existing)?{...existing}:{}
 if(reviewed)reviews[event.key]={from:event.nightFrom,to:event.nightTo,reviewed_at:at}
 else delete reviews[event.key]
 return {...settings,[SPECIAL_REVIEW_FIELD]:reviews}
}
