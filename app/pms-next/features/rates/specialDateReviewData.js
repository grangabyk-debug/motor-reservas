import {supabase} from "../../../../lib/supabase"
import {readRateSnapshot} from "./rateWorkspaceData"
import {officialSpecialEvents,eventReviewState,reviewNights,withSpecialReview,upcomingSpecialReviews,SPECIAL_NOTICE_DAYS} from "./specialDatesModel.mjs"
const isArgentina=settings=>String(settings?.taxes?.country||"").toUpperCase()==="AR"

export async function loadUpcomingSpecialReviews(propertyId,today){
 if(!propertyId)return []
 const {data,error}=await supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle()
 if(error)throw error
 if(!isArgentina(data?.settings))return []
 const upcoming=officialSpecialEvents(today).filter(e=>e.daysUntil<=SPECIAL_NOTICE_DAYS)
 if(!upcoming.length)return []
 const end=upcoming.reduce((last,e)=>e.nightTo>last?e.nightTo:last,today)
 const snapshot=await readRateSnapshot(propertyId,today,end)
 if(!isArgentina(snapshot.settings))return []
 return upcomingSpecialReviews(upcoming,today,snapshot.settings,snapshot)
}

export async function writeSpecialReview(propertyId,today,eventKey,reviewed){
 const event=officialSpecialEvents(today).find(e=>e.key===eventKey)
 if(!propertyId||!event)throw Error("Fecha especial no disponible.")
 const {data:row,error}=await supabase.from("property_settings").select("settings,updated_at").eq("property_id",propertyId).maybeSingle()
 if(error)throw error
 if(!row?.updated_at||!isArgentina(row.settings))throw Error("No se pudo verificar la configuración de la propiedad.")
 if(reviewed){
  const days=reviewNights(event,today)
  if(!days.length)throw Error("La fecha especial ya pasó.")
  const snapshot=await readRateSnapshot(propertyId,days[0],days.at(-1))
  const status=eventReviewState(event,today,row.settings,snapshot)
  if(!status.coverage?.complete)throw Error(status.coverage?.total?"Hay habitaciones o noches sin tarifa válida. Revisalas antes de confirmar.":"No hay habitaciones activas para revisar.")
 }
 const {data:user,error:userError}=await supabase.auth.getUser()
 if(userError||!user?.user?.id)throw Error("No se pudo verificar la sesión.")
 const now=new Date().toISOString(),next=withSpecialReview(row.settings,event,reviewed,now)
 // Compare-and-swap the settings version; never overwrite a concurrent configuration change.
 const result=await supabase.from("property_settings").update({settings:next,updated_at:now,updated_by:user.user.id}).eq("property_id",propertyId).eq("updated_at",row.updated_at).select("settings").maybeSingle()
 if(result.error)throw result.error
 if(!result.data)throw Error("La configuración cambió o no tenés permiso. Actualizá y volvé a intentar.")
 return result.data.settings
}
