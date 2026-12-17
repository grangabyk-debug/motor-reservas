import{roomArrivalState}from"../reservations/reservationRoomArrivalModel.mjs"
const norm=v=>String(v??"").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
export const isStaying=r=>["checkin","check_in","alojado","alojada","en_casa","checkin_parcial","check_in_parcial","checkout_parcial"].includes(norm(r?.estado))&&!r?.no_show;
export const isClosed=r=>["finalizada","finalizado","checkout","check_out","cancelada","cancelado","cancelled","no_show","noshow"].includes(norm(r?.estado))||Boolean(r?.no_show);
export function deskStatus(r,kind,offset=0){if(["cancelada","cancelado","cancelled"].includes(norm(r?.estado)))return {label:"Cancelada",tone:"done"};if(r?.no_show||["no_show","noshow"].includes(norm(r?.estado)))return {label:"No se presentó",tone:"done"};if(isClosed(r))return {label:"Finalizada",tone:"done"};if(kind==="departure"&&offset===0&&!isStaying(r))return {label:"Sin ingreso registrado",tone:"neutral"};if(kind==="activity")return {label:isStaying(r)?"En casa":String(r.estado||"Sin estado").replaceAll("_"," "),tone:"neutral"};if(offset===0&&["arrival","departure"].includes(kind)&&r.receptionMovement){const {pending,total}=r.receptionMovement;return pending===0?{label:kind==="arrival"?"Ingreso registrado":"Salida registrada",tone:"done"}:pending<total?{label:kind==="arrival"?"Ingreso parcial":"Salida parcial",tone:"pending"}:{label:kind==="arrival"?"Pendiente de ingreso":"Pendiente de salida",tone:"pending"}}if(kind==="arrival"&&isStaying(r)){if(offset===0&&roomArrivalState(r,new Date().toLocaleDateString("en-CA")).partial)return {label:"Ingreso parcial",tone:"pending"};return {label:"Ingreso registrado",tone:"done"}}if(kind==="inhouse")return offset===0?{label:"En casa",tone:"done"}:{label:"Estadía prevista",tone:"neutral"};if(offset<0)return {label:kind==="arrival"?"Ingreso programado":"Salida programada",tone:"neutral"};return {label:kind==="arrival"?"Pendiente de ingreso":"Pendiente de salida",tone:"pending"}}
export function deskRows(ops,key,offset,query="",pendingOnly=false){let rows=(ops?.[key==="continuing"?"inhouse":key]||[]).slice();if((key==="inhouse"||key==="continuing")&&offset===0)rows=rows.filter(isStaying);if(key==="continuing")rows=rows.filter(r=>r.fecha_entrada<ops.day&&r.fecha_salida>ops.day);const kind=key==="arrivals"?"arrival":key==="departures"?"departure":["inhouse","continuing"].includes(key)?"inhouse":"activity",term=norm(query);if(term)rows=rows.filter(r=>norm([r.nombre_huesped,r.numero_reserva,...(r.roomNames||[]),r.canal_reserva,...(r.guestTags||[]),...(r.reservationTags||[]).map(t=>t.label),r.vipLevel].join(" ")).includes(term));if(pendingOnly&&["arrivals","departures"].includes(key))rows=rows.filter(r=>deskStatus(r,kind,offset).tone==="pending");const time=r=>String((key==="arrivals"?r.hora_llegada_estimada:key==="departures"?r.hora_salida_estimada:null)||"99:99");return rows.sort((a,b)=>Number(deskStatus(a,kind,offset).tone==="done")-Number(deskStatus(b,kind,offset).tone==="done")||time(a).localeCompare(time(b))||String(a.nombre_huesped||"").localeCompare(String(b.nombre_huesped||"")))}
export function occupiedCount(rows=[]){return new Set(rows.flatMap(r=>(r.rooms||[]).map(room=>String(room.id)).filter(Boolean))).size}

