// A message may appear in many polls. Auto-open once per incoming unread ID.
export function collectIncomingUnread(rows,uid,seen){
 if(!uid)return []
 const incoming=[]
 for(const row of rows||[]){
  if(!row?.id||row.sender_id===uid||seen.has(row.id))continue
  seen.add(row.id)
  if(!row.read_at)incoming.push(row.id)
 }
 return incoming
}
