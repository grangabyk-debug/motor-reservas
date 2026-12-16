import{supabase}from"../../../../lib/supabase"
export async function loadCashShiftMovements(propertyId,sessionId){
 const rows=[]
 for(let offset=0;;offset+=500){
   const result=await supabase.from("hotel_cash_movements").select("id,session_id,reservation_id,movement_type,method,amount,currency,reference,created_at,concept,created_by").eq("property_id",propertyId).eq("session_id",sessionId).order("id").range(offset,offset+499)
   if(result.error)throw result.error
   rows.push(...(result.data||[]))
   if((result.data||[]).length<500)return rows
 }
}
