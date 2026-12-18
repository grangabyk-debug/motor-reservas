import {receiveCrs,simulatedSource} from "./crs.mjs"
import {normalizeOta} from "./ota.mjs"

function check(value, reason) {
  if (!value) throw Error(reason)
}

const complete=list=>Array.isArray(list.data) && Number(list.meta?.total ?? list.data.length)===list.data.length

function checkClosed(property,channels) {
  check(complete(channels) && channels.data.every(({id,attributes:a})=>
    id && a?.is_active===false && Array.isArray(a.properties) &&
    a.properties.length===1 && a.properties[0]===property), "channels")
}

export function validateMapping(property, inventory, plans, channels) {
  checkClosed(property,channels)
  const {rooms, currency, sandbox=[]}=inventory
  check(rooms?.length && Array.isArray(sandbox) && complete(plans) &&
    plans.data.length>=rooms.length+sandbox.length, "plan_count")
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
  // Foreign-currency test plans are isolated from every ARI write.
  for(const extra of sandbox) {
    const candidate=plans.data.find(p=>p.id===extra.plan)
    const a=candidate?.attributes, rel=candidate?.relationships
    check(extra.plan && !mapped.has(extra.plan) && seen.has(extra.room) &&
      rel?.property?.data?.id===property && rel?.room_type?.data?.id===extra.room &&
      a?.currency===extra.currency && a.currency!==currency && a.sell_mode==="per_room" &&
      a.rate_mode==="manual" && Array.isArray(a.stop_sell) && a.stop_sell.length===7 &&
      a.stop_sell.every(x=>x===true) && a.options?.some(o=>o.is_primary===true &&
        Number(o.occupancy)===extra.occupancy), "plan")
    mapped.add(extra.plan)
  }
  // Channex creates derived plans for individual channel links. Only allow
  // children of the verified sandbox plans, scoped to the same room and channel.
  const protectedPlans=sandbox.map(x=>x.plan)
  for(const {id,attributes:a,relationships:rel} of plans.data) {
    if(mapped.has(id)) continue
    const parent=[...sandbox,...rooms.map(r=>({...r,currency}))].find(x=>x.plan===rel?.parent_rate_plan?.data?.id)
    const owner=channels.data.find(c=>c.id===rel?.channel?.data?.id)
    check(id && parent && owner && rel.property?.data?.id===property &&
      rel.room_type?.data?.id===parent.room && a?.currency===parent.currency &&
      a.rate_mode==="derived" && a.inherit_rate===true && a.inherit_stop_sell===true &&
      owner.attributes.rate_plans?.some(m=>m.rate_plan_id===parent.plan), "plan")
    mapped.add(id)
    if(parent.currency!==currency) protectedPlans.push(id)
  }
  check(plans.data.length===mapped.size, "plan_count")
  return protectedPlans
}