export function deskTabSummary(ops,key,offset){const rows=deskRows(ops,key,offset);return{total:rows.length,pending:offset===0&&["arrivals","departures"].includes(key)?deskRows(ops,key,offset,"",true).length:null}}
export function deskRoomAlerts(item){const ids=item.receptionMovement?.ids||[],rooms=(item.rooms||[]).filter(r=>!ids.length||ids.includes(String(r.id)));return{dirty:rooms.some(r=>r.estado==="sucia"),maintenance:rooms.some(r=>["mantenimiento","fuera_servicio"].includes(r.estado))}}

// El inventario sigue la fecha elegida. Los avisos siempre son los de hoy.
export function receptionPriorities(data,channelStates,allowedViews){
  const today=data?.operationsByOffset?.[0]
  if(!data?.hasData||!today)return []
  const allowed=new Set(allowedViews),groups=[]
  const add=(key,target,tone,icon,singular,plural,rows,count=rows.length)=>{
    if(!allowed.has(target)||!rows.length||!count)return
    groups.push({key,target,tone,icon,title:count===1?singular:plural,count,rows})
  }
  const channel=allowed.has("channelmanager")?channelStates.filter(r=>
    ["overbooked","partial","unassigned"].includes(norm(r.assignment_status))&&
    !["cancelled","canceled","cancelada","anulada"].includes(norm(r.last_revision_status))
  ):[]
  const mapping=channel.filter(r=>norm(r.conflict_state)==="mapping_required")
  const over=channel.filter(r=>norm(r.conflict_state)!=="mapping_required"&&(r.overbooked===true||norm(r.assignment_status)==="overbooked"))
  const arrivals=today.arrivals||[],departures=today.departures||[]
  add("balance","reservations","red","cash","Salida con saldo","Salidas con saldo",departures.filter(r=>Number(r.balance)>0))
  add("over","planning","red","calendar","Sobreventa OTA","Sobreventas OTA",over)
  add("maintenance","reservations","red","wrench","Llegada con mantenimiento","Llegadas con mantenimiento",arrivals.filter(r=>r.roomMaintenance))
  const urgent=Number(data.metrics?.urgent)||0
  if(urgent>0)add("urgent","maintenance","red","wrench","Orden urgente","Órdenes urgentes",[{id:"urgent",label:"Ver mantenimiento"}],urgent)
  add("dirty","housekeeping","yellow","clean","Limpieza pendiente","Limpiezas pendientes",arrivals.filter(r=>r.roomDirty&&!r.roomMaintenance))
  add("unassigned","planning","yellow","booking","Sin habitación","Sin habitación",arrivals.filter(r=>!r.roomNames?.length))
  add("mapping","channelmanager","yellow","link","Mapeo pendiente","Mapeos pendientes",mapping)
  if(data.maintenanceUnavailable)add("unavailable","maintenance","yellow","wrench","Sin datos de mantenimiento",null,[{id:"unavailable",label:"Revisar órdenes de mantenimiento"}])
  return groups
}

// El popover nativo está en la capa superior. Tanto el botón como el panel
// usan coordenadas del viewport, incluso cuando se desplaza un contenedor.
export function priorityPopoverPosition(button,panelHeight,viewport){
  const gap=8,edge=12
  const {offsetLeft=0,offsetTop=0,width,height}=viewport
  const xMin=offsetLeft+edge,yMin=offsetTop+edge
  const xMax=offsetLeft+width-edge,yMax=offsetTop+height-edge
  const panelWidth=Math.min(356,Math.max(0,xMax-xMin))
  const cap=Math.min(360,height*0.65)
  const right=button.right+gap,left=button.left-gap-panelWidth
  const clamp=(value,low,high)=>Math.max(low,Math.min(value,high))
  if(right+panelWidth<=xMax||left>=xMin){
    const h=Math.min(panelHeight,cap)
    return {
      left:right+panelWidth<=xMax?right:left,
      top:clamp((button.top+button.bottom-h)/2,yMin,yMax-h),
      width:panelWidth,maxHeight:cap
    }
  }
  const below=yMax-button.bottom-gap,above=button.top-gap-yMin
  const down=below>=above
  const maxHeight=Math.max(0,Math.min(cap,down?below:above))
  return {
    left:clamp(button.left,xMin,xMax-panelWidth),
    top:down?button.bottom+gap:button.top-gap-Math.min(panelHeight,maxHeight),
    width:panelWidth,maxHeight
  }
}
