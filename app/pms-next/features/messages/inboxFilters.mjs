const normalize=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim()

export function matchesThread(thread,filter,channel,query){
  if(channel!=="all"&&thread.channel!==channel)return false
  if(filter==="unread"){
    if(thread.status!=="open"||!(thread.unread_count>0))return false
  }else if(filter!=="all"&&thread.status!==filter)return false
  const term=normalize(query)
  if(!term)return true
  if([thread.contact_name,thread.contact_email,thread.contact_phone,thread.last_message_text,thread.channel,thread.reservation_id].some(value=>normalize(value).includes(term)))return true
  const digits=term.replace(/\D/g,"")
  return digits.length>=3&&/^[+()\d .-]+$/.test(term)&&String(thread.contact_phone??"").replace(/\D/g,"").includes(digits)
}

export function canRead(thread,lastMessage){
  return Boolean(thread?.unread_count>0&&thread.last_message_at&&thread.id===lastMessage?.conversation_id&&Date.parse(thread.last_message_at)===Date.parse(lastMessage.occurred_at))
}
