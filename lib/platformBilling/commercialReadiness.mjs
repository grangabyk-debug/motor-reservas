import { subscriptionPreview } from "./estimate.mjs";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const id = v => typeof v === "string" && /^\d{1,16}$/.test(v);

// Separate commercial credentials; never fall back to the sandbox or hotel OAuth.
export async function liveReadiness(env, fetcher = fetch) {
  const token = env.HL_BILLING_MP_LIVE_ACCESS_TOKEN;
  const seller = env.HL_BILLING_MP_LIVE_SELLER_ID;
  const app = env.HL_BILLING_MP_LIVE_APP_ID;
  const configuration = {
    accessToken: Boolean(token), webhook: Boolean(env.HL_BILLING_MP_LIVE_WEBHOOK_SECRET),
    seller: id(seller), application: id(app)
  };
  const result = { configuration, sellerVerified: false, chargesEnabled: false };
  if (!Object.values(configuration).every(Boolean)) return { ...result, status: "not_configured" };
  if (!token.startsWith("APP_USR-") || token === env.HL_BILLING_MP_TEST_ACCESS_TOKEN ||
      seller === env.HL_BILLING_TEST_SELLER_ID || app === env.HL_BILLING_TEST_APP_ID ||
      env.HL_BILLING_MP_LIVE_WEBHOOK_SECRET === env.HL_BILLING_MP_TEST_WEBHOOK_SECRET)
    return { ...result, status: "unsafe_credentials" };
  try {
    const response = await fetcher("https://api.mercadopago.com/users/me", {
      method: "GET", headers: { Authorization: "Bearer " + token, Accept: "application/json" },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) return { ...result, status: "provider_unavailable" };
    const user = await response.json();
    const verified = String(user.id) === seller && user.site_id === "MLA" &&
      Array.isArray(user.tags) && !user.tags.includes("test_user");
    return { ...result, sellerVerified: verified, status: verified ? "seller_verified" : "seller_unverified" };
  } catch { return { ...result, status: "provider_unavailable" }; }
}

// Only for an authorized, durable commercial order, not a price supplied by a browser.
// A trial that already started in the PMS must not restart when the card is added.
export function prepareCommercialCheckout({ order, payerEmail, consent, now = Date.now() }) {
  if (!order || !uuid.test(order.id || "") || !uuid.test(order.propertyId || "") ||
      !uuid.test(order.subscriptionId || "") || consent?.orderId !== order.id ||
      consent?.confirmed !== true || consent?.amountCents !== order.amountCents ||
      consent?.currency !== "ARS" || consent?.cycle !== "monthly" ||
      !Number.isSafeInteger(order.amountCents) || order.amountCents <= 0 ||
      order.currency !== "ARS" || order.cycle !== "monthly" ||
      typeof payerEmail !== "string" || payerEmail.length > 254 ||
      !email.test(payerEmail) || /@testuser\.com$/i.test(payerEmail) ||
      !Number.isFinite(now)) throw Error("Contrato o consentimiento inválido.");
  const terms = subscriptionPreview({amount:order.amountCents/100,currency:order.currency,cycle:order.cycle});
  if (terms.recurringCents !== order.amountCents) throw Error("Importe inválido.");
  const trialEnd = order.trialEndsAt == null ? null : Date.parse(order.trialEndsAt);
  if (trialEnd !== null && (!Number.isFinite(trialEnd) || trialEnd > now + 14*86400000))
    throw Error("Fecha de prueba inválida.");
  const start = trialEnd !== null && trialEnd > now ? {start_date:new Date(trialEnd).toISOString()} : {};
  return {
    reason: "Habitación Llena - Starter", external_reference: "HL-SUB-"+order.id,
    payer_email: payerEmail, status: "pending",
    auto_recurring: {frequency:1,frequency_type:"months",currency_id:"ARS",transaction_amount:terms.recurringCents/100,...start},
    back_url:"https://www.habitacionllena.com/pms-next?view=subscription"
  };
}

// Never infer collected money from a contract or an authorized payment method.
export function summarizeContracts(properties) {
  if (!Array.isArray(properties)) throw Error("Respuesta comercial inválida.");
  return properties.map(p => {
    const sub = p.subscription;
    return {
      propertyId:p.id, name:p.name, rooms:p.rooms, accountEnabled:p.account_enabled===true,
      contract:sub ? {
        status:sub.status, cycle:sub.billing_cycle, currency:sub.price_currency,
        amount:sub.price_amount, roomLimit:sub.room_limit,
        trialEndsAt:sub.trial_ends_at, renewsAt:sub.renews_at, graceEndsAt:sub.grace_ends_at,
        providerLinked:Boolean(sub.external_subscription_ref)
      } : null
    };
  });
}
