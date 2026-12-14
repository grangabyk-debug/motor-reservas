import{preparePendingSubscription,matchPendingSubscription}from"./mercadoPagoTest.mjs"
const id=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(v)
const numberId=v=>/^\d{1,16}$/.test(String(v??""))
export const TEST_CONTRACT=Object.freeze({amount:59900,currency:"ARS",cycle:"monthly"})
export function sandboxConfig(env){
 if(env.HL_BILLING_TEST_ENABLED!=="true")return null
 const seller=env.HL_BILLING_TEST_SELLER_ID,buyer=env.HL_BILLING_TEST_BUYER_ID,app=env.HL_BILLING_TEST_APP_ID,email=env.HL_BILLING_TEST_BUYER_EMAIL,token=env.HL_BILLING_MP_TEST_ACCESS_TOKEN,buyerToken=env.HL_BILLING_TEST_BUYER_VERIFY_TOKEN
 if(![seller,buyer,app].every(numberId)||seller===buyer||!/^[-a-z0-9_.+]+@testuser\.com$/i.test(email||"")||!token||(buyerToken?token===buyerToken:env.HL_BILLING_TEST_BUYER_ATTESTED!=="true"))return null
 try{const url=new URL(env.HL_BILLING_SANDBOX_SUPABASE_URL),prod=new URL(env.NEXT_PUBLIC_SUPABASE_URL);if(url.protocol!=="https:"||!url.hostname.endsWith(".supabase.co")||url.hostname!==env.HL_BILLING_SANDBOX_PROJECT_REF+".supabase.co"||url.hostname===prod.hostname||url.pathname!=="/"||url.username||url.password||url.search||url.hash||url.port||!env.HL_BILLING_SANDBOX_SERVICE_ROLE_KEY||[env.SUPABASE_SECRET_KEY,env.SUPABASE_SERVICE_ROLE_KEY].filter(Boolean).includes(env.HL_BILLING_SANDBOX_SERVICE_ROLE_KEY))return null;return {seller,buyer,app,email,token,buyerToken:buyerToken||null,buyerAttested:env.HL_BILLING_TEST_BUYER_ATTESTED==="true",dbUrl:url.origin,dbKey:env.HL_BILLING_SANDBOX_SERVICE_ROLE_KEY}}catch{return null}
}
export async function providerGet(path,token,fetcher=fetch){
 const r=await fetcher("https://api.mercadopago.com"+path,{method:"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000)})
 if(!r.ok)throw Error("provider_read_failed")
 return r.json()
}
export async function verifyTestPair(config,fetcher=fetch){
 const seller=await providerGet("/users/me",config.token,fetcher)
 if(String(seller.id)!==config.seller||seller.site_id!=="MLA"||!Array.isArray(seller.tags)||!seller.tags.includes("test_user"))return false
 // The hosted test checkout does not require a buyer API token. The operator must
 // explicitly attest the exact buyer ID and email from the provider test account.
 // Mercado Pago independently rejects mixing real and test users. Still verify
 // the exact returned payer, collector, application and contract before exposing any link.
 if(!config.buyerToken)return config.buyerAttested===true
 const buyer=await providerGet("/users/me",config.buyerToken,fetcher)
 return String(buyer.id)===config.buyer&&buyer.site_id==="MLA"&&Array.isArray(buyer.tags)&&buyer.tags.includes("test_user")&&typeof buyer.email==="string"&&buyer.email.toLowerCase()===config.email.toLowerCase()
}
const belongs=(r,c,reference)=>String(r.collector_id)===c.seller&&String(r.payer_id)===c.buyer&&String(r.application_id)===c.app&&r.external_reference===reference
export async function createTestCheckout({config,actor,confirmed,ledger,fetcher=fetch}){
 if(!config||confirmed!==true)return {status:"disabled_or_unconfirmed"}
 if(!await verifyTestPair(config,fetcher))return {status:"identity_unverified"}
 const attempt=await ledger.claim({actor,seller:config.seller,buyer:config.buyer,amountCents:TEST_CONTRACT.amount*100})
 if(!attempt)return {status:"existing_attempt"}
 const body=preparePendingSubscription({contract:TEST_CONTRACT,payerEmail:config.email,reference:"HL-TEST-"+attempt,confirmed:true})
 let state="uncertain",providerId=null,checkout=null
 try{const r=await fetcher("https://api.mercadopago.com/preapproval",{method:"POST",headers:{Authorization:"Bearer "+config.token,"Content-Type":"application/json","X-Idempotency-Key":attempt},body:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(10000)})
 if(r.ok){const data=await r.json();if(matchPendingSubscription(data,body)&&belongs(data,config,body.external_reference)){state="pending";providerId=data.id;checkout=data.init_point}else console.warn("hl_test_checkout_response_mismatch",{status:r.status,sellerMatch:String(data?.collector_id)===config.seller,buyerMatch:String(data?.payer_id)===config.buyer,appMatch:String(data?.application_id)===config.app,contractMatch:matchPendingSubscription(data,body)})}else console.warn("hl_test_checkout_provider_http",{status:r.status})
 // Any unconfirmed outcome remains locked, including provider 4xx, until reviewed.
 }catch{}
 await ledger.finish(attempt,state,providerId)
 return {status:state,attemptId:attempt,...(checkout?{checkout}: {})}
}
export async function readTestSubscription({config,attempt,fetcher=fetch}){
 if(!config||!id(attempt?.provider_id)||String(attempt.seller_id)!==config.seller||String(attempt.buyer_id)!==config.buyer||attempt.amount_cents!==TEST_CONTRACT.amount*100)throw Error("invalid_attempt")
 if(!await verifyTestPair(config,fetcher))throw Error("identity_unverified")
 const r=await providerGet("/preapproval/"+encodeURIComponent(attempt.provider_id),config.token,fetcher)
 if(r.id!==attempt.provider_id||!belongs(r,config,"HL-TEST-"+attempt.id)||r.auto_recurring?.currency_id!=="ARS"||Number(r.auto_recurring?.transaction_amount)!==TEST_CONTRACT.amount||r.auto_recurring?.frequency!==1||r.auto_recurring?.frequency_type!=="months"||!["pending","authorized","paused","cancelled"].includes(r.status))throw Error("subscription_mismatch")
 const expected=preparePendingSubscription({contract:TEST_CONTRACT,payerEmail:config.email,reference:"HL-TEST-"+attempt.id,confirmed:true})
 if(r.status==="pending")return {subscriptionStatus:r.status,nextPaymentDate:r.next_payment_date||null,checkout:matchPendingSubscription(r,expected)?r.init_point:null,payments:[],complete:false,testOnly:true}
 const result=await providerGet("/authorized_payments/search?preapproval_id="+encodeURIComponent(r.id)+"&limit=15",config.token,fetcher)
 if(!Array.isArray(result.results)||result.results.length>15)throw Error("invalid_charges")
 const payments=[]
 for(const charge of result.results){
 if(!numberId(charge.id)||charge.preapproval_id!==r.id)throw Error("charge_mismatch")
 const paymentId=charge.payment?.id??charge.payment_id
 if(!paymentId){payments.push({chargeId:String(charge.id),state:"unconfirmed"});continue}
 if(!numberId(paymentId))throw Error("invalid_payment")
 const p=await providerGet("/v1/payments/"+paymentId,config.token,fetcher)
 if(String(p.id)!==String(paymentId)||String(p.collector_id)!==config.seller||String(p.payer?.id)!==config.buyer||p.currency_id!=="ARS")throw Error("payment_mismatch")
 const validationOnly=p.description==="Recurring payment validation"
 const amountMatches=Number(p.transaction_amount)===TEST_CONTRACT.amount
 const state=validationOnly?"validation_only":!amountMatches?"amount_review":p.status==="approved"?(Number(p.transaction_amount_refunded||0)>0?"refunded_or_partial":"approved"):["rejected","cancelled","refunded","charged_back","pending","in_process","in_mediation","authorized"].includes(p.status)?p.status:"unconfirmed"
 payments.push({chargeId:String(charge.id),paymentId:String(paymentId),state,amount:Number(p.transaction_amount)})
 }
 const checkout=null
 return {subscriptionStatus:r.status,nextPaymentDate:r.next_payment_date||null,checkout,payments,complete:Number(result.paging?.total??result.results.length)<=result.results.length,testOnly:true}
}

// Recovery is read-only, even if a matching remote subscription is found.
// A search without a result does not authorize a new POST or prove nonexistence.
export async function inspectUncertainAttempt({config,attempt,fetcher=fetch,includeProviderId=false}){
 if(!config||!["uncertain","claimed"].includes(attempt?.state)||!id(attempt.id)||String(attempt.seller_id)!==config.seller||String(attempt.buyer_id)!==config.buyer||attempt.amount_cents!==TEST_CONTRACT.amount*100)return {status:"invalid_attempt"}
 try{
 if(!await verifyTestPair(config,fetcher))return {status:"identity_unverified"}
 const reference="HL-TEST-"+attempt.id,matches=[]
 let complete=false
 for(let offset=0;offset<100;offset+=20){
 const page=await providerGet("/preapproval/search?"+new URLSearchParams({payer_email:config.email,offset:String(offset),limit:"20"}),config.token,fetcher)
 if(!Array.isArray(page.results)||page.results.length>20)return {status:"search_unavailable"}
 const total=page.paging?.total
 if(!Number.isSafeInteger(total)||total<offset+page.results.length)return {status:"search_unavailable"}
 for(const item of page.results)if(item.external_reference===reference)matches.push(item)
 if(offset+page.results.length>=total){complete=true;break}
 if(page.results.length!==20)return {status:"search_unavailable"}
 }
 if(!complete)return {status:"search_incomplete"}
 if(!matches.length)return {status:"not_found"}
 if(matches.length!==1||!id(matches[0].id))return {status:"multiple_or_invalid"}
 const r=await providerGet("/preapproval/"+encodeURIComponent(matches[0].id),config.token,fetcher)
 if(r.external_reference!==reference||r.id!==matches[0].id)return {status:"search_unavailable"}
 const expected=preparePendingSubscription({contract:TEST_CONTRACT,payerEmail:config.email,reference,confirmed:true})
 const checks={seller:String(r.collector_id)===config.seller,buyer:String(r.payer_id)===config.buyer,application:String(r.application_id)===config.app,terms:r.auto_recurring?.currency_id==="ARS"&&Number(r.auto_recurring?.transaction_amount)===TEST_CONTRACT.amount&&r.auto_recurring?.frequency===1&&r.auto_recurring?.frequency_type==="months",pending:r.status==="pending",checkout:matchPendingSubscription(r,expected)}
 const matched=Object.values(checks).every(Boolean)
 return {status:matched?"matched_pending":"found_review_required",checks,...(matched&&includeProviderId?{providerId:r.id}:{})}
 }catch{return {status:"search_unavailable"}}
}

 // Adopt only the existing, fully verified subscription; provider access is GET-only.
export async function recoverTestCheckout({config,attempt,confirmed,ledger,fetcher=fetch}){
 if(confirmed!==true||attempt?.state!=="uncertain"||attempt.provider_id!==null)return {status:"recovery_blocked"}
 const result=await inspectUncertainAttempt({config,attempt,fetcher,includeProviderId:true})
 if(result.status!=="matched_pending"||!id(result.providerId))return {status:"recovery_blocked"}
 const adopted=await ledger.adopt(attempt,result.providerId)
 return {status:adopted===true?"recovered":"recovery_blocked"}
}
