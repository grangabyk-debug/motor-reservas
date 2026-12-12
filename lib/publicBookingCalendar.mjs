// Calendar helpers use UTC dates to avoid local DST arithmetic.
export const monthKey=value=>String(value||"").slice(0,7)
export const monthShift=(month,delta)=>{const [year,m]=month.split("-").map(Number);return new Date(Date.UTC(year,m-1+delta,1)).toISOString().slice(0,7)}
export const datePlus=(date,n)=>{const d=new Date(date+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
export function monthCells(month){const [y,m]=month.split("-").map(Number),offset=(new Date(Date.UTC(y,m-1,1)).getUTCDay()+6)%7,count=new Date(Date.UTC(y,m,0)).getUTCDate();return [...Array(offset).fill(null),...Array.from({length:count},(_,i)=>month+"-"+String(i+1).padStart(2,"0")), ...Array((7-(offset+count)%7)%7).fill(null)]}
export function calendarOption(day,category=""){const options=(day?.options||[]).filter(o=>(!category||o.type===category)&&Number.isFinite(Number(o.price))&&o.price!==null);return options.reduce((best,o)=>!best||Number(o.price)<Number(best.price)?o:best,null)}
export function calendarBest(days,category=""){const prices=days.map(day=>calendarOption(day,category)).filter(Boolean).map(o=>Number(o.price));return prices.length?Math.min(...prices):null}
export function dateInRange(date,min,max){return Boolean(date&&(!min||date>=min)&&(!max||date<=max))}
export function calendarSelection(date,length){return {checkIn:date,checkOut:datePlus(date,length)}}
