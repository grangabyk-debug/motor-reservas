import{createHmac,timingSafeEqual}from"node:crypto"
const types=new Set(["payment","subscription_preapproval","subscription_authorized_payment","subscription_preapproval_plan"])
const validId=v=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,128}$/.test(v)
const json=(body,status)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}})
export function verifyProbeSignature({secret,signature,requestId,id,now=Date.now()}){
 if(typeof secret!=="string"||!secret||typeof signature!=="string"||signature.length>512||!validId(requestId)||!validId(id))return false
 const fields=new Map()
 for(const part of signature.split(",")){const [key,value,...rest]=part.trim().split("=");if(rest.length||!value||fields.has(key))return false;fields.set(key,value.trim())}
 const ts=fields.get("ts"),v1=fields.get("v1")
 if(!/^\d{10}(?:\d{3})?$/.test(ts||"")||!(/^[a-f0-9]{64}$/i.test(v1||"")))return false
 const ms=Number(ts)*(ts.length===10?1000:1)
 if(!Number.isFinite(now)||Math.abs(now-ms)>10*60*1000)return false
 const manifest="id:"+id.toLowerCase()+";request-id:"+requestId+";ts:"+ts+";"
 const expected=createHmac("sha256",secret).update(manifest).digest()
 return timingSafeEqual(expected,Buffer.from(v1,"hex"))
}
async function boundedJson(request){
 const reader=request.body?.getReader();if(!reader)throw Error("empty")
 const parts=[];let size=0
 try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>16384){await reader.cancel();throw Error("too large")}parts.push(Buffer.from(value))}return JSON.parse(Buffer.concat(parts).toString("utf8"))}finally{reader.releaseLock()}
}
// Transport probe only. No provider API, database, or financial side effects.
export async function handleWebhookProbe(request,{secret,now=Date.now(),onAccepted=()=>{}}={}){
 if(!secret)return json({error:"test_receiver_unavailable"},503)
 const url=new URL(request.url),ids=url.searchParams.getAll("data.id")
 const id=ids.length===1?ids[0]:null
 if(!verifyProbeSignature({secret,signature:request.headers.get("x-signature"),requestId:request.headers.get("x-request-id"),id,now}))return json({error:"invalid_signature"},401)
 let body;try{body=await boundedJson(request)}catch{return json({error:"invalid_payload"},400)}
 if(!body||!types.has(body.type)||!validId(String(body.data?.id??""))||String(body.data.id).toLowerCase()!==id.toLowerCase())return json({error:"invalid_event"},400)
 // A provider simulator may use synthetic payloads, even live_mode=true.
 // Never interpret a transport acknowledgement as proof of payment.
 onAccepted(body.type)
 return json({received:true,mode:"diagnostic_only",reconciled:false},200)
}
