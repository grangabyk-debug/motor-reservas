import{commercialAvailability}from"../googleAgenda.mjs"
export const dynamic="force-dynamic"
export async function GET(req){const u=new URL(req.url);const result=await commercialAvailability(u.searchParams.get("date"),u.searchParams.get("type"));return Response.json(result,{status:result.status==="invalid"?400:result.status==="unavailable"?503:200,headers:{"Cache-Control":"no-store"}})}
