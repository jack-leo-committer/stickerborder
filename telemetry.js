/* StickerBorder shared privacy-first telemetry (zero PII, cookie-free) */
(function () {
  "use strict";

  var CFG = window.SITE_CONFIG || {};
  var EVENTS_STORAGE_KEY = "stickerborder_events_v1";
  var initialized = false;
  var pageViewSent = false;

  function getExternalReferrerHost() {
    var raw = document.referrer || "";
    if (!raw) return "direct";
    try {
      var u = new URL(raw);
      var host = (u.hostname || "").toLowerCase().replace(/^www\./, "");
      var own = (location.hostname || "").toLowerCase().replace(/^www\./, "");
      if (!host || host === own) return "direct";
      return host.slice(0, 80);
    } catch (_) {
      return "direct";
    }
  }

  function initProviders() {
    if (initialized) return;
    initialized = true;

    if (CFG.cfBeaconToken && /^[a-f0-9]{24,48}$/i.test(CFG.cfBeaconToken)) {
      var cf = document.createElement("script");
      cf.defer = true;
      cf.src = "https://static.cloudflareinsights.com/beacon.min.js";
      cf.setAttribute("data-cf-beacon", JSON.stringify({ token: CFG.cfBeaconToken }));
      document.head.appendChild(cf);
    }

    if (CFG.ga4MeasurementId && /^G-[A-Z0-9]+$/i.test(CFG.ga4MeasurementId)) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () {
        window.dataLayer.push(arguments);
      };
      window.gtag("js", new Date());
      window.gtag("config", CFG.ga4MeasurementId, { anonymize_ip: true });
      var s = document.createElement("script");
      s.async = true;
      s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(CFG.ga4MeasurementId);
      document.head.appendChild(s);
    }

    if (CFG.clarityProjectId && /^[a-z0-9]+$/i.test(CFG.clarityProjectId)) {
      (function (c, l, a, r, i, t, y) {
        c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
        t = l.createElement(r); t.async = 1; t.src = "https://www.clarity.ms/tag/" + i;
        y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y);
      })(window, document, "clarity", "script", CFG.clarityProjectId);
    }
  }

  function track(name, params) {
    if (!name) return;
    if (name === "page_view") {
      if (pageViewSent) return;
      pageViewSent = true;
    }

    var safeParams = params || {};
    var pagePath = safeParams.page || location.pathname || "/";
    var refHost = safeParams.referrer || getExternalReferrerHost();

    try {
      var list = JSON.parse(localStorage.getItem(EVENTS_STORAGE_KEY) || "[]");
      list.push({ name: name, page: pagePath, params: safeParams, ts: new Date().toISOString() });
      if (list.length > 100) list = list.slice(-100);
      localStorage.setItem(EVENTS_STORAGE_KEY, JSON.stringify(list));
    } catch (_) {
      // Ignore storage errors in private mode
    }

    if (typeof window.gtag === "function") {
      window.gtag("event", name, safeParams);
    }

    if (CFG.trackEndpoint) {
      try {
        fetch(CFG.trackEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            event: name,
            feature: safeParams.feature ? String(safeParams.feature) : "",
            page: pagePath,
            referrer: refHost,
            ts: new Date().toISOString()
          }),
          keepalive: true
        }).catch(function () {});
      } catch (_) {
        // Ignore non-critical tracking errors
      }
    }
  }

  window.SBTelemetry = {
    init: initProviders,
    track: track
  };

  function boot() {
    initProviders();
    track("page_view", {
      page: location.pathname || "/",
      referrer: getExternalReferrerHost()
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
