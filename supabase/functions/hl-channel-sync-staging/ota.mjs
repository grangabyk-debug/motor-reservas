// Never send raw Channex responses (notably guarantee, notes or raw_message) to storage.
const adapters = {
  BDC:"BookingCom", ABB:"Airbnb", EXP:"Expedia", AGO:"Agoda", CTP:"CTrip",
  HWL:"Hostelworld", WEB:"WebBeds", HOP:"Hopper", TRK:"Traveloka", HPC:"Hipcamp", GHA:"GoogleHotelARI"
}
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
const clean=(s,n)=>typeof s==="string" ? s.trim().slice(0,n) : ""
const cents=value=>Math.round(Number(value)*100)
function requireValue(test){if(!test)throw Error("invalid_booking")}
const validDate=s=>/^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().startsWith(s)
const name=s=>String(s||"").replace(/[.\s]/g,"").toLowerCase()

export function normalizeOta(row,property,channels,plans) {
  const a=row?.attributes
  if(!property || a?.property_id!==property) return null
  const code=String(a.unique_id||"").split("-")[0]
  if(!Object.hasOwn(adapters,code) || !/^[A-Z]{3}-[\w.:-]{1,100}$/.test(a.unique_id)) return null
  const rel=row.relationships?.channel?.data?.id
  if(rel && a.channel_id && rel!==a.channel_id) return null
  const channel=rel || a.channel_id
  // Some feed revisions only include the OTA name and unique_id. Never
  // guess between two links or promote a labelled Booking CRS trial.
  if(!channel && (name(a.ota_name)!==name(adapters[code]) || /^HLQA-/.test(a.notes||""))) return null
  const links=channels.filter(({id,attributes:c})=>uuid.test(id) && (!channel || id===channel) &&
    c?.is_active===false && c.properties?.length===1 && c.properties[0]===property &&
    (c.channel===code || name(c.channel)===name(adapters[code])))
  if(links.length!==1) return null
  const link=links[0]
  requireValue(uuid.test(row.id) && uuid.test(a.booking_id) && (!a.id || a.id===row.id) &&
    Number.isFinite(Date.parse(a.inserted_at)) && ["new","modified","cancelled"].includes(a.status))
  const event={property,channel:link.id,source:code,code:a.unique_id,booking:a.booking_id,
    revision:row.id,status:a.status,time:a.inserted_at}
  if(a.status==="cancelled") return event
  requireValue(Array.isArray(a.rooms) && a.rooms.length>0 && a.rooms.length<=100 &&
    /^[A-Z]{3}$/.test(a.currency) && Number.isSafeInteger(cents(a.amount)) && cents(a.amount)>0)
  const customer=a.customer || {}
  const rooms=a.rooms.map(r=>{
    const arrival=r.checkin_date || a.arrival_date,departure=r.checkout_date || a.departure_date
    const nights=(Date.parse(departure)-Date.parse(arrival))/86400000
    const adults=Number(r.occupancy?.adults),children=Number(r.occupancy?.children??0),infants=Number(r.occupancy?.infants??0)
    requireValue(validDate(arrival)&&validDate(departure)&&nights>=1&&nights<=500 &&
      [adults,children,infants].every(x=>Number.isSafeInteger(x)&&x>=0)&&adults+children>=1)
    const plan=plans.find(p=>p.id===r.rate_plan_id)
    const parent=plan?.relationships?.parent_rate_plan?.data?.id
    const key=parent || r.rate_plan_id
    requireValue(plan && (plan.relationships?.property?.data?.id || plan.attributes?.property_id)===property &&
      (plan.relationships?.room_type?.data?.id || plan.attributes?.room_type_id)===r.room_type_id &&
      (!parent || plan.relationships?.channel?.data?.id===link.id) &&
      link.attributes.rate_plans?.some(m=>m.rate_plan_id===key || m.rate_plan_id===plan.id))
    const days=Object.entries(r.days||{})
    requireValue(days.length===nights && days.every(([day,price])=>validDate(day)&&day>=arrival&&day<departure &&
      price!=null && Number.isSafeInteger(cents(price)) && cents(price)>=0))
    const amount=days.reduce((sum,[,price])=>sum+cents(price),0)/100
    return {room:r.room_type_id,plan:key,arrival,departure,adults,children,infants,amount,
      nights:Object.fromEntries(days.map(([day,price])=>[day,Number(price)]))}
  })
  const commission=Number(a.ota_commission||0)
  requireValue(Number.isFinite(commission) && commission>=0)
  return {...event,rooms,amount:cents(a.amount)/100,currency:a.currency,commission,
    collect:["ota","property"].includes(a.payment_collect)?a.payment_collect:null,
    hasExtras:Boolean(a.services?.length || a.deposits?.length || a.rooms.some(r=>r.services?.length || r.taxes?.length)),
    guest:[clean(customer.name,60),clean(customer.surname,60)].filter(Boolean).join(" ")||"Huésped OTA",
    mail:clean(customer.mail,254),phone:clean(customer.phone,40)}
}
