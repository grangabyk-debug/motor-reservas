import{supabase}from"../../lib/supabase"
const view="hl_admin_assistant_chat",fields="id,body,created_at,read_at"
export async function loadAssistantChat(){
 const [rows,count]=await Promise.all([supabase.from(view).select(fields).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(100),supabase.from(view).select("id",{head:true,count:"exact"}).is("read_at",null)])
 return {rows:rows.data||[],unread:count.count||0,error:rows.error||count.error}
}
export async function markAssistantRead(ids){
 if(!ids.length)return {error:null}
 return supabase.from("hl_admin_assistant_receipts").upsert(ids.map(message_id=>({message_id})),{onConflict:"message_id,reader_id",ignoreDuplicates:true})
}
export function searchAssistantChat(pattern){return supabase.from(view).select(fields).ilike("body",pattern).order("created_at",{ascending:false}).limit(100)}
