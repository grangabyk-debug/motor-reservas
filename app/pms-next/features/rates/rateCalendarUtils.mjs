export const DAY=86400000
export function iso(date){return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,10)}
export function startOfDay(value){const d=new Date(value);d.setHours(0,0,0,0);return d}
export function addDays(date,n){return new Date(date.getTime()+n*DAY)}
export function firstOfMonth(value,offset=0){const d=new Date(value);return new Date(d.getFullYear(),d.getMonth()+offset,1)}
export function lastOfMonth(value){return new Date(value.getFullYear(),value.getMonth()+1,0)}
export function dateLabel(value){return new Intl.DateTimeFormat("es-AR",{day:"2-digit",month:"short"}).format(new Date(`${value}T12:00:00`))}
export function percentagePrice(value,percent,roundUp){const calculated=Number(value||0)*(1+Number(percent||0)/100);return Math.max(0,roundUp?Math.ceil(calculated):Math.round(calculated*100)/100)}
export const roomType=room=>String(room?.tipo||"Sin categoría").trim()||"Sin categoría"
