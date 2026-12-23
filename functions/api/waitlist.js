/* Cloudflare Pages Function: POST /api/waitlist ($0 KV storage, zero third-party deps) */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

  const email = cleanStr(payload && payload.email, 160).toLowerCase();
  if (!EMAIL_RE.test(email)) {
    return jsonResponse({ ok: false, error: "invalid_email" }, 400);
  }

  const triggerFeature = cleanStr(payload && payload.triggerFeature, 80);
  const rawFeatures = Array.isArray(payload && payload.requestedFeatures)
    ? payload.requestedFeatures
    : [];
  const requestedFeatures = rawFeatures
    .slice(0, 5)
    .map((f) => cleanStr(f, 80))
    .filter(Boolean);

  const kv = context.env && context.env.STICKERBORDER_KV;
  if (!kv) {
    return jsonResponse({ ok: false, error: "storage_not_bound" }, 503);
  }

  const now = new Date();
  const iso = now.toISOString();
  const day = iso.slice(0, 10);
  const country = cleanStr(context.request.cf && context.request.cf.country, 8) || "XX";
  const randBytes = new Uint8Array(4);
  crypto.getRandomValues(randBytes);
  const randId = Array.from(randBytes, (b) => b.toString(16).padStart(2, "0")).join("");

  const recordKey = `waitlist:${iso}:${randId}`;
  const record = {
    email,
    triggerFeature,
    requestedFeatures,
    country,
    ts: iso
  };

  await kv.put(recordKey, JSON.stringify(record));

  // Increment daily aggregate counter (no email/PII stored in stats key)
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

  stats.events.waitlist_submitted = (stats.events.waitlist_submitted || 0) + 1;
  stats.countries[country] = (stats.countries[country] || 0) + 1;
  if (triggerFeature) {
    stats.proFeatures[triggerFeature] = (stats.proFeatures[triggerFeature] || 0) + 1;
  }
  await kv.put(statsKey, JSON.stringify(stats));

  return jsonResponse({ ok: true, stored: true });
}
