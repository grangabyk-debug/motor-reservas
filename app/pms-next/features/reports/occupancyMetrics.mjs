import {roomIdsForNight,guestsForNight} from "./occupancySegments.mjs";
const norm=v=>String(v||"").trim().toLowerCase();
const inactive=r=>["cancelada","cancelled","anulada","anulado","fusionada","fusionado","merged"].includes(norm(r.estado))||Boolean(r.no_show);
const dateAdd=(date,n)=>{const d=new Date(date+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
const span=(a,b)=>Math.round((Date.parse(b+"T00:00:00Z")-Date.parse(a+"T00:00:00Z"))/86400000);
const dates=(a,b)=>Array.from({length:Math.max(0,span(a,b))},(_,i)=>dateAdd(a,i));
const amount=v=>Number(v)||0;
export function convertReportAmount(value,from,to,fx){
 const source=String(from||to||"ARS").toUpperCase(),target=String(to||source).toUpperCase(),n=amount(value);
 if(source===target||n===0)return n;
 if(Number.isFinite(fx)&&fx>0){if(source==="USD"&&target==="ARS")return n*fx;if(source==="ARS"&&target==="USD")return n/fx;}
 throw Error("No se puede convertir "+source+" a "+target+" con el tipo de cambio configurado. Revisá las monedas del informe.");
}
const roomDelta=i=>i.metadata?.room_change_financial_component===true||i.metadata?.same_day_room_component===true||/^(room-change-delta|same-day-upgrade|same-day-delta):/.test(String(i.source_key||""));
const net=i=>i.subtotal!=null?amount(i.subtotal):amount(i.total)-amount(i.tax);
export function calculateOccupancy({start,end,rooms,reservations,blocks,items,currency="ARS",fx=0}){
 const valid=reservations.filter(r=>!inactive(r)),byId=new Map(valid.map(r=>[Number(r.id),r])),roomSet=new Set(rooms.map(r=>Number(r.id))),lodgingIds=new Set(),entries=new Map(),discounts=[];
 const add=(id,day,value,source,roomId)=>{if(!entries.has(id))entries.set(id,[]);entries.get(id).push({day,value,source,roomId:Number(roomId)||null});};
 for(const i of items){
  const id=Number(i.reservation_id),r=byId.get(id);if(!r||norm(i.status)==="void"||i.status&&i.status!=="active")continue;
  const type=norm(i.source_type),m=i.metadata||{};
  if(type==="lodging"){
   lodgingIds.add(id);
   const a=m.room_start||i.service_date||r.fecha_entrada,b=m.room_end||dateAdd(a,Math.max(1,amount(m.nights)||1)),days=dates(a,b);
   if(!days.length)throw Error("Un cargo de alojamiento tiene fechas inconsistentes. Revisá el folio.");
   // Allocate the full recorded net lodging amount across its stated service interval.
   for(const day of days)add(id,day,net(i)/days.length,i.currency,i.room_id);
  }else if(type==="adjustment"&&roomDelta(i)){add(id,i.service_date,net(i),i.currency,i.room_id);}
  else if(type==="discount")discounts.push(i);
 }
 for(const r of valid){
  const id=Number(r.id);if(lodgingIds.has(id))continue;
  const days=dates(r.fecha_entrada,r.fecha_salida);
  const lodging=amount(r.subtotal??(amount(r.tarifa_noche)*days.length));
  for(const day of days)add(id,day,lodging/days.length,r.moneda,null);
 }
 // Explicit lodging discounts are spread over the eligible charged nights.
 // Legacy reservation-wide discounts have no reliable lodging-only allocation; do not guess.
 for(const i of discounts){
  const id=Number(i.reservation_id),scope=i.metadata?.discount_scope,coverage=Array.isArray(scope?.coverage)?scope.coverage:[];
  if(!coverage.length&&!i.room_id)continue;
  const eligible=(entries.get(id)||[]).filter(e=>coverage.length?coverage.some(c=>Number(c.room_id)===e.roomId&&c.dates?.includes(e.day)):Number(i.room_id)===e.roomId);
  const days=[...new Set(eligible.map(e=>e.day))];if(!days.length)continue;
  for(const day of days)add(id,day,net(i)/days.length,i.currency,i.room_id);
 }
 const result=[],reservationTotals={};
 for(const day of dates(start,dateAdd(end,1))){
  const occupied=new Set(),blocked=new Set(blocks.filter(b=>b.fecha_desde<=day&&day<b.fecha_hasta).map(b=>Number(b.habitacion_id)).filter(id=>roomSet.has(id)));
  let guests=0,revenue=0;
  for(const r of valid){
   const id=Number(r.id),ids=roomIdsForNight(r,day).filter(i=>roomSet.has(i));
   for(const room of ids)occupied.add(room);
   if(ids.length)guests+=guestsForNight(r,day);
   let daily=0;for(const e of entries.get(id)||[])if(e.day===day)daily+=convertReportAmount(e.value,e.source,currency,fx);
   revenue+=daily;
   if(ids.length||daily){const previous=reservationTotals[id]||{nights:0,revenue:0};reservationTotals[id]={nights:previous.nights+ids.length,revenue:previous.revenue+daily};}
  }
  // An occupied room stays in inventory even if a legacy block overlaps it.
  const available=roomSet.size-[...blocked].filter(id=>!occupied.has(id)).length,sold=occupied.size;
  result.push({day,occupiedValue:sold,guestsValue:guests,availableValue:available,revenueValue:revenue,adrValue:sold?revenue/sold:0,revparValue:available?revenue/available:0,occupancyValue:available?sold/available*100:0});
 }
 return{rows:result,reservationTotals};
}
export function summarizeOccupancy(rows){
 const sums=rows.reduce((a,r)=>({soldNights:a.soldNights+r.occupiedValue,available:a.available+r.availableValue,roomRevenue:a.roomRevenue+r.revenueValue}),{soldNights:0,available:0,roomRevenue:0});
 return{...sums,occupancy:sums.available?sums.soldNights/sums.available*100:0,adr:sums.soldNights?sums.roomRevenue/sums.soldNights:0,revpar:sums.available?sums.roomRevenue/sums.available:0};
}
