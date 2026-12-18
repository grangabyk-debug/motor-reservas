import {runSync} from "./sync.mjs"

// Only short-lived, single-use tickets from the private staging scheduler are accepted.
Deno.serve(async (req:Request)=>{
  const reply=(status:number)=>new Response(null,{status})
  if(req.method!=="POST") return reply(405)
  const data=await req.json().catch(()=>null)
  if(typeof data?.ticket!=="string" || !/^[0-9a-f-]{36}$/.test(data.ticket)) return reply(403)
  const url=Deno.env.get("SUPABASE_URL")
  const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  const started=Date.now()
  async function rpc(name:string, args:object) {
    const r=await fetch(url+"/rest/v1/rpc/"+name,{
      method:"POST",redirect:"error",signal:AbortSignal.timeout(16000),
      headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json"},
      body:JSON.stringify(args)
    })
    if (!r.ok) throw Error("rpc_"+r.status)
    return r.json()
  }
  const job=await rpc("hl_worker_claim",{p_ticket:data.ticket}).catch(()=>null)
  if (!job?.lease || !job?.pid || !job?.property) return reply(403)
  const report:Record<string,unknown>={phase:"credentials"}
  try {
    const key=Deno.env.get("CHANNEX_INBOUND_STAGING_KEY")?.trim()
    if (!key) throw Error("credentials")
    async function request(path:string, body?:object) {
      if(Date.now()-started>38000) throw Error("timeout")
      const r=await fetch("https://staging.channex.io/api/v1/"+path,{
        method:body?"POST":"GET", redirect:"error",signal:AbortSignal.timeout(9000),
        headers:{"user-api-key":key!,"Content-Type":"application/json"},
        body:body?JSON.stringify(body):undefined
      })
      if (!r.ok) throw Error("http_"+r.status)
      const payload=await r.json()
      if(payload?.errors) throw Error("provider")
      return payload
    }
    await runSync(job,rpc,request,report)
  } catch(e) {
    const message=e instanceof Error ? e.message : ""
    report.error=/^(http_\d{3}|rpc_\d{3}|credentials|timeout|provider|channels|plan_count|mapping|ownership|plan|date_range|inventory|price|readback|size|warning|feed)$/.test(message)?message:"sync"
  }
  const done=await rpc("hl_worker_finish",{p_lease:job.lease,p_report:report}).catch(()=>false)
  return reply(done && !report.error ? 204 : 503)
})
