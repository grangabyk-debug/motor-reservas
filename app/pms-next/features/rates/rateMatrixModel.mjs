// Commercial calendar rules mirror private.hl_calendar_room_nightly_pricing.
export const rateKey=(roomId,day)=>String(roomId)+":"+day
const typeKey=r=>String(r?.tipo||"").trim().toLowerCase()
export const validPrice=v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v))&&Number(v)>=0
export function calendarIndex(rooms,rows){
 const exact=new Map(),types=new Map(),byId=new Map(rooms.filter(r=>r.activa!==false).map(r=>[String(r.id),r]))
 for(const row of rows){exact.set(rateKey(row.habitacion_id,row.stay_date),row);const room=byId.get(String(row.habitacion_id));if(!room||!validPrice(row.price))continue;const key=typeKey(room)+":"+row.stay_date,prices=types.get(key)||new Set();prices.add(Number(row.price));types.set(key,prices)}
 return {exact,types}
}
export function resolveNight(room,day,index){const row=index.exact.get(rateKey(room.id,day)),prices=index.types.get(typeKey(room)+":"+day);return {row,price:validPrice(row?.price)?Number(row.price):prices?.size===1?[...prices][0]:null,source:validPrice(row?.price)?"specific":prices?.size===1?"category":prices?.size>1?"ambiguous":"missing"}}
export function stayRate(room,dates,index){const nights=dates.map(day=>resolveNight(room,day,index));return nights.length&&nights.every(n=>n.price!==null)?nights.reduce((sum,n)=>sum+n.price,0)/nights.length:null}
// Restriction dates mirror private.hl_rate_restriction_reason. Departure is the actual checkout.
export function restrictionReason(room,dates,index,checkout=dates.length?dateWindow(dates.at(-1),2)[1]:null){
 if(!dates.length||!checkout)return "invalid";
 const rows=dates.map(day=>resolveNight(room,day,index).row);
 if(rows.some(r=>r?.stop_sell))return "stop_sell";
 if(rows[0]?.closed_to_arrival)return "cta";
 if(rows.some(r=>Number(r?.min_stay||1)>dates.length))return "min_stay";
 if(rows.some(r=>r?.max_stay!=null&&Number(r.max_stay)<dates.length))return "max_stay";
 if(resolveNight(room,checkout,index).row?.closed_to_departure)return "ctd";
 return null
}
export function restrictionAllows(room,dates,index,checkout){return restrictionReason(room,dates,index,checkout)===null}
export function ratePatch({room,day,index,mode,value,toNet,toFinal,percentage}){const {row,price}=resolveNight(room,day,index);const p={habitacion_id:room.id,stay_date:day,price:row?.price??null,min_stay:row?.min_stay??1,max_stay:row?.max_stay??null,stop_sell:row?.stop_sell??false,closed_to_arrival:row?.closed_to_arrival??false,closed_to_departure:row?.closed_to_departure??false,notes:row?.notes??null};
 if(mode==="price"){if(!validPrice(value)||Number(value)<=0)throw Error("Ingresá un precio final mayor a cero.");p.price=toNet(Number(value))}
 else if(mode==="percent"){if(price===null)throw Error("Hay fechas sin tarifa válida. Primero asignales un precio.");if(value===""||!Number.isFinite(Number(value))||Number(value)<=-100||Number(value)===0)throw Error("Ingresá un porcentaje distinto de cero y mayor a -100.");p.price=toNet(percentage(toFinal(price),Number(value)))}
 else if(mode==="amount"){if(price===null)throw Error("Hay fechas sin tarifa válida.");const delta=Number(value);if(value===""||!Number.isFinite(delta)||delta===0||toFinal(price)+delta<=0)throw Error("El ajuste debe dejar un precio final positivo.");p.price=toNet(toFinal(price)+delta)}
 else if(mode==="open")p.stop_sell=false;else if(mode==="close")p.stop_sell=true;
 else if(mode==="min"){if(!Number.isInteger(Number(value))||Number(value)<1||Number(value)>365)throw Error("La estadía mínima debe estar entre 1 y 365 noches.");p.min_stay=Number(value);if(p.max_stay!==null&&p.min_stay>p.max_stay)throw Error("La mínima supera la máxima vigente.")}
 else if(mode==="max"){if(!Number.isInteger(Number(value))||Number(value)<0||Number(value)>365)throw Error("Ingresá un máximo entre 1 y 365, o 0 para quitarlo.");p.max_stay=Number(value)||null;if(p.max_stay!==null&&p.max_stay<p.min_stay)throw Error("La máxima es menor que la mínima vigente.")}
 else if(mode==="cta")p.closed_to_arrival=true;else if(mode==="allowArrival")p.closed_to_arrival=false;
 else if(mode==="ctd")p.closed_to_departure=true;else if(mode==="allowDeparture")p.closed_to_departure=false;else throw Error("Acción desconocida.")
 return p
}
export function dateWindow(start,count){if(!/^\d{4}-\d{2}-\d{2}$/.test(start||"")||!Number.isInteger(count)||count<1||count>365)return [];const d=new Date(start+"T12:00:00Z");if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==start)return [];return Array.from({length:count},(_,i)=>new Date(+d+i*86400000).toISOString().slice(0,10))}
export function rangeDates(start,end,weekdays=[0,1,2,3,4,5,6]){const count=Math.round((Date.parse(end+"T12:00:00Z")-Date.parse(start+"T12:00:00Z"))/86400000)+1;return dateWindow(start,count).filter(d=>weekdays.includes(new Date(d+"T12:00:00Z").getUTCDay()))}

// Extending the existing room and arrival must use the additive extension RPC.
export function isNightExtension(previous,roomId,start,end){return Boolean(previous&&(!previous.tipo_estadia||previous.tipo_estadia==="overnight")&&String(previous.habitacion_id)===String(roomId)&&previous.fecha_entrada===start&&end>previous.fecha_salida)}

// Compare the exact nightly average accepted in the wizard with fresh rates.
// An explicit manual price or an existing quote is not automatically repriced.
export function reservationRateIssue(room,dates,index,checkout,assignment={},lockedQuote=false){
 const reason=restrictionReason(room,dates,index,checkout)
 if(reason)return reason
 if(lockedQuote||assignment.manualRate===true)return null
 const actual=stayRate(room,dates,index),accepted=assignment.rate
 if(actual===null)return "missing"
 if(!validPrice(accepted)||Math.abs(Number(accepted)-actual)>0.000001)return "changed"
 return null
}

export function multipleIntervalDates(ranges,weekdays){if(!ranges.length||ranges.length>10||ranges.some(r=>!rangeDates(r.from,r.to,[0,1,2,3,4,5,6]).length))return [];const days=[...new Set(ranges.flatMap(r=>rangeDates(r.from,r.to,weekdays)))].sort();return days.length<=365&&(!days.length||(Date.parse(days.at(-1))-Date.parse(days[0]))/86400000<365)?days:[]}
export function copiedRatePatch(room,day,source,index){const n=resolveNight(room,source,index);if(n.price===null)throw Error("Hay fechas de origen sin tarifa válida.");return{...ratePatch({room,day,index,mode:"open"}),price:n.price,min_stay:n.row?.min_stay??1,max_stay:n.row?.max_stay??null,stop_sell:n.row?.stop_sell??false,closed_to_arrival:n.row?.closed_to_arrival??false,closed_to_departure:n.row?.closed_to_departure??false}}
