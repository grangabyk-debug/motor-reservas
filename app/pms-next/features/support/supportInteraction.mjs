// Conversation UI only; database policies remain authoritative.
export function canReplyToThread(thread){
 return Boolean(thread?.id)&&["open","waiting_support","waiting_hotel"].includes(thread.status);
}
export function createConversationRequest(){
 let generation=0;
 return {begin(){return ++generation},invalidate(){generation++},current(id){return id===generation}};
}
