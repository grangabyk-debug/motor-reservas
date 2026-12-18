export function unpackSetupCalendar(batches,days){
  if(!Array.isArray(batches))throw Error("No se pudo verificar el calendario.")
  const rates=[],revisions=[]
  for(const [habitacion_id,price,stop_sell,offsets,revision] of batches){
    revisions.push(revision)
    for(const offset of offsets){
      if(!Number.isInteger(offset)||!days[offset])throw Error("Fecha fuera del calendario.")
      rates.push({habitacion_id,price,stop_sell,stay_date:days[offset]})
    }
  }
  return {rates,revisions}
}
export const stages=[
 {title:"Datos del hotel",ids:["identity","hours"],hint:"Revisá el nombre, la ubicación, la moneda y los horarios de entrada y salida."},
 {title:"Impuestos",ids:["taxes"],hint:"Confirmá cómo se calcula el precio final que verá el huésped."},
 {title:"Alojamientos",ids:["types","rooms"],hint:"Definí las categorías y sus precios base. Después asigná cada habitación a su categoría."},
 {title:"Tarifas y disponibilidad",ids:["rates"],hint:"Prepará al menos 180 días de tarifas y revisá los cierres de venta."},
 {title:"Equipo y permisos",ids:["team"],hint:"Verificá quién tiene acceso al hotel. Si trabajás solo, podés confirmar tu propio acceso."}
]
export function stageProgress(checks){
 return stages.map(stage=>{
   const items=stage.ids.map(id=>checks.find(c=>c.id===id))
   return {...stage,items,done:items.every(item=>item.done)}
 })
}
