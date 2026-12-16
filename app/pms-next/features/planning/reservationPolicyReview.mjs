// Preview-only financial guidance: no payment, authorization, retention or deadline is inferred.
const round=value=>Math.round((value+Number.EPSILON)*100)/100
export function policyReview(policy,total){
 if(!policy||!Number.isFinite(total)||total<0)return null
 const required=policy.prepayment_required===true
 const percent=Number(policy.prepayment_percent)
 const valid=!required||(Number.isFinite(percent)&&percent>=0&&percent<=100)
 const deposit=required&&valid?round(total*percent/100):null
 return {required,valid,percent:required&&valid?percent:null,deposit,remaining:valid?round(total-(deposit||0)):null,total}
}
export function explicitPolicy(policies,id){return (policies||[]).find(p=>p.active!==false&&String(p.id)===String(id))||null}
export function policyTermsKey(p){return p?JSON.stringify([p.id,p.name,p.description,p.policy_type,p.currency,p.cancellation_rules||[],p.no_show_rule||null,p.early_checkout_rule||null,Boolean(p.prepayment_required),Number(p.prepayment_percent)||0]):null}
