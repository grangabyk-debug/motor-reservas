const DAY=86400000
const key=t=>new Date(t).toISOString().slice(0,10)
const stamp=d=>Date.parse(d+"T00:00:00Z")
export const shiftDay=(d,n)=>key(stamp(d)+n*DAY)
export const dayCount=(a,b)=>Math.round((stamp(b)-stamp(a))/DAY)+1
const validDay=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||"")&&Number.isFinite(stamp(d))&&key(stamp(d))===d
export const validRange=(a,b)=>validDay(a)&&validDay(b)&&dayCount(a,b)>0&&dayCount(a,b)<=366
const number=v=>Number.isFinite(Number(v))?Number(v):0
const positive=v=>Math.max(0,number(v))
const normalized=v=>String(v||"").trim().toLowerCase()
const excluded=new Set(["cancelada","cancelled","canceled","anulada","anulado","no_show","fusionada","presupuesto","cotizacion","cotización","borrador"])
const rateKnown=v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v))
const pct=(n,d)=>d?n/d*100:0
export function previousPeriod(from,to){const days=dayCount(from,to);return{from:shiftDay(from,-days),to:shiftDay(from,-1)}}
export function buildPerformance({rooms=[],reservations=[],from,to,currency="ARS",baseCurrency="ARS",roomType="",onNight}){
 const allRooms=rooms;rooms=roomType?rooms.filter(r=>(r.tipo||"Sin categoría")===roomType):rooms;const allIds=new Set(allRooms.map(r=>String(r.id)))
 const count=dayCount(from,to),days=Array.from({length:count},(_,i)=>({date:shiftDay(from,i),sold:0,available:rooms.length,revenue:0,currencyNights:0})),byDay=new Map(days.map(d=>[d.date,d])),byRoom=new Map(rooms.map(r=>[String(r.id),r])),categories=new Map(),channels=new Map(),seen=new Set(),conflicts=new Set(),bookings=new Set(),currencies=new Set()
 const newGroup=name=>({name,sold:0,available:0,revenue:0,currencyNights:0,bookings:new Set()})
 for(const room of rooms){const name=room.tipo||"Sin categoría";if(!categories.has(name))categories.set(name,newGroup(name));categories.get(name).available+=count}
 let unassigned=0,otherNights=0,estimatedRates=0
 for(const r of reservations){
  if(r.no_show||excluded.has(normalized(r.estado))||r.tipo_estadia==="day_use")continue
  const ids=[...new Set([r.habitacion_id,...(Array.isArray(r.habitaciones_ids)?r.habitaciones_ids:[])].filter(Boolean).map(String))]
  const details=Array.isArray(r.habitaciones_detalle)?r.habitaciones_detalle:[]
  const segments=ids.map(id=>{const detail=details.find(d=>String(d.habitacion_id)===id)||{},start=detail.fecha_entrada||r.fecha_entrada,planned=detail.fecha_salida||r.fecha_salida,release=r.room_checkout_dates?.[id],end=release&&release<planned?release:planned,rate=rateKnown(detail.tarifa_noche)?positive(detail.tarifa_noche):positive(r.tarifa_noche)/Math.max(1,ids.length);return{id,start,end,rate,planned}})
  if(!segments.length){if(r.fecha_entrada<=to&&r.fecha_salida>from)unassigned++;continue}
  const gross=segments.reduce((sum,x)=>sum+x.rate*Math.max(0,dayCount(x.start,x.planned)-1),0),discount=positive(r.descuento_importe),factor=gross?Math.max(0,1-Math.min(1,discount/gross)):1
  const curr=r.moneda||baseCurrency,channel=r.canal_reserva||"Sin origen"
  for(const seg of segments){
   if(!byRoom.has(seg.id)){if(!allIds.has(seg.id)&&seg.start<=to&&seg.end>from)unassigned++;continue}
   const room=byRoom.get(seg.id),category=categories.get(room.tipo||"Sin categoría")
   if(!seg.start||!seg.end||seg.end<=seg.start)continue
   for(let d=seg.start>from?seg.start:from;d<=to&&d<seg.end;d=shiftDay(d,1)){
    const date=byDay.get(d);if(!date)continue
    const unique=seg.id+":"+d
    if(seen.has(unique)){conflicts.add(unique);continue}
    seen.add(unique);bookings.add(r.id);currencies.add(curr)
    if(!channels.has(channel))channels.set(channel,newGroup(channel))
    const ch=channels.get(channel);ch.bookings.add(r.id);category.bookings.add(r.id)
    if(onNight)onNight({date:d,reservation:r,room,segment:seg,segments,channel,currency:curr,value:seg.rate*factor})
    date.sold++;category.sold++;ch.sold++
    if(curr===currency){const value=seg.rate*factor;for(const row of [date,category,ch]){row.revenue+=value;row.currencyNights++}if(!seg.rate)estimatedRates++}
    else otherNights++
   }
  }
 }
 const sold=days.reduce((s,d)=>s+d.sold,0),available=rooms.length*count,revenue=days.reduce((s,d)=>s+d.revenue,0),currencyNights=days.reduce((s,d)=>s+d.currencyNights,0)
 const finish=x=>({...x,bookings:x.bookings instanceof Set?x.bookings.size:x.bookings,occupancy:pct(x.sold,x.available),adr:x.currencyNights?x.revenue/x.currencyNights:null,revpar:x.available?x.revenue/x.available:null})
 return{...finish({sold,available,revenue,currencyNights,bookings:bookings.size}),days:days.map(finish),categories:[...categories.values()].map(finish).sort((a,b)=>b.sold-a.sold),channels:[...channels.values()].map(finish).sort((a,b)=>b.sold-a.sold),currencies:[...currencies],unassigned,conflicts:conflicts.size,otherNights,estimatedRates}
}
