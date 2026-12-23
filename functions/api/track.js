/* Cloudflare Pages Function: POST /api/track (privacy-first daily aggregate counter, zero PII) */
const ALLOWED_EVENTS = new Set([
  "page_view",
  "sticker_uploaded",
  "sticker_exported",
  "pro_intent_click",
  "waitlist_submitted"
]);

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function cleanStr(val, maxLen) {
  return String(val || "").trim().slice(0, maxLen);
}

export async function onRequestPost(context) {
  let payload;
  try {
    payload = await context.request.json();
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400);
  }

  const event = cleanStr(payload && payload.event, 40);
  if (!ALLOWED_EVENTS.has(event)) {
    return jsonResponse({ ok: false, error: "invalid_event" }, 400);
  }

  const kv = context.env && context.env.STICKERBORDER_KV;
  if (!kv) {
    return jsonResponse({ ok: false, error: "storage_not_bound" }, 503);
  }

  const day = new Date().toISOString().slice(0, 10);
  const country = cleanStr(context.request.cf && context.request.cf.country, 8) || "XX";
  const feature = cleanStr(payload && payload.feature, 80);

  const statsKey = `stats:${day}`;
  let stats = { date: day, events: {}, countries: {}, proFeatures: {} };
  try {
    const existing = await kv.get(statsKey, { type: "json" });
    if (existing && typeof existing === "object") {
      stats = {
        date: day,
        events: existing.events || {},
        countries: existing.countries || {},
        proFeatures: existing.proFeatures || {}
      };
    }
  } catch {
    // Proceed with fresh daily stats object
  }

  stats.events[event] = (stats.events[event] || 0) + 1;
  if (event === "page_view") {
    stats.countries[country] = (stats.countries[country] || 0) + 1;
  }
  if (event === "pro_intent_click" && feature) {
    stats.proFeatures[feature] = (stats.proFeatures[feature] || 0) + 1;
  }

  await kv.put(statsKey, JSON.stringify(stats));
  return jsonResponse({ ok: true });
}
