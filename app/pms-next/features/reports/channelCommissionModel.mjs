const number=x=>Number(x)
const cents=x=>Math.round((x+Number.EPSILON)*100)/100
export function validateChannelCost(raw){
 const name=String(raw?.channel_name||"").trim(),currency=raw?.currency,percent=number(raw?.commission_percent),fixed=number(raw?.fixed_fee_per_reservation)
 if(!name||name.length>80||!["ARS","USD"].includes(currency)||raw.commission_percent===""||raw.fixed_fee_per_reservation===""||!Number.isFinite(percent)||percent<0||percent>100||!Number.isFinite(fixed)||fixed<0||fixed>1e9||typeof raw.active!=="boolean")throw Error("Completá origen, moneda, porcentaje entre 0 y 100 y cargo fijo válido.")
 return{channel_name:name,currency,commission_percent:cents(percent),fixed_fee_per_reservation:cents(fixed),active:raw.active}
}
const excluded=new Set(["cancelada","cancelled","canceled","anulada","anulado","no_show","fusionada","presupuesto","cotizacion","cotización","borrador","tentativa","pendiente"])
export function commissionRows({reservations=[],items=[],rules=[]}){
 const lodging=new Map()
 for(const x of items){if(x.status!=="active"||x.source_type!=="lodging"||!["ARS","USD"].includes(x.currency))continue;const key=String(x.reservation_id)+":"+x.currency;const net=number(x.total)-number(x.tax);if(Number.isFinite(net))lodging.set(key,(lodging.get(key)||0)+net)}
 const exact=new Map(rules.filter(x=>x.active).map(x=>[x.channel_name+":"+x.currency,x])),result=[]
 for(const row of reservations){if(row.no_show||row.merged_into_id||excluded.has(String(row.estado||"").toLowerCase())||!["ARS","USD"].includes(row.moneda))continue;const channel=row.canal_reserva||"Sin origen",rule=exact.get(channel+":"+row.moneda)
  if(!rule)continue
  const raw=lodging.get(String(row.id)+":"+row.moneda),net=raw===undefined?null:Math.max(0,cents(raw)),percent=number(rule.commission_percent),fixed=number(rule.fixed_fee_per_reservation)
  if(!Number.isFinite(percent)||percent<0||percent>100||!Number.isFinite(fixed)||fixed<0)continue
  result.push({id:row.id,reference:row.numero_reserva||String(row.id),arrival:row.fecha_entrada,channel,currency:row.moneda,net,percent,fixed,commission:net===null?null:cents(net*percent/100+fixed)})
 }
 return result
}
