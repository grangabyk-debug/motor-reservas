import{supabase}from"../../../../lib/supabase"
const requirePropertyId=property=>{if(!property)throw Error("Propiedad no seleccionada.");return property}

export async function loadImportContext(propertyId){
  const property=requirePropertyId(propertyId)
  const[{data:rooms,error:roomsError},{data:batches,error:batchesError}]=await Promise.all([
    supabase.from("habitaciones").select("id,nombre,tipo,capacidad,alojamiento_id,activa").eq("property_id",property).eq("activa",true).order("sort_order").order("nombre"),
    supabase.from("hotel_import_batches").select("id,property_id,source_system,file_name,status,stats,validated_at,imported_at,created_at").eq("property_id",property).order("created_at",{ascending:false}).limit(12),
  ])
  if(roomsError)throw roomsError;if(batchesError)throw batchesError
  return{rooms:rooms||[],batches:batches||[]}
}

export async function loadImportBatch({propertyId,batchId}){
  const property=requirePropertyId(propertyId)
  const{data:batch,error:batchError}=await supabase.from("hotel_import_batches").select("*").eq("property_id",property).eq("id",batchId).single()
  if(batchError)throw batchError
  let query=supabase.from("hotel_import_rows").select("id,row_number,normalized_data,validation,import_status,imported_reservation_id").eq("property_id",property).eq("batch_id",batchId)
  if(Number(batch.stats?.invalid)>0)query=query.eq("import_status","invalid")
  const{data:rows,error:rowsError}=await query.order("row_number").range(0,99)
  if(rowsError)throw rowsError
  return{batch,rows:rows||[]}
}

export async function stageImportBatch({propertyId,userId,sourceSystem,fileName,mapping,rows}){
  const property=requirePropertyId(propertyId)
  if(!Array.isArray(rows)||!rows.length)throw new Error("El archivo no tiene filas para importar.")
  if(rows.length>2500)throw new Error("El archivo supera 2500 filas. Dividilo en partes.")
  const{data:batchId,error}=await supabase.rpc("hl_import_stage_batch",{p_property_id:property,p_source:String(sourceSystem||"PMS anterior").slice(0,120),p_file:String(fileName||"import.csv").slice(0,180),p_mapping:mapping||{},p_rows:rows.map(row=>({normalized:row.normalized||{}}))})
  if(error)throw error
  return loadImportBatch({propertyId:property,batchId})
}

export async function validateImportBatch(batchId){const{data,error}=await supabase.rpc("hl_import_validate_batch",{p_batch_id:batchId});if(error)throw error;return data}
export async function commitImportBatch(batchId){const{data,error}=await supabase.rpc("hl_import_commit_batch",{p_batch_id:batchId});if(error)throw error;return data}
