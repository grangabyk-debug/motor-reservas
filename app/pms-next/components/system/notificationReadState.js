// Read identities are per property and user. Daily balance alerts must not reset at midnight.
export function balanceReadKey(id,today,critical){
  return critical?`balance-checkout-${id}-${today}`:`balance-${id}`
}
export function normalizeReadIds(ids){
  const result=new Set()
  for(const raw of ids){
    const id=String(raw)
    result.add(id)
    const old=id.match(/^(balance-\d+)-\d{4}-\d{2}-\d{2}$/)
    if(old)result.add(old[1])
    const checkout=id.match(/^balance-checkout-(\d+)-\d{4}-\d{2}-\d{2}$/)
    if(checkout)result.add(`balance-${checkout[1]}`)
  }
  return result
}
// Supabase caps a response; retrieve all acknowledgements, in deterministic order.
export async function loadReadRows(query){
  const data=[],size=500
  for(let offset=0;;offset+=size){
    const result=await query().range(offset,offset+size-1)
    if(result.error)return{data:null,error:result.error}
    const rows=result.data||[]
    data.push(...rows)
    if(rows.length<size)return{data,error:null}
  }
}
export function notifyReadError(){
  if(typeof window==="undefined")return
  window.dispatchEvent(new CustomEvent("hl:pms-toast",{detail:{tone:"warning",title:"No se guardó la lectura",message:"Algunas notificaciones siguen pendientes. Volvé a intentar.",duration:6000}}))
}
