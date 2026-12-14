import{handleWebhookProbe}from"../../../../../../lib/platformBilling/webhookProbe.mjs"
export const runtime="nodejs",dynamic="force-dynamic"
export async function GET(){return Response.json({service:"billing-webhook",mode:"diagnostic_only",chargesEnabled:false},{headers:{"Cache-Control":"no-store"}})}
export async function POST(request){return handleWebhookProbe(request,{secret:process.env.HL_BILLING_MP_TEST_WEBHOOK_SECRET,onAccepted:type=>console.info("hl_billing_webhook_probe_received",type)})}
