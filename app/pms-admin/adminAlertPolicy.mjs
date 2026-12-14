export const adminPriorityCount=(commercial,urgentSupport)=>Math.max(0,Number(commercial)||0)+Math.max(0,Number(urgentSupport)||0)
export const ADMIN_TONES=[["pulse","Pulso de administración"],["low","Triple tono grave"]]
export const normalizeAdminSound=v=>({enabled:v?.enabled!==false,tone:ADMIN_TONES.some(([id])=>id===v?.tone)?v.tone:"pulse",volume:Number.isFinite(v?.volume)?Math.max(0,Math.min(100,v.volume)):65})
export const adminSoundKey=uid=>"hl:admin-sound:v1:"+uid
export const adminSeenKey=uid=>"hl:admin-sound-seen:v1:"+uid
export function collectAdminEvents(notice,urgentNotice){return [...new Set([...(notice?.eventKeys||[]),...(urgentNotice?.eventKeys||[])].filter(x=>typeof x==="string"&&x.length<220))]}
export function consumeAdminEvents(previous,events){const known=new Set(Array.isArray(previous)?previous:[]),fresh=events.filter(k=>!known.has(k));return{fresh,seen:[...new Set([...known,...events])].slice(-500)}}
