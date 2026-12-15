import{supabase}from"../../lib/supabase"
export async function internalAiRequest(method="GET",body){
 const{data,error}=await supabase.auth.getSession()
 if(error||!data?.session?.access_token)throw Error("Sesión vencida")
 const r=await fetch("/api/admin/internal-ai",{method,cache:"no-store",headers:{Authorization:"Bearer "+data.session.access_token,...(method==="POST"?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})})
 return r.json()
}
