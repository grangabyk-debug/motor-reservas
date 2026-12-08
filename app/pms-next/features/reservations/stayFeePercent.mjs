// Zero is a valid configured charge, not an absent setting.
export function stayFeePercent(value){
 const n=typeof value==="number"?value:typeof value==="string"&&value.trim()!==""?Number(value):NaN;
 return Number.isFinite(n)?Math.max(0,Math.min(100,n)):35;
}
