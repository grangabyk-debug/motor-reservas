// The total includes everyone; only adults and children above the hotel limit take a bed.
export function validChildAges(ages,children){
 return Array.isArray(ages)&&ages.length===children&&ages.every(age=>Number.isInteger(age)&&age>=0&&age<216)
}
export function bookingParty(guests,children,ages,limit){
 if(!Number.isInteger(guests)||guests<1||guests>20||!Number.isInteger(children)||children<0||children>=guests||!validChildAges(ages,children)||!Number.isInteger(limit)||limit< -1||limit>215)return null
 const adults=guests-children,shared=ages.filter(age=>age<=limit).length
 if(shared>adults)return null
 return {guests,adults,children,shared,places:guests-shared,paidChildren:children-shared}
}
export const resizeAges=(ages,count)=>Array.from({length:count},(_,i)=>ages?.[i]??null)
export function publicSearchParams(form,filter,split){
 const params=new URLSearchParams({check_in:form.checkIn,check_out:form.checkOut,guests:String(form.guests),promo_code:form.promoCode||""})
 if(split)params.set("child_ages_months",JSON.stringify(filter.childAges||[]))
 return params
}
