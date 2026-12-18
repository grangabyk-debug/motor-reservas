import { requirePropertyRole, channexRequest, channexBaseUrl, channelFailure } from "../../../../../lib/channexServer"
import { runSync } from "../../../../../supabase/functions/hl-channel-sync-staging/sync.mjs"

export const maxDuration = 60
export async function POST(request) {
  if (process.env.VERCEL_ENV !== "preview" || process.env.VERCEL_GIT_COMMIT_REF !== "staging" ||
      channexBaseUrl() !== "https://staging.channex.io")
    return Response.json({error:"Prueba restringida a staging."},{status:403})
  try {
    const {property_id:pid}=await request.json()
    const {db}=await requirePropertyRole(request,pid)
    async function rpc(name,args) {
      const {data,error}=await db.rpc(name,args)
      if(error) throw Error("storage")
      return data
    }
    const job=await rpc("hl_preview_worker",{p_property:pid})
    if(!job) return Response.json({running:false})
    // One-time, staging-only initialization. This RPC expires and cannot replace a credential.
    const key=process.env.CHANNEX_API_KEY?.trim()
    if (key) await rpc("hl_seed_staging_channel_vault",{p_lease:job.lease,p_value:key}).catch(()=>null)
    const report={runner:"preview"}
    try {
      await runSync(job,rpc,(path,body)=>channexRequest("/api/v1/"+path,body?{method:"POST",body}:{}),report)
    } catch(e) {
      report.error=/^(storage|channels|plan_count|mapping|ownership|plan|date_range|inventory|price|readback|size|warning|feed)$/.test(e.message)
        ? e.message : "sync"
    }
    const done=await rpc("hl_worker_finish",{p_lease:job.lease,p_report:report})
    return Response.json({done})
  } catch(e) { return channelFailure(e) }
}
