import {receiveCrs} from "./crs.mjs"

function check(value, reason) {
  if (!value) throw Error(reason)
}

export function validateMapping(property, inventory, plans, channels) {
  check(Array.isArray(channels.data) && channels.data.length===0 && Number(channels.meta?.total ?? 0)===0, "channels")
  const {rooms, currency}=inventory
  check(rooms?.length && plans.data?.length===rooms.length &&
    Number(plans.meta?.total ?? plans.data.length)===rooms.length, "plan_count")
  const seen=new Set(), mapped=new Set()
  for (const {room,plan,valid} of rooms) {
    check(valid && room && plan && !seen.has(room) && !mapped.has(plan), "mapping")
    seen.add(room)
    mapped.add(plan)
    const remote=plans.data.find(p=>p.id===plan)
    const a=remote?.attributes, links=remote?.relationships
    check((links?.property?.data?.id || a?.property_id)===property &&
      (links?.room_type?.data?.id || a?.room_type_id)===room, "ownership")
    check(a?.currency===currency && a?.sell_mode==="per_room" && a?.rate_mode==="manual","plan")
  }
}

export function buildChanges(property, inventory, restrictions, availability) {
  const locks=[], counts=[]
  let verified=0, missing=0
  function push(target, value, date) {
    const last=target.at(-1)
    if (last && Date.parse(last.date_to)+86400000===Date.parse(date) &&
        last.room_type_id===value.room_type_id && last.rate_plan_id===value.rate_plan_id &&
        last.rate===value.rate && last.availability===value.availability) last.date_to=date
    else target.push({property_id:property,...value,date_from:date,date_to:date})
  }
  for (const {room,plan,days} of inventory.rooms) {
    check(days?.length===1+(Date.parse(inventory.end)-Date.parse(inventory.start))/86400000, "date_range")
    for(const [idx,[date,price,qty]] of days.entries()) {
      check(Date.parse(date)===Date.parse(inventory.start)+idx*86400000 && Number.isSafeInteger(qty) && qty>=0,"inventory")
      check(price===null || (Number.isFinite(price) && price>=0), "price")
      const current=restrictions[plan]?.[date]
      const rate=price>0 ? price.toFixed(2) : null
      if(!rate) missing++
      const closed=current?.stop_sell===true
      if(!closed || (rate && Number(current?.rate)!==Number(rate))) {
        push(locks,{rate_plan_id:plan,stop_sell:true,...(rate ? {rate} : {})},date)
      } else verified++
      const units=rate ? qty : 0
      if (availability[room]?.[date]!==units)
        push(counts,{room_type_id:room,availability:units},date)
    }
  }
  return {locks, counts, verified, missing}
}

export async function runSync(job, rpc, request, report) {
  const {property,pid,lease}=job
  const query=extra=>new URLSearchParams({"filter[property_id]":property,...extra}).toString()
  const list=path=>request(path+"?"+query({"pagination[limit]":"100"}))
  report.phase="feed"
  const feed=await request("booking_revisions/feed?"+query({"order[inserted_at]":"asc","pagination[limit]":"100"}))
  check(Array.isArray(feed.data),"feed")
  report.received=0
  report.pending=0
  const failed=new Set()
  for (const row of feed.data) {
    const booking=row?.attributes?.booking_id
    if (failed.has(booking)) { report.pending++; continue }
    try {
      const n=await receiveCrs([row],property,e=>rpc("hl_import_crs_sandbox",{p_property:pid,e}),
        rev=>request("booking_revisions/"+encodeURIComponent(rev)+"/ack",{}))
      report.received+=n
      if (!n) report.pending++
    } catch {
      failed.add(booking)
      report.pending++
    }
  }
  report.phase="snapshot"
  const inventory=await rpc("hl_worker_inventory",{p_lease:lease})
  report.phase="mapping"
  const [plans, channels]=await Promise.all([list("rate_plans"),list("channels")])
  validateMapping(property,inventory,plans,channels)
  report.phase="compare"
  const dates={"filter[date][gte]":inventory.start,"filter[date][lte]":inventory.end}
  const [rates,units]=await Promise.all([
    request("restrictions?"+query({...dates,"filter[restrictions]":"rate,stop_sell"})),
    request("availability?"+query(dates))
  ])
  check(rates.data && units.data && !Array.isArray(rates.data) && !Array.isArray(units.data),"readback")
  const {locks,counts,verified,missing}=buildChanges(property,inventory,rates.data,units.data)
  Object.assign(report,{verified,missing,rateRanges:locks.length,unitRanges:counts.length})
  async function post(path,values) {
    check(values.length<=5000,"size")
    for(let offset=0;offset<values.length;offset+=1000) {
      const res=await request(path,{values:values.slice(offset,offset+1000)})
      check(res.data?.length && !res.meta?.warnings?.length,"warning")
    }
  }
  // ARI writes are queued. Wait for a fresh read of every stop_sell before sending stock.
  if (locks.length) {
    report.phase="restrictions"
    await post("restrictions",locks)
  } else if (counts.length) {
    report.phase="availability"
    await post("availability",counts)
  }
  report.phase=locks.length||counts.length ? "verifying" : "verified"
}
