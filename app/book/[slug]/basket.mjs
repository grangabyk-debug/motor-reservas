import {bookingBedPayload} from "../../../lib/bookingBeds.mjs"
import {bookingQuotePayload} from "../../../lib/publicBookingValidation.mjs"

export const sumMoney=(cart,field="total")=>cart.reduce((a,line)=>a+Math.round(Number(line[field])*100),0)/100
export const people=cart=>cart.reduce((a,line)=>a+line.guests,0)
export function canAdd(cart,room,engine){
 if(room.unit_id&&cart.some(x=>x.unit_id===room.unit_id))return false
 const type=cart.filter(item=>item.type===room.type)
 const same=type.filter(item=>item.key===room.key)
 const limit=Number(engine.room_type_rules?.[room.type]?.public_limit||10)
 return cart.length<10&&type.length<limit&&same.length<Number(room.available_count||1)
}
export function bookingLines(cart,currency){
 return cart.map(o=>({...bookingBedPayload(o),...bookingQuotePayload(o,currency),guests:o.guests,children:o.children,...(Array.isArray(o.childAges)?{child_ages_months:o.childAges}:{}),
 room_type:o.type,unit_id:o.unit_id||"",rate_plan_id:o.rate_plan_id||"",expected_plan_policy:o.cancellation_policy||null}))
}
