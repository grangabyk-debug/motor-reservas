// Read-only search projection: occupancy remains visible even when the search does not match.
const normalize=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase()
export function planningSearchMatch(item,roomName,query){
 const term=normalize(query)
 return !term||normalize([item.numero_reserva,item.id,item.nombre_huesped,roomName,item.canal_reserva].filter(v=>v!=null).join(" ")).includes(term)
}
export function planningSearchProjection(items,roomById,query){
 if(!normalize(query))return items
 return items.map(item=>({...item,_planningSearchMatch:planningSearchMatch(item,roomById.get(Number(item.habitacion_id))?.nombre,query)}))
}
