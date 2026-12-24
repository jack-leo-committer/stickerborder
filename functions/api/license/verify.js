/* Cloudflare Pages Function: POST /api/license/verify (key, checkout ref, or orderId+email) */
import { cleanStr, jsonResponse } from "../../_lib/waffo.js";

export async function onRequestPost(context) {
  let payload = {};
  try {
    const raw = await context.request.text();
    if (raw) payload = JSON.parse(raw);
  } catch {
    return jsonResponse({ ok: false, active: false, error: "invalid_json" }, 400);
  }

  const kv = context.env && context.env.STICKERBORDER_KV;
  if (!kv) {
    return jsonResponse({ ok: false, active: false, error: "storage_not_bound" }, 503);
  }

  const key = cleanStr(payload && payload.key, 64).toUpperCase();
  const ref = cleanStr(payload && payload.ref, 128).toUpperCase();
  const orderId = cleanStr(payload && payload.orderId, 128);
  const email = cleanStr(payload && payload.email, 160).toLowerCase();

  if (!key && !ref && !(orderId && email)) {
    return jsonResponse({ ok: false, active: false, error: "missing_lookup_field" }, 400);
  }

  if (key) {
    const rec = await kv.get(`license:${key}`, { type: "json" });
    if (!rec) return jsonResponse({ ok: false, active: false, error: "not_found" });
    if (!rec.active) return jsonResponse({ ok: false, active: false, error: "revoked" });
    return jsonResponse({ ok: true, active: true, key: rec.key, orderId: rec.orderId, mode: rec.mode });
  }

  if (ref) {
    const refRec = await kv.get(`ref:${ref}`, { type: "json" });
    if (!refRec) {
      return jsonResponse({ ok: false, active: false, pending: true });
    }
    if (!refRec.active) {
      return jsonResponse({ ok: false, active: false, error: "revoked" });
    }
    return jsonResponse({ ok: true, active: true, key: refRec.key, orderId: refRec.orderId });
  }

  // orderId + email verification
  const ordRec = await kv.get(`order:${orderId}`, { type: "json" });
  if (!ordRec || !ordRec.buyerEmail || ordRec.buyerEmail.toLowerCase() !== email) {
    return jsonResponse({ ok: false, active: false, error: "not_found" });
  }
  if (!ordRec.active) {
    return jsonResponse({ ok: false, active: false, error: "revoked" });
  }
  return jsonResponse({ ok: true, active: true, key: ordRec.key, orderId: ordRec.orderId, mode: ordRec.mode });
}
