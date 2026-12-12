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
