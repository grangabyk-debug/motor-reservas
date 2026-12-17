const key=x=>String(x??"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()
export function bedBatchRows({propertyId,prefix,count,type,floor,rooms}){
 const label=String(prefix||"").trim(),n=Number(count)
 if(!propertyId||!label||label.length>60||!Number.isInteger(n)||n<2||n>30)throw Error("Ingresá el nombre del dormitorio y entre 2 y 30 camas.")
 if(!type?.active||Number(type.capacity)!==1||!floor||floor.active===false||!Number.isFinite(Number(type.base_price))||Number(type.base_price)<0)throw Error("Elegí un tipo individual activo, con tarifa base, y un piso activo.")
 const names=new Set(rooms.map(x=>key(x.nombre))),prefixKey=key(label)
 if(rooms.some(x=>key(x.nombre)===prefixKey||key(x.nombre).startsWith(prefixKey+" · cama ")))throw Error("Ya existen unidades para ese dormitorio. No dupliques inventario físico.")
 const maxOrder=Math.max(0,...rooms.map(x=>Number(x.sort_order)||0))
 return Array.from({length:n},(_,i)=>{const nombre=label+" · Cama "+String(i+1).padStart(2,"0");if(names.has(key(nombre)))throw Error("Una unidad ya existe.");return{property_id:propertyId,nombre,tipo:type.name,room_type_id:type.id,capacidad:1,precio:Number(type.base_price),activa:false,online_bookable:false,estado:"libre",floor_id:floor.id,housekeeping_zone:label,bed_configuration:"1 individual",sort_order:maxOrder+i+1}})
}