export function buildChanges(property, inventory, restrictions, availability) {
  const locks=[], counts=[]
  let verified=0, missing=0
  function push(target, value, date) {
    const last=target.at(-1)
    if (last && Date.parse(last.date_to)+86400000===Date.parse(date) &&
        last.room_type_id===value.room_type_id && last.rate_plan_id===value.rate_plan_id &&
        Object.entries(value).every(([key,v])=>last[key]===v) && Object.keys(last).length===Object.keys(value).length+3) last.date_to=date
    else target.push({property_id:property,...value,date_from:date,date_to:date})
  }
  for (const {room,plan,days} of inventory.rooms) {
    check(days?.length===1+(Date.parse(inventory.end)-Date.parse(inventory.start))/86400000, "date_range")
    for(const [idx,[date,price,qty,min,max,cta,ctd]] of days.entries()) {
      check(Date.parse(date)===Date.parse(inventory.start)+idx*86400000 && Number.isSafeInteger(qty) && qty>=0,"inventory")
      check(price===null || (Number.isFinite(price) && price>=0), "price")
      const current=restrictions[plan]?.[date]
      const rate=price>0 ? price.toFixed(2) : null
      if(!rate) missing++
      const closed=current?.stop_sell===true
      const change={rate_plan_id:plan,stop_sell:true}
      if (rate && Number(current?.rate)!==Number(rate)) change.rate=rate
      if(min!=null) {
        check(Number.isInteger(min) && min>0 && Number.isInteger(max) && max>=0 &&
          typeof cta==="boolean" && typeof ctd==="boolean","inventory")
        const rules={min_stay_through:min,max_stay:max,closed_to_arrival:cta,closed_to_departure:ctd}
        for(const [key,value] of Object.entries(rules)) {
          if(current?.[key]!==value) change[key]=value
        }
      }
      if(!closed || Object.keys(change).length>2) push(locks,change,date)
      else verified++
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
  async function list(path) {
    const data=[]
    for(let page=1;page<=20;page++) {
      const result=await request(path+"?"+query({"pagination[limit]":"100","pagination[page]":String(page)}))
      check(Array.isArray(result.data),"size")
      data.push(...result.data)
      if(data.length===Number(result.meta?.total??data.length)) {
        check(new Set(data.map(row=>row.id)).size===data.length,"size")
        return {data}
      }
      check(result.data.length>0,"size")
    }
    throw Error("size")
  }
  report.phase="feed"
  // Fetch before acknowledging: acknowledged items disappear and shift the pages.
  const feed=[]
  for (let page=1;page<=4;page++) {
    const res=await request("booking_revisions/feed?"+query({"order[inserted_at]":"asc",
      "pagination[limit]":"100","pagination[page]":String(page)}))
    check(Array.isArray(res.data),"feed")
    feed.push(...res.data)
    report.backlog=Math.max(0,Number(res.meta?.total??feed.length)-feed.length)
    if(!report.backlog || !res.data.length) break
  }
  const batch=job.queue ? await rpc("hl_worker_batch",{p_lease:lease}) : {scan:true}
  check(batch && typeof batch.scan==="boolean","ownership")
  if (!feed.length && !batch.scan && !report.backlog) {
    Object.assign(report,batch.previous,{received:0,pending:0,phase:"verified",idle:true})
    return
  }
  if (batch.generation) report.generation=batch.generation
  const channels=await list("channels")
  checkClosed(property,channels)
  const plans=await list("rate_plans")
  report.received=0
  report.pending=report.backlog
  const failed=new Set(),seen=new Set()
  for (const row of feed) {
    if(seen.has(row.id)) continue
    seen.add(row.id)
    const a=row?.attributes, booking=a?.booking_id
    if (failed.has(booking) || report.received>=8) { report.pending++; continue }
    const ack=rev=>request("booking_revisions/"+encodeURIComponent(rev)+"/ack",{})
    try {
      let n=0
      if (a?.property_id===property) {
        const offline=!a.channel_id && !row.relationships?.channel?.data && /^OFL-/.test(a.unique_id)
        const trial=simulatedSource(row)
        if (offline || trial) {
          n=await receiveCrs([row],property,e=>rpc("hl_import_crs_sandbox",{p_property:pid,e}),ack,Boolean(trial))
        } else {
          const e=normalizeOta(row,property,channels.data,plans.data)
          if(e){
            const result=await rpc("hl_worker_import",{p_lease:lease,e})
            check(result?.id,"storage")
            await ack(e.revision)
            n=1
          }
        }
      }
      if (!n) { failed.add(booking);report.pending++ }
      report.received+=n
    } catch(error) {
      if (error?.message==="http_429" || error?.message==="timeout") throw error
      failed.add(booking)
      report.pending++
    }
  }
  // Booking writes enqueue their own generation. Capture it before the new
  // snapshot, never after, so a concurrent PMS edit cannot be lost.
  if(job.queue && report.received) {
    const updated=await rpc("hl_worker_batch",{p_lease:lease})
    check(updated,"ownership")
    report.generation=updated.generation
  }
  report.phase="snapshot"
  const inventory=await rpc("hl_worker_inventory",{p_lease:lease})
  report.phase="mapping"
  report.planCounts={base:inventory.rooms?.length,closed:inventory.sandbox?.length,
    remote:plans.data?.length,total:plans.meta?.total,unique:Array.isArray(plans.data)?new Set(plans.data.map(x=>x.id)).size:0}
  const protectedPlans=validateMapping(property,inventory,plans,channels)
  report.phase="compare"
  const dates={"filter[date][gte]":inventory.start,"filter[date][lte]":inventory.end}
  const [rates,units]=await Promise.all([
    request("restrictions?"+query({...dates,"filter[restrictions]":"rate,stop_sell,min_stay_through,max_stay,closed_to_arrival,closed_to_departure"})),
    request("availability?"+query(dates))
  ])
  check(rates.data && units.data && !Array.isArray(rates.data) && !Array.isArray(units.data),"readback")
  for (const id of protectedPlans) {
    for(const [date] of inventory.rooms[0].days || []) {
      const day=rates.data[id]?.[date]
      check(day?.stop_sell===true && day.rate!=null && Number(day.rate)===0,"plan")
    }
  }
  report.closedPlans=protectedPlans.length
  const {locks,counts,verified,missing}=buildChanges(property,inventory,rates.data,units.data)
  Object.assign(report,{verified,missing,rateRanges:locks.length,unitRanges:counts.length})
  async function post(path,values) {
    // Continue from the provider's fresh state next minute for very large calendars.
    checkClosed(property,await list("channels"))
    if(job.queue) check(await rpc("hl_worker_batch",{p_lease:lease}),"ownership")
    for(let offset=0;offset<Math.min(values.length,5000);offset+=1000) {
      const res=await request(path,{values:values.slice(offset,offset+1000)})
      for (const task of res.data||[]) {
        if(task.type==="task" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(task.id))
          (report.tasks??=[]).push({id:task.id,operation:path})
      }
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
