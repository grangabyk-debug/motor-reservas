import{NextResponse}from "next/server"
import{mergeCalendar,normalizeProvider}from "../../../pms-next/features/rates/commercialCalendar.mjs"
export async function GET(request){
 const raw=new URL(request.url).searchParams.get("year"),year=Number(raw),current=new Date().getUTCFullYear()
 if(!/^\d{4}$/.test(raw||"")||year<current-2||year>current+2)return NextResponse.json({error:"Año fuera del rango disponible."},{status:400})
 let provider=[],providerStatus="unavailable"
 try{const response=await fetch("https://nagerholidays.com/api/v4/Holidays/AR/"+year,{next:{revalidate:86400},signal:AbortSignal.timeout(4500)});if(!response.ok)throw Error("Proveedor no disponible");provider=normalizeProvider(await response.json(),year);if(!provider.length)throw Error("Sin feriados nacionales");providerStatus="available"}catch{}
 return NextResponse.json({year,dates:mergeCalendar(year,provider),providerStatus,officialCoverage:year===2027?"reference":"partial"},{headers:{"Cache-Control":"public, s-maxage=21600, stale-while-revalidate=86400"}})
}
