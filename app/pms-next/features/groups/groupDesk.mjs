export const types={group:"Grupo",event:"Evento",tour:"Excursión",corporate:"Empresa",crew:"Tripulación"}
export const states={prospect:"Consulta",tentative:"Tentativo",confirmed:"Confirmado",in_house:"En el hotel",completed:"Finalizado",cancelled:"Cancelado"}
export const date=d=>d?String(d).split("-").reverse().join("/"):"Sin fecha"
export const money=(value,code)=>value==null?"—":code+" "+Number(value).toLocaleString("es-AR",{minimumFractionDigits:2,maximumFractionDigits:2})
export const closed=g=>["completed","cancelled"].includes(g?.status)
export const blockState=(block,today)=>block.status==="released"?"Liberado":block.release_date&&block.release_date<today?"Vencido":block.status==="firm"?"Firme":"Tentativo"
export function holdData(group,values,today){
 const {room_type,arrival_date,departure_date,release_date}=values
 const quantity=Number(values.quantity)
 if(closed(group)||!room_type?.trim()||!Number.isInteger(quantity)||quantity<1||quantity>250)throw Error("Revisá el grupo, la categoría y la cantidad.")
 if(!today||!group.arrival_date||!group.departure_date||!arrival_date||!departure_date||!release_date||arrival_date<today||arrival_date<group.arrival_date||departure_date>group.departure_date||arrival_date>=departure_date||release_date<today||release_date>arrival_date)throw Error("El cupo debe estar dentro de la estadía. Elegí un vencimiento entre hoy y la llegada.")
 return {group_id:group.id,room_type,quantity,arrival_date,departure_date,release_date,status:"firm"}
}
export function totals(rows){
 const currencies=new Map()
 for(const row of rows){
  if(row.total==null||!row.currency)continue
  const next=currencies.get(row.currency)||{currency:row.currency,company:0,applied:0,balance:0,move:0}
  const add=(a,b)=>Math.round((Number(a)+Number(b||0))*100)/100
  next.company=add(next.company,row.company)
  next.applied=add(next.applied,row.applied)
  next.balance=add(next.company,-next.applied)
  if(row.match?.length)next.move=add(next.move,row.lodging)
  currencies.set(row.currency,next)
 }
 return [...currencies.values()]
}
export function routeTargets(rows,selection){
 const matched=rows.filter(row=>selection.has(row.id)&&row.match?.length)
 if(!matched.length||matched.length!==selection.size||matched.length>100)throw Error("Revisá la selección de reservas. Podés mover hasta 100 por vez.")
 return matched.map(({id,match,total,currency})=>({id,match,total,currency}))
}
