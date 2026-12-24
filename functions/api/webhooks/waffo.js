/* Cloudflare Pages Function: POST /api/webhooks/waffo (raw body RSA-SHA256 verification) */
import {
  cleanStr,
  generateLicenseKey,
  getWaffoConfig,
  jsonResponse,
  sha256Hex,
  verifyWaffoWebhook
} from "../../_lib/waffo.js";

export async function onRequestPost(context) {
  const cfg = getWaffoConfig(context.env);
  const kv = context.env && context.env.STICKERBORDER_KV;

  if (!cfg.webhookPublicKey || !kv) {
    return jsonResponse({ ok: false, error: "webhook_not_configured" }, 503);
  }

  // Always read raw unmodified request body before JSON parsing
  const rawBody = await context.request.text();
  const sigHeader = context.request.headers.get("X-Waffo-Signature") || "";

  const verifyRes = await verifyWaffoWebhook(rawBody, sigHeader, cfg.webhookPublicKey);
  if (!verifyRes.valid) {
    return jsonResponse({ ok: false, error: "invalid_signature", reason: verifyRes.reason }, 401);
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400);
  }

  const eventType = cleanStr(event && event.eventType, 80);
  const eventId = cleanStr(event && event.eventId, 128) || cleanStr(event && event.id, 128);
  const eventMode = cleanStr(event && event.mode, 16).toLowerCase();
  const eventStoreId = cleanStr(event && event.storeId, 128);

  if (!eventType || !eventId) {
    return jsonResponse({ ok: false, error: "missing_event_identity" }, 400);
  }
  if (eventMode && eventMode !== cfg.environment) {
    return jsonResponse({ ok: false, error: "environment_mismatch" }, 403);
  }
  if (cfg.storeId && eventStoreId && eventStoreId !== cfg.storeId) {
    return jsonResponse({ ok: false, error: "store_mismatch" }, 403);
  }

  const dedupeKey = `wh_evt:${eventType}:${eventId}`;
  const already = await kv.get(dedupeKey);
  if (already) {
    return jsonResponse({ ok: true, duplicate: true });
  }

  const data = (event && event.data) || {};
  const orderId = cleanStr(data.orderId, 128);
  const buyerEmail = cleanStr(data.buyerEmail, 160).toLowerCase();
  const externalRef = cleanStr(
    data.orderMerchantExternalId || (data.orderMetadata && data.orderMetadata.ref),
    128
  );
  const nowIso = new Date().toISOString();
  const day = nowIso.slice(0, 10);

  if (eventType === "order.completed") {
    if (!orderId) {
      return jsonResponse({ ok: false, error: "missing_order_id" }, 400);
    }

    let orderRec = null;
    try {
      orderRec = await kv.get(`order:${orderId}`, { type: "json" });
    } catch {
      orderRec = null;
    }

    const licenseKey = (orderRec && orderRec.key) || generateLicenseKey();
    const record = {
      key: licenseKey,
      orderId,
      ref: externalRef,
      buyerEmail,
      amount: cleanStr(data.amount || data.chargedAmount || data.total, 32),
      currency: cleanStr(data.currency, 8) || "USD",
      mode: eventMode || cfg.environment,
      active: true,
      createdAt: (orderRec && orderRec.createdAt) || nowIso,
      updatedAt: nowIso
    };

    await kv.put(`license:${licenseKey}`, JSON.stringify(record));
    await kv.put(`order:${orderId}`, JSON.stringify(record));
    if (externalRef) {
      await kv.put(`ref:${externalRef}`, JSON.stringify({ key: licenseKey, orderId, active: true, updatedAt: nowIso }));
    }
    if (buyerEmail) {
      const emailHash = await sha256Hex(buyerEmail);
      await kv.put(`buyer:${emailHash}`, JSON.stringify({ key: licenseKey, orderId, active: true, updatedAt: nowIso }));
    }

    // Increment daily aggregate counter (zero PII)
    const statsKey = `stats:${day}`;
    let stats = { date: day, events: {}, countries: {}, pages: {}, referrers: {}, proFeatures: {} };
    try {
      const existing = await kv.get(statsKey, { type: "json" });
      if (existing && typeof existing === "object") {
        stats = {
          date: day,
          events: existing.events || {},
          countries: existing.countries || {},
          pages: existing.pages || {},
          referrers: existing.referrers || {},
          proFeatures: existing.proFeatures || {}
        };
      }
    } catch {
      // Fresh daily stats
    }
    stats.events.pro_purchased = (stats.events.pro_purchased || 0) + 1;
    await kv.put(statsKey, JSON.stringify(stats));
    await kv.put(dedupeKey, JSON.stringify({ ok: true, eventType, ts: nowIso }));

    return jsonResponse({ ok: true, eventType, orderId });
  }

  if (eventType === "refund.succeeded" || eventType === "chargeback.filed") {
    if (orderId) {
      const orderRec = await kv.get(`order:${orderId}`, { type: "json" });
      if (orderRec && orderRec.key) {
        orderRec.active = false;
        orderRec.revokedReason = eventType;
        orderRec.revokedAt = nowIso;
        orderRec.updatedAt = nowIso;
        await kv.put(`license:${orderRec.key}`, JSON.stringify(orderRec));
        await kv.put(`order:${orderId}`, JSON.stringify(orderRec));
        if (orderRec.ref) {
          await kv.put(`ref:${orderRec.ref}`, JSON.stringify({ key: orderRec.key, orderId, active: false, revokedReason: eventType, updatedAt: nowIso }));
        }
        if (orderRec.buyerEmail) {
          const emailHash = await sha256Hex(orderRec.buyerEmail);
          await kv.put(`buyer:${emailHash}`, JSON.stringify({ key: orderRec.key, orderId, active: false, updatedAt: nowIso }));
        }
      }
    }
    await kv.put(dedupeKey, JSON.stringify({ ok: true, eventType, ts: nowIso }));
    return jsonResponse({ ok: true, eventType });
  }

  await kv.put(dedupeKey, JSON.stringify({ ok: true, ignored: true, eventType, ts: nowIso }));
  return jsonResponse({ ok: true, ignored: true, eventType });
}
