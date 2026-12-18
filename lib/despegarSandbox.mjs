import { MAX_XML, check, code, find, inquiries, pairsFrom, parse, ratesQuery, reservationsFrom, roomsFrom } from "./despegarXml.mjs"

export const isStaging = env => env.VERCEL_ENV === "preview" && env.VERCEL_GIT_COMMIT_REF === "staging"

// Only server configuration can select the environment, hotel or credentials.
// Require an explicit development endpoint supplied by the connectivity team.
function endpoint(value) {
  const url = new URL(value)
  check(url.protocol === "https:" && !url.port && !url.username && !url.password && !url.search && !url.hash &&
    /^(?:[a-z0-9-]+\.)+despegar\.com$/.test(url.hostname) &&
    /^(?:\/[a-z0-9_-]+)*\/v1\/hotels\/$/.test(url.pathname) &&
    /(?:^|[./-])(?:sandbox|stub|dev)(?:[./-]|$)/.test(url.hostname+url.pathname), "endpoint")
  return url.href
}
export function connection(env, propertyId) {
  if (!isStaging(env) || !env.DESPEGAR_SANDBOX_PROPERTIES || !env.DESPEGAR_SANDBOX_API_KEY || !env.DESPEGAR_SANDBOX_URL) return null
  try {
    const entries = JSON.parse(env.DESPEGAR_SANDBOX_PROPERTIES)
    if (!Object.hasOwn(entries,propertyId)) return null
    const {hotel, username, password} = entries[propertyId]
    const key=env.DESPEGAR_SANDBOX_API_KEY
    for(const v of [key,username,password]) check(typeof v==="string" && /^[\x21-\x7e]{1,256}$/.test(v) && !/["\\]/.test(v))
    check(Object.values(entries).filter(row=>String(row.hotel)===hotel).length===1)
    return { hotel:code(hotel), base:endpoint(env.DESPEGAR_SANDBOX_URL),
      authorization:'Channel-User api-key="'+key+'", username="'+username+'", password="'+password+'", hotel='+hotel }
  } catch { return null }
}
async function readXml(response) {
  check(response.ok && response.body && !response.redirected && Number(response.headers.get("content-length")||0)<=MAX_XML,"remote")
  const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true})
  let data="", bytes=0
  try {
    for (;;) {
      const next=await reader.read()
      if(next.done) break
      bytes+=next.value.byteLength
      check(bytes<=MAX_XML,"size")
      data+=decoder.decode(next.value,{stream:true})
    }
    return data+decoder.decode()
  } finally { await reader.cancel().catch(()=>{}) }
}

export async function readSandbox(env, propertyId, start, end, transport=fetch) {
  const config=connection(env,propertyId)
  check(config,"credentials")
  const {hotel,base,authorization}=config
  const send=async ([path,body])=>readXml(await transport(base+path,{
    method:"POST", redirect:"error", cache:"no-store", signal:AbortSignal.timeout(5000),
    headers:{ Authorization:authorization, "Content-Type":"application/xml", Accept:"application/xml" }, body,
  }))
  const [info, list, available, pull]=inquiries(hotel,start,end)
  const rooms=roomsFrom(await send(info),hotel)
  const pairs=pairsFrom(await send(list),hotel,rooms)
  const inventory=parse(await send(available),"OTA_HotelInvCountRS",hotel)
  const entries=find(inventory,"Inventory")
  check(!entries.length || find(inventory,"Inventories").some(x=>x.attrs.HotelCode===hotel))
  let rates=0
  if(pairs.length){
    const plan=pairs[0].plan
    const sample=parse(await send(ratesQuery(hotel,plan,start,end)),"OTA_HotelRatePlanRS",hotel)
    check(find(sample,"RatePlan").every(p=>p.attrs.RatePlanCode===plan),"plan")
    rates=find(sample,"BaseByGuestAmt").length
    check(!rates || find(sample,"RatePlans").some(x=>x.attrs.HotelCode===hotel))
  }
  const bookings=reservationsFrom(await send(pull),hotel)
  // Return an operational summary only. No reservation, payment or credential fields.
  return {
    rooms:rooms.map(({room,name})=>({name, plans:pairs.filter(p=>p.room===room).length})),
    inventory:entries.length, rates, reservations:bookings.length,
  }
}
