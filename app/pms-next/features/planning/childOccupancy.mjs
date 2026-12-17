export const totalPeople=d=>Number(d.guests||0)+Number(d.sharedCount||0)
export const validAges=d=>!d.childAges?.length||(Number.isInteger(d.freeMonths)&&d.childAges.every(m=>Number.isInteger(m)&&m>=0&&m<216))
export function party(d,adults,ages,limit){
 const sharedCount=ages.filter(m=>Number.isInteger(m)&&m<=limit).length
 const minorCount=ages.length-sharedCount
 return {...d,childAges:ages,freeMonths:limit,sharedCount,minorCount,guests:adults+minorCount,minorLayout:null,roomMinors:{},planKey:null,explicitPlans:{},planReview:[]}
}
export function recordChildren(d,details){
 if(!d.childAges?.length||d.quoteId)return 0
 if(!validAges(d))throw Error("Completá todas las edades de los menores.")
 const shared=d.childAges.filter(m=>m<=d.freeMonths),paid=d.childAges.filter(m=>m>d.freeMonths)
 const free=shared.length
 for(const line of details){
  const minors=Number(line.menores||0),adults=line.huespedes-minors
  if(minors>paid.length||adults<0)throw Error("Revisá los menores con plaza de cada habitación.")
  const sharing=shared.splice(0,adults)
  Object.assign(line,{adultos:adults,menores:minors+sharing.length,huespedes:line.huespedes+sharing.length,shared_children:sharing.length,child_ages_months:[...paid.splice(0,minors),...sharing]})
 }
 if(paid.length||shared.length||free!==d.sharedCount)throw Error("Revisá las edades y la distribución. Cada menor sin plaza necesita un adulto.")
 return free
}
