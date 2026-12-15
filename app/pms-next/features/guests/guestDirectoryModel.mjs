const day=v=>String(v||"").slice(0,10)
const excluded=r=>r.no_show===true||["cancelada","fusionada","no_show","borrador","presupuesto"].includes(r.estado)
export function guestStayKind(r,today){
 if(r.no_show||r.estado==="no_show")return"no_show"
 if(excluded(r))return r.estado||"cancelada"
 if(r.estado==="alojado")return"inhouse"
 if(r.estado==="finalizada")return"completed"
 if(day(r.fecha_entrada)>=today)return"upcoming"
 return"pending"
}
export function guestHistory(reservations,id,today){
 return reservations.filter(r=>String(r.guest_profile_id)===String(id)).map(r=>({...r,stayKind:guestStayKind(r,today)})).sort((a,b)=>day(b.fecha_entrada).localeCompare(day(a.fecha_entrada))||String(b.id).localeCompare(String(a.id),undefined,{numeric:true}))
}
export function guestDirectoryRows(guests,query="",segment=null,order="name"){
 const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim(),q=norm(query),digits=q.replace(/\D/g,"")
 return guests.filter(g=>(!segment||segment.match(g))&&(!q||norm([g.full_name,g.email,g.phone,g.document_number,g.country,g.dominantChannel,...(g.tags||[])].join(" ")).includes(q)||(digits.length>=5&&String(g.phone||"").replace(/\D/g,"").includes(digits)))).sort((a,b)=>order==="stays"?(Number(b.stays)||0)-(Number(a.stays)||0)||norm(a.full_name).localeCompare(norm(b.full_name),"es"):order==="last"?day(b.lastStay).localeCompare(day(a.lastStay))||norm(a.full_name).localeCompare(norm(b.full_name),"es"):norm(a.full_name).localeCompare(norm(b.full_name),"es"))
}
