export function guestSelectionDraft(g){
 const parts=String(g?.full_name||"").trim().split(/\s+/)
 return {guestProfileId:g.id,guestProfileName:g.full_name,guestProfileStatus:g.status,firstName:parts.shift()||"",lastName:parts.join(" "),email:g.email||"",phone:g.phone||"",country:g.country||"",document:g.document_number||"",province:g.province||"",address:g.address||""}
}
export function guestSelectionPayload(draft){
 if(!draft.guestProfileId)return {}
 const current=[draft.firstName,draft.lastName].map(v=>String(v||"").trim()).filter(Boolean).join(" ")
 if(current!==String(draft.guestProfileName||"").trim().replace(/\s+/g," "))throw Error("La identidad del titular cambió. Desvinculá el perfil y elegí nuevamente el huésped.")
 if(draft.guestProfileStatus==="restricted")throw Error("El perfil está restringido. Revisalo en Huéspedes antes de reservar.")
 return {guest_profile_id:draft.guestProfileId}
}
