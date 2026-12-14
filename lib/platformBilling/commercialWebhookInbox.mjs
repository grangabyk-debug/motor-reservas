import {createHash} from "node:crypto";
import {verifyProbeSignature} from "./webhookProbe.mjs";
const topics=new Set(["subscription_preapproval","subscription_authorized_payment","payment"]);
const validId=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const json=(body,status)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
async function readBody(req){
 const reader=req.body?.getReader();if(!reader)throw Error("empty");
 const parts=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>16384){await reader.cancel();throw Error("too_large")}parts.push(Buffer.from(value))}return JSON.parse(Buffer.concat(parts).toString("utf8"))}finally{reader.releaseLock()}
}
// Only persist an authenticated resource hint. No payment or access change from a notification body.
export async function receiveCommercialEvent(req,{secret,enabled,record,applicationId,now=Date.now()}){
 if(enabled!==true||!secret)return json({error:"receiver_disabled"},503);
 const ids=new URL(req.url).searchParams.getAll("data.id"),id=ids.length===1?ids[0]:null,requestId=req.headers.get("x-request-id");
 if(!verifyProbeSignature({secret,signature:req.headers.get("x-signature"),requestId,id,now}))return json({error:"invalid_signature"},401);
 let b;try{b=await readBody(req)}catch{return json({error:"invalid_payload"},400)}
 if(!topics.has(b?.type)||!validId(String(b?.data?.id??""))||String(b.data.id).toLowerCase()!==id.toLowerCase()|| (b.live_mode!==true && !(b.live_mode===undefined && b.type.startsWith("subscription_") && applicationId && String(b.application_id)===applicationId)))
  return json({error:"invalid_event"},400);
 if(applicationId&&b.application_id!=null&&String(b.application_id)!==applicationId)return json({error:"invalid_application"},400);
 // Some signed subscription notifications omit live_mode (including the official simulator).
 // Accept only a resource hint for the configured application; never infer payment or authorization.
 const resourceId=id.toLowerCase();
 if(b.type!=="subscription_preapproval"&&!/^\d{1,20}$/.test(resourceId))return json({error:"invalid_resource"},400);
 const eventKey=createHash("sha256").update(JSON.stringify([requestId,b.type,resourceId])).digest("hex");
 try{
  // A duplicate delivery must not overwrite the processing state of an existing row.
  const persisted=await record({event_key:eventKey,topic:b.type,resource_id:resourceId});
  if(persisted!==true)throw Error("not_persisted");
  return json({received:true,reconciled:false},200);
 }catch{return json({error:"retry_later"},503)}
}
