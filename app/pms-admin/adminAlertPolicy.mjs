export const ADMIN_REMINDER_MS=3*60_000
export const adminPriorityCount=(commercial,urgentSupport)=>Math.max(0,Number(commercial)||0)+Math.max(0,Number(urgentSupport)||0)
export function adminRingDue({enabled,pending,last,now,force=false}){
 return Boolean(enabled&&pending>0&&(force||last===null||now-last>=ADMIN_REMINDER_MS))
}
