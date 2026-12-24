/* Cloudflare Pages Function: GET /api/billing/status (public non-secret status) */
import { getWaffoConfig, jsonResponse } from "../../_lib/waffo.js";

export async function onRequestGet(context) {
  const cfg = getWaffoConfig(context.env);
  return jsonResponse({
    ok: true,
    paymentEnabled: cfg.apiReady || Boolean(cfg.paymentLink),
    mode: cfg.mode,
    environment: cfg.environment,
    price: {
      launch: "$6.90",
      regular: "$12.90",
      currency: "USD",
      billingCycle: "one-time"
    }
  });
}
