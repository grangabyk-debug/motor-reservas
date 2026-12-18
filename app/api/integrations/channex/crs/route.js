import { requirePropertyRole, channexRequest, channexBaseUrl, verifiedStorage, channelFailure } from "../../../../../lib/channexServer"
import { receiveCrs } from "../../../../../lib/channelCrs.mjs"

const reject=(error,status=409)=>Response.json({error},{status})
export async function POST(request) {
  if (process.env.VERCEL_ENV !== "preview" || channexBaseUrl() !== "https://staging.channex.io")
    return reject("Prueba disponible únicamente en staging.",403)
  let phase="access"
  try {
    const {property_id:pid}=await request.json()
    const {viewer,db:admin}=await requirePropertyRole(request,pid)
    const {data:hub}=await viewer.from("hotel_channel_hubs").select("external_property_id")
      .eq("property_id",pid).eq("mode","staging").eq("status","staging").eq("provider","channex").single()
    const property=hub?.external_property_id
    if (!property) return reject("Prepará la distribución en el entorno de prueba.")
    const db=await verifiedStorage(admin,pid)
    if (!db) return reject("No se pudo verificar la base de pruebas.",502)
    phase="feed"
    const params=new URLSearchParams({"filter[property_id]":property,"order[inserted_at]":"asc","pagination[limit]":"100"})
    const {data}=await channexRequest("/api/v1/booking_revisions/feed?"+params)
    if (!Array.isArray(data)) throw Error()
    phase="read"
    const count=await receiveCrs(data,property,async e=>{
      phase="storage"
      const result=await db.rpc("hl_import_crs_sandbox",{p_property:pid,e})
      if (result.error) throw Error()
      return result.data
    },async revision=>{
      phase="ack"
      await channexRequest("/api/v1/booking_revisions/"+encodeURIComponent(revision)+"/ack",{method:"POST"})
      phase="read"
    })
    return Response.json({count},{headers:{"Cache-Control":"no-store"}})
  } catch(e) {
    if (phase==="access") return channelFailure(e)
    const hint={feed:"No se pudo consultar la lista de reservas de prueba.",storage:"No se aplicó la revisión. Revisá la categoría, el plan, las fechas y los cupos.",
      read:"Esta prueba admite una habitación, tarifa uniforme, adultos y pago pendiente sin extras.",
      ack:"Reserva guardada. Falta confirmar la recepción al proveedor. Podés reintentar."}
    return reject(hint[phase],502)
  }
}
