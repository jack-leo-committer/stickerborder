/* Cloudflare Pages Function: POST /api/checkout (creates Waffo Pancake hosted checkout session) */
import {
  cleanStr,
  generateExternalRef,
  getWaffoConfig,
  jsonResponse,
  signWaffoRequest
} from "../_lib/waffo.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function onRequestPost(context) {
  let payload = {};
  try {
    const raw = await context.request.text();
    if (raw) payload = JSON.parse(raw);
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400);
  }

  const cfg = getWaffoConfig(context.env);
  const rawEmail = cleanStr(payload && payload.email, 160).toLowerCase();
  const hasEmail = rawEmail.length > 0;
  if (hasEmail && (!EMAIL_RE.test(rawEmail) || rawEmail.length > 64)) {
    return jsonResponse({ ok: false, error: "invalid_email_or_too_long" }, 400);
  }
  const feature = cleanStr(payload && payload.feature, 80);

  if (!cfg.apiReady) {
    if (cfg.paymentLink) {
      return jsonResponse({ ok: true, mode: "payment_link", checkoutUrl: cfg.paymentLink });
    }
    return jsonResponse({
      ok: false,
      mode: "waitlist",
      configured: false,
      message: "Checkout is not yet configured; please join the early-bird waitlist."
    });
  }

  const externalRef = generateExternalRef();
  const requestOrigin = new URL(context.request.url).origin;
  const envOrigin = cleanStr(context.env && context.env.SITE_ORIGIN, 120).replace(/\/+$/, "");
  const origin = /^https:\/\//i.test(envOrigin)
    ? envOrigin
    : /^https:\/\//i.test(requestOrigin)
      ? requestOrigin
      : "https://stickerborder.pages.dev";

  const path = "/v1/actions/checkout/create-session";
  const bodyObj = {
    productId: cfg.productId,
    currency: "USD",
    successUrl: `${origin}/?checkout=success&ref=${externalRef}`,
    orderMerchantExternalId: externalRef,
    darkMode: true,
    allowPromotionCodes: true,
    expiresInSeconds: 3600,
    metadata: {
      plan: "pro-onetime",
      ref: externalRef,
      triggerFeature: feature || "Pro Pack"
    }
  };
  if (hasEmail) {
    bodyObj.buyerEmail = rawEmail;
  }

  const bodyStr = JSON.stringify(bodyObj);
  let authHeaders;
  try {
    const signed = await signWaffoRequest("POST", path, bodyStr, cfg.privateKey);
    authHeaders = {
      "Content-Type": "application/json",
      "X-Merchant-Id": cfg.merchantId,
      "X-Timestamp": signed.timestamp,
      "X-Signature": signed.signature
    };
  } catch (err) {
    return jsonResponse({ ok: false, error: "signing_failed" }, 500);
  }

  let upstream;
  try {
    upstream = await fetch(`${cfg.baseUrl}${path}`, {
      method: "POST",
      headers: authHeaders,
      body: bodyStr
    });
  } catch {
    return jsonResponse({ ok: false, error: "payment_gateway_unreachable" }, 502);
  }

  let upData = null;
  try {
    upData = await upstream.json();
  } catch {
    upData = null;
  }

  const session = (upData && upData.data && typeof upData.data === "object") ? upData.data : upData;
  if (!upstream.ok || !session || !session.checkoutUrl) {
    return jsonResponse({
      ok: false,
      error: "checkout_creation_failed",
      status: upstream.status
    }, 502);
  }

  const kv = context.env && context.env.STICKERBORDER_KV;
  if (kv) {
    try {
      await kv.put(
        `pending_ref:${externalRef}`,
        JSON.stringify({
          ref: externalRef,
          sessionId: session.sessionId || "",
          feature: feature || "Pro Pack",
          mode: cfg.environment,
          ts: new Date().toISOString()
        }),
        { expirationTtl: 86400 }
      );
    } catch {
      // Non-fatal; webhook still creates the license record cleanly
    }
  }

  return jsonResponse({
    ok: true,
    mode: "api",
    environment: cfg.environment,
    checkoutUrl: session.checkoutUrl,
    sessionId: session.sessionId || "",
    ref: externalRef
  });
}
