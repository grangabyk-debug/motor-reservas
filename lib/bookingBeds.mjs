export function bedOptions(config,capacity){
 const cap=Number(capacity),out=[]
 if(!Number.isInteger(cap)||cap<1)return out
 for(const raw of String(config||"").toLowerCase().split("|")){
  let matrimonial=0,individual=0,valid=true
  if(["twins","twin","individual","individuales","singles"].includes(raw.trim()))individual=cap
  else for(const part of raw.split("+")){
   const match=part.trim().match(/^([0-9]{1,2})?\s*(?:camas?\s*)?(matrimonial(?:es)?|mat|doble(?:s)?|queen(?:s)?|king(?:s)?|individual(?:es)?|twin(?:s)?|single(?:s)?)$/)
   if(!match){valid=false;break}
   const n=Number(match[1]||1)
   if(/^(mat|doble|queen|king)/.test(match[2]))matrimonial+=n;else individual+=n
  }
  if(valid&&matrimonial>=0&&matrimonial<=8&&individual>=0&&individual<=8&&matrimonial*2+individual===cap&&!out.some(x=>x.matrimonial===matrimonial&&x.individual===individual))out.push({matrimonial,individual})
 }
 return out
}
export function bedLabel(bed){const m=Number(bed?.matrimonial)||0,i=Number(bed?.individual)||0;return [m?m+" matrimonial"+(m===1?"":"es"):"",i?i+" individual"+(i===1?"":"es"):""].filter(Boolean).join(" + ")||"A confirmar con el hotel"}
export function possibleBeds(capacity){const cap=Number(capacity),out=[];if(!Number.isInteger(cap)||cap<1)return out;for(let m=Math.min(8,Math.floor(cap/2));m>=0;m--){const i=cap-2*m;if(i<=8)out.push({matrimonial:m,individual:i})}return out}
export const bedKey=bed=>String(bed.matrimonial)+":"+String(bed.individual)
export const serializeBeds=options=>options.map(bedLabel).join(" | ")
export function bookingBedPayload(room){return {rooming:room?.rooming||{matrimonial:0,individual:0},bed_layout_unspecified:!room?.rooming}}

export function effectiveBedConfig(room,category){return String(room?.bed_configuration||"").trim()||String(category?.bed_configuration||"").trim()}
export function attachBedConfigs(rooms,types){const byId=new Map((types||[]).map(t=>[String(t.id),t]));return (rooms||[]).map(r=>({...r,bed_configuration:effectiveBedConfig(r,byId.get(String(r.room_type_id)))}))}
export function validBedConfiguration(value,capacity){const raw=String(value||"").trim();return !raw||raw.split("|").every(part=>bedOptions(part,capacity).length===1)}
export const roomBedOptions=room=>bedOptions(room?.bed_configuration,room?.capacidad)
export function validRooming(room,guests,bed){
 const g=Number(guests),cap=Number(room?.capacidad),m=Number(bed?.matrimonial),i=Number(bed?.individual)
 if(!Number.isInteger(g)||!Number.isInteger(cap)||g<0||g>cap||!Number.isInteger(m)||!Number.isInteger(i)||m<0||i<0)return false
 const options=roomBedOptions(room);if(!g||!options.length)return m===0&&i===0
 return options.some(b=>b.matrimonial===m&&b.individual===i)
}
export function chooseRooming(room,guests,previous=null){
 if(Number(guests)<=0)return {matrimonial:0,individual:0}
 const options=roomBedOptions(room)
 if(previous&&options.some(b=>bedKey(b)===bedKey(previous)))return {matrimonial:Number(previous.matrimonial),individual:Number(previous.individual)}
 return options[0]||{matrimonial:0,individual:0}
}

export function availableBedLayouts(capacity,existing=[]){
 const used=new Set(existing.map(bedKey));return possibleBeds(capacity).filter(b=>!used.has(bedKey(b)))
}
export function addBedLayout(capacity,existing,bed){
 if(!availableBedLayouts(capacity,existing).some(b=>bedKey(b)===bedKey(bed)))return existing
 return [...existing,{matrimonial:Number(bed.matrimonial),individual:Number(bed.individual)}]
}
export function primaryBedLayout(existing,key){
 const chosen=existing.find(b=>bedKey(b)===key);return chosen?[chosen,...existing.filter(b=>bedKey(b)!==key)]:existing
}

export function replaceBedLayout(capacity,existing,key,bed){if(!existing.some(b=>bedKey(b)===key))return existing;const others=existing.filter(b=>bedKey(b)!==key);if(!availableBedLayouts(capacity,others).some(b=>bedKey(b)===bedKey(bed)))return existing;return existing.map(b=>bedKey(b)===key?{matrimonial:Number(bed.matrimonial),individual:Number(bed.individual)}:b)}
