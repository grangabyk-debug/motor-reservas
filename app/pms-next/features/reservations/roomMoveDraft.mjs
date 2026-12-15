// A room-move decision is a draft only. Never mutate a reservation from this helper.
export function canChooseRoomRate(change,reprice){
 return Boolean(change)&&(reprice?change.targetRate!=null&&Number.isFinite(Number(change.targetRate))&&Number(change.targetRate)>=0:!change.dateChanged)
}
export function roomChoiceMatches(choice,{reservationId,roomId,start,end}){
 return Boolean(choice)&&String(choice.reservationId)===String(reservationId)&&String(choice.roomId)===String(roomId)&&choice.start===start&&choice.end===end
}
export function roomQuoteMatches(choice,fresh){
 return roomChoiceMatches(choice,fresh)&&(!choice.reprice||fresh.targetRate!=null&&Math.abs(Number(choice.targetRate)-Number(fresh.targetRate))<=.000001)
}
export function applyRoomChoice(draft,change,reprice){
 if(!canChooseRoomRate(change,reprice))return draft
 const id=String(change.roomId),previous=draft.roomAssignments?.[String(draft.roomId)]||{},rate=Number(reprice?change.targetRate:change.currentRate)
 return{...draft,roomId:id,roomIds:[id],roomAssignments:{[id]:{...previous,soldAs:previous.soldAs||change.sourceRoom?.tipo||change.targetRoom?.tipo||"Habitación",rate}},roomMoveChoice:{reservationId:change.reservationId,roomId:change.roomId,start:change.start,end:change.end,targetRate:change.targetRate,reprice:Boolean(reprice),rate}}
}
export function revertRoomChoice(draft,item,currentRoom){
 const id=String(item.habitacion_id),previous=draft.roomAssignments?.[String(draft.roomId)]||{}
 return{...draft,roomId:id,roomIds:[id],roomAssignments:{[id]:{...previous,soldAs:previous.soldAs||currentRoom?.tipo||"Habitación",rate:Number(item.tarifa_noche)||0}},roomMoveChoice:undefined}
}
