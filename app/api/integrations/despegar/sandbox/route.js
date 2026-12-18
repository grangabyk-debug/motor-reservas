import { requirePropertyRole } from "../../../../../lib/channelAccess"
import { isStaging, connection, readSandbox } from "../../../../../lib/despegarSandbox.mjs"
import { offset, runTrial } from "../../../../../lib/despegarTrial.mjs"

export const runtime = "nodejs"
export const maxDuration = 35
const reply = (value,status=200) => Response.json(value,{status,headers:{"Cache-Control":"private, no-store"}})

export async function POST(request) {
  if (!isStaging(process.env)) return reply({error:"Las pruebas están disponibles únicamente en staging."},403)
  const body=await request.json().catch(()=>null)
  const pid=body?.property_id
  if (typeof pid!=="string" || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(pid) ||
      !["trial","read"].includes(body.action) || Object.keys(body).some(k=>!["action","property_id"].includes(k)))
    return reply({error:"Solicitud de prueba inválida."},400)
  let phase="access"
  try {
    const { viewer }=await requirePropertyRole(request,pid)
    const access=await viewer.from("hotel_channel_hubs").select("allowed_channels").eq("property_id",pid).maybeSingle()
    if(access.error || (access.data && !access.data.allowed_channels?.includes("DDC")))
      return reply({error:"Despegar no está habilitado para este alojamiento."},403)
    const today=new Date().toISOString().slice(0,10)
    const ready=Boolean(connection(process.env,pid))
    if(body.action==="read"){
      if(!ready) return reply({error:"Faltan los datos de acceso al entorno de pruebas de Despegar."},409)
      phase="remote"
      return reply({source:"sandbox", data:await readSandbox(process.env,pid,offset(today,-1),today)})
    }
    phase="inventory"
    const start=offset(today,14)
    const [categories,inventory,settings]=await Promise.all([
      viewer.from("hotel_room_types").select("name,adults,capacity").eq("property_id",pid).eq("active",true).eq("online_bookable",true).order("sort_order"),
      viewer.rpc("hl_channel_inventory_snapshot",{p_property_id:pid,p_start:start,p_end:offset(start,1)}),
      viewer.from("property_settings").select("settings").eq("property_id",pid).maybeSingle(),
    ])
    if(categories.error||inventory.error||settings.error)throw Error()
    const currency=settings.data?.settings?.pricing?.rate_currency||"ARS"
    return reply({source:"local", ready, ...runTrial(categories.data,inventory.data,start,currency)})
  } catch (e) {
    if(phase==="access")return reply({error:"Necesitás acceso de gestión al módulo de distribución."},e.status===401?401:403)
    if(phase==="remote")return reply({error:"Despegar no confirmó la consulta completa. Revisá las credenciales de prueba y el hotel autorizado."},502)
    return reply({error:"No se pudo comprobar el inventario del alojamiento."},422)
  }
}
