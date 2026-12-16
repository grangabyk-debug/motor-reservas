import{supabase}from"../../../../lib/supabase"
import{exportFinanceModel}from"./reservationExportFinance.mjs"
export async function loadReservationExportFinance(propertyId,reservations){
 if(!propertyId)throw Error("Falta la propiedad.")
 const ids=[...new Set(reservations.map(r=>String(r.id)))],spec=[
 ["folios","hotel_folios","id,reservation_id,currency","reservation_id"],
 ["items","hotel_folio_items","id,reservation_id,folio_id,currency,total,status","reservation_id"],
 ["allocations","hotel_folio_payment_allocations","id,reservation_id,folio_id,currency,amount","reservation_id"],
 ["deposits","hotel_deposits","id,reserva_id,currency,amount,status","reserva_id"]
 ]
 const result=Object.fromEntries(spec.map(([key])=>[key,[]]))
 for(let n=0;n<ids.length;n+=150){
  const batch=ids.slice(n,n+150)
  await Promise.all(spec.map(async([key,table,columns,foreign])=>{
   let cursor=null
   for(;;){
    let q=supabase.from(table).select(columns).eq("property_id",propertyId).in(foreign,batch).order("id").limit(200)
    if(cursor!==null)q=q.gt("id",cursor)
    const{data,error}=await q;if(error)throw error;const rows=data||[];if(!rows.length)break
    result[key].push(...rows);cursor=rows.at(-1).id
   }
  }))
 }
 return exportFinanceModel(reservations,result)
}
