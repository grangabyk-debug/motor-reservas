export function holdFor(draft){
 const h=draft?.groupHold
 return h?.id&&!draft.quoteId&&h.start===draft.start&&h.end===draft.end?h:null
}
export function withGroupStock(stock,quota){
 const firm=Number(quota?.firm)||0
 return firm?{...stock,firm,free:Math.max(0,stock.free-firm)}:stock
}
export function capacityQuery(propertyId,draft){
 return {pid:propertyId,a:draft.start,b:draft.end,pickup:holdFor(draft)?.id||null}
}
export function pickHold(draft,hold){
 return {...draft,groupHold:hold?{...hold,start:draft.start,end:draft.end}:null,
  roomIds:[],roomId:"",roomAssignments:{},roomPlans:{},roomMinors:{},explicitPlans:{},planReview:[],planKey:null,roomSelectionManual:false,rate:0,splitStay:null,deferRoom:false,
  cancellationPolicyId:draft.planPolicy?draft.policyBeforePlan:draft.cancellationPolicyId,planPolicy:null,directPlan:null}
}
export function stayIssue(draft,selected,rooms){
 const hold=holdFor(draft)
 if(!hold&&!draft.deferRoom)return ""
 if(draft.quoteId||draft.splitStay||selected.length!==1)return "Elegí una sola habitación para esta modalidad."
 if(draft.extraLines?.length)return "Agregá los servicios desde el folio después de crear la reserva."
 const id=selected[0],room=rooms.find(r=>String(r.id)===String(id))
 if(!room?.tipo||hold&&room.tipo!==hold.category||draft.roomAssignments?.[id]?.soldAs&&draft.roomAssignments[id].soldAs!==room.tipo)return "Revisá la categoría vendida y la unidad de referencia."
 if(draft.deferRoom&&draft.roomPlans?.[id]&&draft.roomPlans[id].application!=="base")return "Para asignar más tarde, elegí la tarifa base. Los planes especiales requieren una unidad fija."
 return ""
}
export async function reserveCategory(client,draft,payload,ids,rooms){
 const issue=stayIssue(draft,ids,rooms)
 if(issue)throw Error(issue)
 const {data,error}=await client.rpc("hl_starter_reserve",{booking:payload,defer_room:!!draft.deferRoom,pickup:holdFor(draft)?.id||null})
 if(error||!data?.id)throw error||Error("No se pudo guardar la reserva.")
 return data
}
export function chainParts(item){
 const rows=item?.habitaciones_detalle
 if(!Array.isArray(rows)||rows.length<2||!rows[0]?.planning_chain||rows.some(r=>r?.planning_chain!==rows[0].planning_chain))return []
 return [...rows].sort((a,b)=>String(a.fecha_entrada).localeCompare(String(b.fecha_entrada)))
}
