export function assistantRows(rows=[]){return rows.map(m=>({id:m.id,body:m.body,created_at:m.created_at,read_at:m.read_at,origin:"assistant",sender_id:"assistant",attachment_path:null,reply_to:null}))}
export function mergeChatRows(human=[],assistant=[]){return [...human,...assistant].sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at)||String(a.id).localeCompare(String(b.id))).slice(-100)}
export function unreadAssistantIds(rows=[]){return rows.filter(m=>m.origin==="assistant"&&!m.read_at).map(m=>m.id)}
