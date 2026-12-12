export function replacementOptions(policies,currentId){return (policies||[]).filter(row=>row.id!==currentId&&row.active===true&&row.visible_in_booking_engine===true&&!row.archived_at)}
export function requiresPolicyReplacement(baseline,form,removing=false){return Boolean(baseline?.is_default&&(removing||!form?.is_default||form.active===false||form.visible_in_booking_engine===false))}
export const NO_DEFAULT="__none__"
export function validReplacement(options,id){return id===NO_DEFAULT||Boolean(id&&options.some(row=>row.id===id))}
