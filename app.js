/* StickerBorder browser application — 100% client-side, zero upload */
(function () {
  "use strict";

  var CFG = window.SITE_CONFIG || {};
  var ENG = window.StickerEngine;

  var DPI = 300;
  var PREVIEW_MAX_SIDE = 640;
  var EXPORT_MAX_SIDE = 4096;
  var WAITLIST_STORAGE_KEY = "stickerborder_waitlist_v1";
  var EVENTS_STORAGE_KEY = "stickerborder_events_v1";
  var LICENSE_STORAGE_KEY = "stickerborder_pro_license_v1";
  var PRO = window.StickerProTools;

  var state = {
    sourceCanvas: null,
    sourceName: "sample-donut-badge",
    sourceW: 0,
    sourceH: 0,
    previewSourceCanvas: null,
    unit: "in", // "in" | "mm" | "px"
    targetSizeIn: 3, // 2 | 3 | 4 | 0 (original px)
    radiusPxAt300: 24, // 0.08 in at 300 DPI
    fillHoles: true,
    borderColor: "#ffffff",
    scissorGuide: false,
    showCutLine: true,
    removeBg: false,
    bgTolerance: 28,
    bgAutoHint: false,
    lastResultMeta: null,
    lastExportAspect: 1,
    activeProFeature: "SVG Cut-Line Export",
    proLicense: null,
    billingStatus: { paymentEnabled: false, mode: "waitlist", environment: "test" },
    batchFiles: [],
    rafId: 0
  };

  /* ---------- Telemetry delegation (single source of truth: telemetry.js) ---------- */
  function initAnalytics() {
    if (window.SBTelemetry && typeof window.SBTelemetry.init === "function") {
      window.SBTelemetry.init();
    }
  }

  function trackEvent(name, params) {
    if (window.SBTelemetry && typeof window.SBTelemetry.track === "function") {
      window.SBTelemetry.track(name, params);
      return;
    }
    try {
      var list = JSON.parse(localStorage.getItem(EVENTS_STORAGE_KEY) || "[]");
      list.push({ name: name, params: params || {}, ts: new Date().toISOString() });
      if (list.length > 100) list = list.slice(-100);
      localStorage.setItem(EVENTS_STORAGE_KEY, JSON.stringify(list));
    } catch (_) {
      // Ignore storage errors in private mode
    }
  }

  /* ---------- DOM cache ---------- */
  var el = {};
  function cacheElements() {
    var ids = [
      "dropzone", "fileInput", "btnSampleRing", "btnSampleCoffee",
      "previewCanvas", "holeStatusPill", "dimReadout", "bgHintBanner",
      "presetBanner", "presetBannerText", "presetBannerClose",
      "radiusRange", "radiusDisplay", "radiusMinLabel", "radiusMaxLabel",
      "fillHolesToggle", "scissorGuideToggle", "cutLineToggle",
      "removeBgToggle", "bgTolWrap", "bgTolRange", "bgTolDisplay",
      "colorPicker", "btnDownload", "downloadMeta",
      "proSheetMeta", "proCardHeading", "proPriceNote", "btnOpenRestore",
      "proModalBackdrop", "proModalClose", "proModalTitle", "proModalSub", "proModalFeatureLabel",
      "proUnlockedPanel", "activeLicenseCode", "btnCopyLicense", "btnSignOutLicense",
      "proPendingPanel", "proPendingText",
      "checkoutForm", "checkoutEmail", "checkoutSubmit",
      "waitlistForm", "waitlistEmail", "waitlistSubmit", "waitlistFeedback",
      "restoreSection", "restoreDetails", "restoreForm", "restoreKeyInput", "restoreOrderInput", "restoreEmailInput", "restoreSubmit", "restoreFeedback",
      "sheetModalBackdrop", "sheetModalClose", "sheetPresetSelect", "sheetSpacingSelect", "sheetWhiteBg", "sheetCropMarks", "sheetModalMeta", "btnExportSheetNow",
      "batchModalBackdrop", "batchModalClose", "batchFileInput", "batchFileCount", "batchProgressMeta", "btnExportBatchNow",
      "featSvg", "featSheet", "featBatch", "btnAutoStripBg", "btnResetDefaults"
    ];
    ids.forEach(function (id) {
      el[id] = document.getElementById(id);
    });
  }

  /* ---------- Unit & slider helpers ---------- */
  function getRadiusSliderBounds() {
    if (state.unit === "in") {
      return { min: 0.02, max: 0.25, step: 0.01, minLabel: '0.02"', maxLabel: '0.25"' };
    }
    if (state.unit === "mm") {
      return { min: 0.5, max: 6.5, step: 0.1, minLabel: "0.5 mm", maxLabel: "6.5 mm" };
    }
    return { min: 4, max: 90, step: 1, minLabel: "4 px", maxLabel: "90 px" };
  }

  function currentRadiusInUnit() {
    if (state.unit === "in") return state.radiusPxAt300 / DPI;
    if (state.unit === "mm") return (state.radiusPxAt300 / DPI) * 25.4;
    return state.radiusPxAt300;
  }

  function setRadiusFromUnitValue(val) {
    var v = Number(val) || 0;
    if (state.unit === "in") state.radiusPxAt300 = Math.max(4, Math.min(90, Math.round(v * DPI)));
    else if (state.unit === "mm") state.radiusPxAt300 = Math.max(4, Math.min(90, Math.round((v / 25.4) * DPI)));
    else state.radiusPxAt300 = Math.max(4, Math.min(90, Math.round(v)));
  }

  function syncRadiusUI() {
    var b = getRadiusSliderBounds();
    el.radiusRange.min = String(b.min);
    el.radiusRange.max = String(b.max);
    el.radiusRange.step = String(b.step);
    el.radiusMinLabel.textContent = b.minLabel;
    el.radiusMaxLabel.textContent = b.maxLabel;
    var cur = currentRadiusInUnit();
    el.radiusRange.value = String(cur);
    if (state.unit === "in") {
      el.radiusDisplay.textContent = cur.toFixed(2) + '" (' + state.radiusPxAt300 + " px)";
    } else if (state.unit === "mm") {
      el.radiusDisplay.textContent = cur.toFixed(1) + " mm (" + state.radiusPxAt300 + " px)";
    } else {
      el.radiusDisplay.textContent = Math.round(cur) + " px";
    }
  }

  /* ---------- Built-in sample sticker generators ---------- */
  function createCanvas(w, h) {
    var c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  function buildSampleRingBadge() {
    var size = 560;
    var c = createCanvas(size, size);
    var ctx = c.getContext("2d");
    var cx = size / 2;
    var cy = size / 2;

    // Outer thick ring (classic hollow O / badge shape with an interior hole)
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 195, 0, Math.PI * 2);
    ctx.arc(cx, cy, 88, 0, Math.PI * 2, true);
    ctx.closePath();
    var grad = ctx.createLinearGradient(80, 80, 480, 480);
    grad.addColorStop(0, "#38bdf8");
    grad.addColorStop(0.55, "#818cf8");
    grad.addColorStop(1, "#f472b6");
    ctx.fillStyle = grad;
    ctx.fill();

    // Inner accent ring border
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#0f172a";
    ctx.stroke();

    // Tiny decorative sparkles around the ring
    var angles = [-1.57, -0.52, 0.52, 1.57, 2.62, -2.62];
    ctx.fillStyle = "#fde047";
    angles.forEach(function (a, idx) {
      var rx = cx + Math.cos(a) * 142;
      var ry = cy + Math.sin(a) * 142;
      drawStar(ctx, rx, ry, idx % 2 === 0 ? 18 : 13, idx % 2 === 0 ? 8 : 5, 5);
    });
    ctx.restore();

    // Top curved label text feel (clean upright badge text)
    ctx.save();
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 38px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("STAY", cx, cy - 142);
    ctx.fillText("BOLD", cx, cy + 144);
    ctx.restore();

    return c;
  }

  function buildSampleCoffeeBadge() {
    var size = 560;
    var c = createCanvas(size, size);
    var ctx = c.getContext("2d");

    // Steam waves (floating pieces that white border binds together nicely)
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 18;
    ctx.lineCap = "round";
    [225, 275, 325].forEach(function (x, i) {
      ctx.beginPath();
      ctx.moveTo(x, 165 - (i === 1 ? 14 : 0));
      ctx.bezierCurveTo(x - 20, 125, x + 22, 105, x, 72 - (i === 1 ? 12 : 0));
      ctx.stroke();
    });

    // Cup handle (creates a real hollow loop hole between handle & cup!)
    ctx.beginPath();
    ctx.arc(385, 315, 54, -Math.PI / 2, Math.PI / 2);
    ctx.strokeStyle = "#7c3aed";
    ctx.lineWidth = 28;
    ctx.stroke();

    // Cup body
    ctx.beginPath();
    ctx.moveTo(155, 220);
    ctx.lineTo(395, 220);
    ctx.lineTo(372, 415);
    ctx.quadraticCurveTo(368, 455, 328, 455);
    ctx.lineTo(222, 455);
    ctx.quadraticCurveTo(182, 455, 178, 415);
    ctx.closePath();
    var bodyGrad = ctx.createLinearGradient(155, 220, 395, 455);
    bodyGrad.addColorStop(0, "#fb7185");
    bodyGrad.addColorStop(1, "#a855f7");
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#1e1b4b";
    ctx.stroke();

    // Cute saucer
    ctx.beginPath();
    ctx.ellipse(275, 468, 145, 24, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#38bdf8";
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = "#0f172a";
    ctx.stroke();

    // Heart emblem
    ctx.save();
    ctx.translate(275, 338);
    ctx.fillStyle = "#fef08a";
    ctx.beginPath();
    ctx.moveTo(0, 26);
    ctx.bezierCurveTo(-48, -8, -42, -52, 0, -24);
    ctx.bezierCurveTo(42, -52, 48, -8, 0, 26);
    ctx.fill();
    ctx.restore();

    return c;
  }

  function drawStar(ctx, cx, cy, outerR, innerR, points) {
    ctx.beginPath();
    for (var i = 0; i < points * 2; i++) {
      var r = i % 2 === 0 ? outerR : innerR;
      var a = (i * Math.PI) / points - Math.PI / 2;
      var x = cx + Math.cos(a) * r;
      var y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  }

  /* ---------- Source image loading ---------- */
  function setSourceCanvas(canvas, name, fromUpload) {
    state.sourceCanvas = canvas;
    state.sourceName = sanitizeName(name || "sticker");
    state.sourceW = canvas.width;
    state.sourceH = canvas.height;

    // Build downscaled preview source for smooth 60fps slider response
    var maxSide = Math.max(canvas.width, canvas.height);
    if (maxSide > PREVIEW_MAX_SIDE) {
      var scale = PREVIEW_MAX_SIDE / maxSide;
      var pc = createCanvas(Math.max(1, Math.round(canvas.width * scale)), Math.max(1, Math.round(canvas.height * scale)));
      pc.getContext("2d").drawImage(canvas, 0, 0, pc.width, pc.height);
      state.previewSourceCanvas = pc;
    } else {
      state.previewSourceCanvas = canvas;
    }

    // Detect solid opaque background to offer gentle hint
    var pctx = state.previewSourceCanvas.getContext("2d");
    var imgData = pctx.getImageData(0, 0, state.previewSourceCanvas.width, state.previewSourceCanvas.height);
    state.bgAutoHint = ENG.hasOpaqueBackground(imgData.data, imgData.width, imgData.height);
    if (fromUpload && state.bgAutoHint) {
      el.bgHintBanner.classList.remove("hidden");
    } else {
      el.bgHintBanner.classList.add("hidden");
    }

    scheduleRender();
  }

  function sanitizeName(filename) {
    return String(filename)
      .replace(/\.[^.]+$/, "")
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/^-+|-+$/g, "") || "sticker";
  }

  function loadFile(file) {
    if (!file) return;
    if (!file.type || !/^image\/(png|webp|jpeg|jpg|gif)$/i.test(file.type)) {
      alert("Please choose a PNG, WebP, or JPG image file.");
      return;
    }
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      URL.revokeObjectURL(url);
      // Cap extreme upload dimensions defensively so browser RAM stays safe
      var maxIn = 2400;
      var scale = Math.min(1, maxIn / Math.max(img.naturalWidth, img.naturalHeight));
      var c = createCanvas(
        Math.max(1, Math.round(img.naturalWidth * scale)),
        Math.max(1, Math.round(img.naturalHeight * scale))
      );
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      setSourceCanvas(c, file.name, true);
      trackEvent("sticker_uploaded", { type: file.type, w: img.naturalWidth, h: img.naturalHeight });
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      alert("Could not read that image. Please try another PNG, WebP, or JPG file.");
    };
    img.src = url;
  }

  /* ---------- Sizing math ---------- */
  function computeExportDims() {
    var srcW = state.sourceW;
    var srcH = state.sourceH;
    if (!srcW || !srcH) return { drawW: 900, drawH: 900, radiusPx: state.radiusPxAt300 };

    if (state.targetSizeIn === 0) {
      // Original pixels mode
      var capScale = Math.min(1, (EXPORT_MAX_SIDE - state.radiusPxAt300 * 2 - 32) / Math.max(srcW, srcH));
      var ow = Math.max(1, Math.round(srcW * capScale));
      var oh = Math.max(1, Math.round(srcH * capScale));
      return { drawW: ow, drawH: oh, radiusPx: state.radiusPxAt300 };
    }

    var targetMaxPx = Math.round(state.targetSizeIn * DPI);
    // Reserve space for the border so total output longest side is near target inches
    var artMaxPx = Math.max(120, targetMaxPx - state.radiusPxAt300 * 2);
    var scale = artMaxPx / Math.max(srcW, srcH);
    var dw = Math.max(1, Math.round(srcW * scale));
    var dh = Math.max(1, Math.round(srcH * scale));
    return { drawW: dw, drawH: dh, radiusPx: state.radiusPxAt300 };
  }

  function updatePackingReadout(totalW, totalH) {
    var wIn = state.targetSizeIn > 0 ? totalW / DPI : totalW / DPI;
    var hIn = state.targetSizeIn > 0 ? totalH / DPI : totalH / DPI;
    // Cricut Print-Then-Cut max 6.75 x 9.25 with snug 0.05 in margin & 0.075 in gap
    var cricutPack = ENG.computeSheetPacking(wIn, hIn, 6.75, 9.25, 0.05, 0.075);
    var letterPack = ENG.computeSheetPacking(wIn, hIn, 8.5, 11.0, 0.25, 0.125);
    el.proSheetMeta.textContent =
      "Fits " + cricutPack.count + " stickers (" + wIn.toFixed(1) + '" × ' + hIn.toFixed(1) + '") on 1 Cricut 6.75"×9.25" sheet · ' +
      letterPack.count + " on US Letter";
  }

  /* ---------- Preview rendering ---------- */
  function scheduleRender() {
    if (state.rafId) cancelAnimationFrame(state.rafId);
    state.rafId = requestAnimationFrame(renderPreview);
  }

  function renderPreview() {
    state.rafId = 0;
    if (!state.previewSourceCanvas) return;

    var pSrc = state.previewSourceCanvas;
    var expDims = computeExportDims();
    // Scale radius proportionally to preview canvas size
    var exportTotalMax = Math.max(expDims.drawW, expDims.drawH) + (Math.ceil(expDims.radiusPx) + 8) * 2;
    var previewScale = Math.max(pSrc.width, pSrc.height) / Math.max(1, Math.max(expDims.drawW, expDims.drawH));
    var previewRadius = Math.max(1, Math.round(expDims.radiusPx * previewScale));

    var pctx = pSrc.getContext("2d");
    var srcData = pctx.getImageData(0, 0, pSrc.width, pSrc.height);

    var result = ENG.composeStickerRGBA(srcData.data, pSrc.width, pSrc.height, {
      radiusPx: previewRadius,
      fillHoles: state.fillHoles,
      borderColor: state.borderColor,
      scissorGuide: state.scissorGuide,
      removeBg: state.removeBg,
      bgTolerance: state.bgTolerance
    });

    var outCanvas = el.previewCanvas;
    outCanvas.width = result.width;
    outCanvas.height = result.height;
    var octx = outCanvas.getContext("2d");
    octx.putImageData(new ImageData(result.rgba, result.width, result.height), 0, 0);

    // Optional live vector cut-line dashed preview
    if (state.showCutLine) {
      var pts = ENG.buildStickerContourPoints(result.solidMask, result.width, result.height, 1.3);
      if (pts.length > 2) {
        octx.save();
        octx.strokeStyle = "rgba(56, 189, 248, 0.92)";
        octx.lineWidth = Math.max(2, Math.round(result.width / 260));
        octx.setLineDash([8, 6]);
        octx.beginPath();
        octx.moveTo(pts[0][0] + 0.5, pts[0][1] + 0.5);
        for (var i = 1; i < pts.length; i++) {
          octx.lineTo(pts[i][0] + 0.5, pts[i][1] + 0.5);
        }
        octx.closePath();
        octx.stroke();
        octx.restore();
      }
    }

    // Status pills
    if (state.fillHoles && result.hadHoles) {
      el.holeStatusPill.className = "status-pill is-ok";
      el.holeStatusPill.textContent =
        "✓ Internal cutout holes auto-filled (Cricut-safe, " + result.holesFilledCount + " filled)";
    } else if (!state.fillHoles) {
      el.holeStatusPill.className = "status-pill is-warn";
      el.holeStatusPill.textContent = "Inner holes left open (may cut inside loops)";
    } else {
      el.holeStatusPill.className = "status-pill is-info";
      el.holeStatusPill.textContent = "No enclosed cutout holes detected";
    }

    var padExp = Math.ceil(expDims.radiusPx) + 8;
    var finalW = expDims.drawW + padExp * 2;
    var finalH = expDims.drawH + padExp * 2;
    var wIn = finalW / DPI;
    var hIn = finalH / DPI;
    el.dimReadout.textContent =
      "Export: " + finalW + " × " + finalH + " px (" + wIn.toFixed(2) + '" × ' + hIn.toFixed(2) + '" @ 300 DPI)';
    el.downloadMeta.textContent =
      "Local PNG · Zero watermark · " +
      (exportTotalMax > EXPORT_MAX_SIDE ? "auto-capped safely" : "full crisp resolution");

    state.lastResultMeta = { finalW: finalW, finalH: finalH };
    updatePackingReadout(finalW, finalH);
  }

  /* ---------- Full-res 300 DPI export ---------- */
  function exportFullPng() {
    if (!state.sourceCanvas) return;
    var origText = el.btnDownload.textContent;
    el.btnDownload.disabled = true;
    el.btnDownload.textContent = "Rendering 300 DPI PNG locally...";

    setTimeout(function () {
      try {
        var dims = computeExportDims();
        var drawCanvas = createCanvas(dims.drawW, dims.drawH);
        var dctx = drawCanvas.getContext("2d");
        dctx.imageSmoothingEnabled = true;
        dctx.imageSmoothingQuality = "high";
        dctx.drawImage(state.sourceCanvas, 0, 0, dims.drawW, dims.drawH);

        var srcData = dctx.getImageData(0, 0, dims.drawW, dims.drawH);
        var composed = ENG.composeStickerRGBA(srcData.data, dims.drawW, dims.drawH, {
          radiusPx: dims.radiusPx,
          fillHoles: state.fillHoles,
          borderColor: state.borderColor,
          scissorGuide: state.scissorGuide,
          removeBg: state.removeBg,
          bgTolerance: state.bgTolerance
        });

        var outCanvas = createCanvas(composed.width, composed.height);
        outCanvas.getContext("2d").putImageData(
          new ImageData(composed.rgba, composed.width, composed.height),
          0,
          0
        );

        outCanvas.toBlob(function (blob) {
          el.btnDownload.disabled = false;
          el.btnDownload.textContent = origText;
          if (!blob) {
            alert("Export failed in this browser. Try a smaller image dimension.");
            return;
          }
          var a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = state.sourceName + "-sticker-border-300dpi.png";
          document.body.appendChild(a);
          a.click();
          setTimeout(function () {
            URL.revokeObjectURL(a.href);
            a.remove();
          }, 500);
          trackEvent("sticker_exported", {
            unit: state.unit,
            border_px: dims.radiusPx,
            fill_holes: state.fillHoles,
            out_w: composed.width,
            out_h: composed.height
          });
        }, "image/png");
      } catch (err) {
        el.btnDownload.disabled = false;
        el.btnDownload.textContent = origText;
        alert("Could not render full PNG: " + (err && err.message ? err.message : "unknown error"));
      }
    }, 30);
  }

  /* ---------- Pro License, Waffo Checkout & Real Pro Tool Execution ---------- */
  function loadStoredLicense() {
    try {
      var raw = localStorage.getItem(LICENSE_STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && parsed.key ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function saveStoredLicense(rec) {
    state.proLicense = rec || null;
    try {
      if (rec && rec.key) localStorage.setItem(LICENSE_STORAGE_KEY, JSON.stringify(rec));
      else localStorage.removeItem(LICENSE_STORAGE_KEY);
    } catch (_) {}
    syncProUI();
  }

  function isProActive() {
    return Boolean(state.proLicense && state.proLicense.key);
  }

  function syncProUI() {
    var active = isProActive();
    if (el.proCardHeading) {
      el.proCardHeading.textContent = active ? "Pro Pack — Unlocked" : "Pro Pack (One-Time Pass)";
    }
    if (el.proPriceNote) {
      el.proPriceNote.textContent = active ? "Active License · Local Exports" : "Launch $6.90 · Reg. $12.90";
      el.proPriceNote.style.color = active ? "var(--ok)" : "var(--warn)";
    }
    document.querySelectorAll("[data-pro-badge]").forEach(function (badge) {
      badge.textContent = active ? "Ready" : "Pro";
      badge.classList.toggle("is-unlocked", active);
    });
    if (el.btnOpenRestore) {
      el.btnOpenRestore.textContent = active ? "Pro active · View / copy license key" : "Already bought Pro? Enter license key";
    }
    syncProModalMode();
  }

  function syncProModalMode() {
    if (!el.proModalBackdrop) return;
    var active = isProActive();
    if (active) {
      el.proModalTitle.textContent = "Pro Pass Active";
      el.proModalSub.textContent = "All three local Pro export tools are unlocked in this browser.";
      el.proUnlockedPanel.classList.remove("hidden");
      el.activeLicenseCode.textContent = state.proLicense.key;
      el.checkoutForm.classList.add("hidden");
      el.waitlistForm.classList.add("hidden");
      el.proPendingPanel.classList.add("hidden");
      el.restoreSection.classList.add("hidden");
      return;
    }

    el.proUnlockedPanel.classList.add("hidden");
    el.restoreSection.classList.remove("hidden");

    if (state.billingStatus && state.billingStatus.paymentEnabled) {
      el.proModalTitle.textContent = "Unlock Pro One-Time Pass";
      el.proModalSub.innerHTML = "Requested feature: <strong id=\"proModalFeatureLabel\">" + escapeHtml(state.activeProFeature) + "</strong>. One-time payment via Waffo Pancake — no subscription.";
      el.proModalFeatureLabel = document.getElementById("proModalFeatureLabel");
      el.checkoutForm.classList.remove("hidden");
      el.waitlistForm.classList.add("hidden");
      var envNote = state.billingStatus.environment === "test" ? " (Test Mode)" : "";
      el.checkoutSubmit.textContent = "Buy Pro Pass — " + (CFG.proPriceEarlyBird || "$6.90") + " One-Time" + envNote;
    } else {
      el.proModalTitle.textContent = "Unlock Pro Pack (Early-Bird Waitlist)";
      el.proModalSub.innerHTML = "Requested feature: <strong id=\"proModalFeatureLabel\">" + escapeHtml(state.activeProFeature) + "</strong>. Live checkout is finalizing review — leave your email to lock the launch discount.";
      el.proModalFeatureLabel = document.getElementById("proModalFeatureLabel");
      el.checkoutForm.classList.add("hidden");
      el.waitlistForm.classList.remove("hidden");
    }
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fetchBillingStatus() {
    if (!CFG.billingStatusEndpoint) return;
    fetch(CFG.billingStatusEndpoint)
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (data && data.ok) {
          state.billingStatus = data;
          syncProModalMode();
        }
      })
      .catch(function () {});
  }

  function verifyStoredLicenseQuietly() {
    if (!isProActive() || !CFG.licenseVerifyEndpoint) return;
    fetch(CFG.licenseVerifyEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: state.proLicense.key })
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res && res.active === false && res.error === "revoked") {
          saveStoredLicense(null);
        }
      })
      .catch(function () {});
  }

  function handleCheckoutReturn() {
    var qs;
    try {
      qs = new URLSearchParams(window.location.search || "");
    } catch (_) {
      return;
    }
    if (qs.get("checkout") !== "success") return;
    var ref = (qs.get("ref") || "").trim().toUpperCase();
    // Clean URL so refreshes don't re-trigger polling
    try {
      window.history.replaceState({}, "", window.location.pathname);
    } catch (_) {}

    if (!ref || !CFG.licenseVerifyEndpoint) return;
    el.proModalBackdrop.classList.remove("hidden");
    el.proPendingPanel.classList.remove("hidden");
    el.checkoutForm.classList.add("hidden");
    el.waitlistForm.classList.add("hidden");
    el.proPendingText.classList.remove("is-error");
    el.proPendingText.textContent = "Confirming your payment with Waffo Pancake... this usually takes a few seconds.";

    var attempts = 0;
    function poll() {
      attempts++;
      fetch(CFG.licenseVerifyEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ref: ref })
      })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (res && res.ok && res.active && res.key) {
            el.proPendingPanel.classList.add("hidden");
            saveStoredLicense({ key: res.key, orderId: res.orderId || "", verifiedAt: new Date().toISOString() });
            trackEvent("pro_purchased", { mode: res.mode || "live" });
            return;
          }
          if (attempts < 6) {
            setTimeout(poll, 2000);
          } else {
            el.proPendingText.classList.add("is-error");
            el.proPendingText.innerHTML = "Payment confirmation is still arriving. You can restore anytime using your Order ID &amp; email below.";
            el.restoreDetails.open = true;
          }
        })
        .catch(function () {
          if (attempts < 6) setTimeout(poll, 2000);
        });
    }
    poll();
  }

  function currentRenderOptions() {
    return {
      fillHoles: state.fillHoles,
      borderColor: state.borderColor,
      scissorGuide: state.scissorGuide,
      removeBg: state.removeBg,
      bgTolerance: state.bgTolerance,
      targetSizeIn: state.targetSizeIn,
      radiusPxAt300: state.radiusPxAt300
    };
  }

  function updateSheetModalMeta() {
    if (!PRO || !state.lastResultMeta) return;
    var wIn = state.lastResultMeta.finalW / DPI;
    var hIn = state.lastResultMeta.finalH / DPI;
    var layout = PRO.computeSheetLayout(wIn, hIn, el.sheetPresetSelect.value, el.sheetSpacingSelect.value);
    if (layout.pack.count > 0) {
      el.sheetModalMeta.textContent =
        "Fits " + layout.pack.count + " stickers (" + layout.pack.cols + " × " + layout.pack.rows +
        (layout.pack.rotated ? ", rotated 90°" : "") + ") on " + layout.spec.label +
        " (" + layout.sheetWpx + " × " + layout.sheetHpx + " px @ 300 DPI).";
      el.btnExportSheetNow.disabled = false;
    } else {
      el.sheetModalMeta.textContent = "Current sticker exceeds this sheet's printable area. Choose a smaller target size (e.g. 2\" or 3\").";
      el.btnExportSheetNow.disabled = true;
    }
  }

  function handleProAction(action, featureName) {
    if (!isProActive() || !PRO) {
      openProModal(featureName);
      return;
    }
    if (action === "svg") {
      if (!state.sourceCanvas) return;
      try {
        var dims = computeExportDims();
        PRO.exportCutLineSvg(state.sourceCanvas, dims, currentRenderOptions(), state.sourceName);
        trackEvent("pro_svg_exported", {});
      } catch (err) {
        alert("Could not export SVG cut-line: " + (err && err.message ? err.message : "unknown error"));
      }
      return;
    }
    if (action === "sheet") {
      updateSheetModalMeta();
      el.sheetModalBackdrop.classList.remove("hidden");
      return;
    }
    if (action === "batch") {
      el.batchProgressMeta.classList.add("hidden");
      el.batchModalBackdrop.classList.remove("hidden");
    }
  }

  function openProModal(featureName, openRestore) {
    state.activeProFeature = featureName || "Pro Pack";
    if (el.proModalFeatureLabel) el.proModalFeatureLabel.textContent = state.activeProFeature;
    el.waitlistFeedback.classList.add("hidden");
    el.waitlistFeedback.classList.remove("is-error");
    el.restoreFeedback.classList.add("hidden");
    el.restoreFeedback.classList.remove("is-error");
    el.proPendingPanel.classList.add("hidden");
    syncProModalMode();
    el.proModalBackdrop.classList.remove("hidden");
    if (openRestore && !isProActive()) {
      el.restoreDetails.open = true;
      el.restoreKeyInput.focus();
    } else if (!isProActive()) {
      if (state.billingStatus && state.billingStatus.paymentEnabled) {
        el.checkoutEmail.focus();
      } else {
        el.waitlistEmail.focus();
      }
    }

    // Auto-check the relevant waitlist box
    el.featSvg.checked = /svg/i.test(state.activeProFeature);
    el.featSheet.checked = /sheet|print/i.test(state.activeProFeature);
    el.featBatch.checked = /batch|zip/i.test(state.activeProFeature);
    if (!el.featSvg.checked && !el.featSheet.checked && !el.featBatch.checked) {
      el.featSvg.checked = true;
      el.featSheet.checked = true;
    }

    if (!isProActive()) {
      trackEvent("pro_intent_click", { feature: state.activeProFeature });
    }
  }

  function handleCheckoutSubmit(evt) {
    evt.preventDefault();
    var email = (el.checkoutEmail.value || "").trim();
    if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 64)) {
      showModalMessage("Please enter a valid email address (64 chars max).", true);
      return;
    }
    el.checkoutSubmit.disabled = true;
    el.checkoutSubmit.textContent = "Creating Waffo checkout...";
    el.waitlistFeedback.classList.add("hidden");

    fetch(CFG.checkoutEndpoint || "/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, feature: state.activeProFeature })
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res && res.ok && res.checkoutUrl) {
          window.location.href = res.checkoutUrl;
          return;
        }
        el.checkoutSubmit.disabled = false;
        syncProModalMode();
        showModalMessage("Could not start checkout right now. Please try again or email " + (CFG.contactEmail || "jeephan.123.com@gmail.com") + ".", true);
      })
      .catch(function () {
        el.checkoutSubmit.disabled = false;
        syncProModalMode();
        showModalMessage("Network error starting checkout. Please try again.", true);
      });
  }

  function handleRestoreSubmit(evt) {
    evt.preventDefault();
    var key = (el.restoreKeyInput.value || "").trim().toUpperCase();
    var orderId = (el.restoreOrderInput.value || "").trim();
    var email = (el.restoreEmailInput.value || "").trim().toLowerCase();
    var body = key ? { key: key } : (orderId && email ? { orderId: orderId, email: email } : null);
    if (!body) {
      el.restoreFeedback.textContent = "Enter either your SBPRO license key or both Order ID and purchase email.";
      el.restoreFeedback.classList.remove("hidden");
      el.restoreFeedback.classList.add("is-error");
      return;
    }
    el.restoreSubmit.disabled = true;
    el.restoreSubmit.textContent = "Checking...";
    fetch(CFG.licenseVerifyEndpoint || "/api/license/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        el.restoreSubmit.disabled = false;
        el.restoreSubmit.textContent = "Activate Pro";
        if (res && res.ok && res.active && res.key) {
          el.restoreFeedback.classList.add("hidden");
          saveStoredLicense({ key: res.key, orderId: res.orderId || "", verifiedAt: new Date().toISOString() });
        } else {
          el.restoreFeedback.textContent = res && res.error === "revoked"
            ? "This license was refunded or revoked."
            : "License not found. Check your key or Order ID + email.";
          el.restoreFeedback.classList.remove("hidden");
          el.restoreFeedback.classList.add("is-error");
        }
      })
      .catch(function () {
        el.restoreSubmit.disabled = false;
        el.restoreSubmit.textContent = "Activate Pro";
        el.restoreFeedback.textContent = "Network error verifying license.";
        el.restoreFeedback.classList.remove("hidden");
        el.restoreFeedback.classList.add("is-error");
      });
  }

  function closeProModal() {
    el.proModalBackdrop.classList.add("hidden");
  }

  function saveWaitlistLocal(record) {
    try {
      var list = JSON.parse(localStorage.getItem(WAITLIST_STORAGE_KEY) || "[]");
      list.push(record);
      localStorage.setItem(WAITLIST_STORAGE_KEY, JSON.stringify(list));
    } catch (_) {
      // Ignore storage errors
    }
  }

  function showModalMessage(html, isError) {
    el.waitlistFeedback.innerHTML = html;
    el.waitlistFeedback.classList.remove("hidden");
    el.waitlistFeedback.classList.toggle("is-error", Boolean(isError));
  }

  function handleWaitlistSubmit(evt) {
    evt.preventDefault();
    var email = (el.waitlistEmail.value || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showModalMessage("Please enter a valid email address.", true);
      return;
    }

    var features = [];
    if (el.featSvg.checked) features.push("SVG Cut-Line Export");
    if (el.featSheet.checked) features.push("Print-Then-Cut Sheet Packing");
    if (el.featBatch.checked) features.push("Batch 20-PNG ZIP");

    var payload = {
      email: email,
      triggerFeature: state.activeProFeature,
      requestedFeatures: features,
      site: CFG.domain || "https://stickerborder.com",
      ts: new Date().toISOString()
    };

    saveWaitlistLocal(payload);
    trackEvent("waitlist_submitted", { feature: state.activeProFeature });

    el.waitlistSubmit.disabled = true;
    el.waitlistSubmit.textContent = "Saving spot...";

    var mailSubject = encodeURIComponent("StickerBorder Pro Early-Bird (" + (CFG.proPriceEarlyBird || "$6.90") + ")");
    var mailBody = encodeURIComponent("Hi, please notify me when Pro launches.\nFeatures: " + features.join(", ") + "\nEmail: " + email);
    var mailtoHref = "mailto:" + (CFG.contactEmail || "jeephan.123.com@gmail.com") + "?subject=" + mailSubject + "&body=" + mailBody;

    if (CFG.waitlistEndpoint) {
      fetch(CFG.waitlistEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload)
      })
        .then(function (resp) {
          el.waitlistSubmit.disabled = false;
          el.waitlistSubmit.textContent = "Reserve Launch Price (" + (CFG.proPriceEarlyBird || "$6.90") + ")";
          if (resp.ok) {
            el.waitlistEmail.value = "";
            showModalMessage("<strong>You're on the list!</strong> We reserved your " + (CFG.proPriceEarlyBird || "$6.90") + " launch offer.");
          } else {
            showModalMessage('Saved locally on this browser. Backup: <a href="' + mailtoHref + '">send via email app</a>.', false);
          }
        })
        .catch(function () {
          el.waitlistSubmit.disabled = false;
          el.waitlistSubmit.textContent = "Reserve Launch Price (" + (CFG.proPriceEarlyBird || "$6.90") + ")";
          showModalMessage('Saved locally on this browser. Backup: <a href="' + mailtoHref + '">send via email app</a>.', false);
        });
    } else {
      el.waitlistSubmit.disabled = false;
      el.waitlistSubmit.textContent = "Reserve Launch Price (" + (CFG.proPriceEarlyBird || "$6.90") + ")";
      el.waitlistEmail.value = "";
      showModalMessage(
        "<strong>Saved your early-bird interest locally.</strong> Waitlist email sync is not yet connected on this preview — you can also confirm by email at <a href=\"" +
        mailtoHref + "\">" + (CFG.contactEmail || "jeephan.123.com@gmail.com") + "</a>.",
        false
      );
    }
  }

  /* ---------- Wire event listeners ---------- */
  function bindEvents() {
    el.fileInput.addEventListener("change", function (e) {
      if (e.target.files && e.target.files[0]) loadFile(e.target.files[0]);
      e.target.value = "";
    });

    ["dragenter", "dragover"].forEach(function (evName) {
      el.dropzone.addEventListener(evName, function (e) {
        e.preventDefault();
        e.stopPropagation();
        el.dropzone.classList.add("is-dragover");
      });
    });

    ["dragleave", "drop"].forEach(function (evName) {
      el.dropzone.addEventListener(evName, function (e) {
        e.preventDefault();
        e.stopPropagation();
        el.dropzone.classList.remove("is-dragover");
      });
    });

    el.dropzone.addEventListener("drop", function (e) {
      var files = e.dataTransfer && e.dataTransfer.files;
      if (files && files[0]) loadFile(files[0]);
    });

    // Global clipboard paste (Ctrl/Cmd + V)
    window.addEventListener("paste", function (e) {
      var items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (var i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.indexOf("image/") === 0) {
          var blob = items[i].getAsFile();
          if (blob) loadFile(blob);
          break;
        }
      }
    });

    el.btnSampleRing.addEventListener("click", function () {
      state.removeBg = false;
      el.removeBgToggle.checked = false;
      el.bgTolWrap.classList.add("hidden");
      setSourceCanvas(buildSampleRingBadge(), "sample-hollow-badge", false);
    });

    el.btnSampleCoffee.addEventListener("click", function () {
      state.removeBg = false;
      el.removeBgToggle.checked = false;
      el.bgTolWrap.classList.add("hidden");
      setSourceCanvas(buildSampleCoffeeBadge(), "sample-coffee-cup", false);
    });

    el.btnAutoStripBg.addEventListener("click", function () {
      state.removeBg = true;
      el.removeBgToggle.checked = true;
      el.bgTolWrap.classList.remove("hidden");
      el.bgHintBanner.classList.add("hidden");
      scheduleRender();
    });

    // Unit segmented buttons
    document.querySelectorAll("[data-unit]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.unit = btn.getAttribute("data-unit");
        document.querySelectorAll("[data-unit]").forEach(function (b) {
          b.classList.toggle("is-active", b === btn);
        });
        syncRadiusUI();
      });
    });

    // Target physical size segmented buttons
    document.querySelectorAll("[data-size-in]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.targetSizeIn = Number(btn.getAttribute("data-size-in"));
        document.querySelectorAll("[data-size-in]").forEach(function (b) {
          b.classList.toggle("is-active", b === btn);
        });
        scheduleRender();
      });
    });

    el.radiusRange.addEventListener("input", function () {
      setRadiusFromUnitValue(el.radiusRange.value);
      syncRadiusUI();
      scheduleRender();
    });

    // Color swatches
    document.querySelectorAll("[data-color]").forEach(function (sw) {
      sw.addEventListener("click", function () {
        var c = sw.getAttribute("data-color");
        state.borderColor = c;
        el.colorPicker.value = c;
        document.querySelectorAll("[data-color]").forEach(function (s) {
          s.classList.toggle("is-active", s === sw);
        });
        scheduleRender();
      });
    });

    el.colorPicker.addEventListener("input", function () {
      state.borderColor = el.colorPicker.value;
      document.querySelectorAll("[data-color]").forEach(function (s) {
        s.classList.toggle("is-active", s.getAttribute("data-color").toLowerCase() === state.borderColor.toLowerCase());
      });
      scheduleRender();
    });

    el.fillHolesToggle.addEventListener("change", function () {
      state.fillHoles = el.fillHolesToggle.checked;
      scheduleRender();
    });

    el.scissorGuideToggle.addEventListener("change", function () {
      state.scissorGuide = el.scissorGuideToggle.checked;
      scheduleRender();
    });

    el.cutLineToggle.addEventListener("change", function () {
      state.showCutLine = el.cutLineToggle.checked;
      scheduleRender();
    });

    el.removeBgToggle.addEventListener("change", function () {
      state.removeBg = el.removeBgToggle.checked;
      el.bgTolWrap.classList.toggle("hidden", !state.removeBg);
      scheduleRender();
    });

    el.bgTolRange.addEventListener("input", function () {
      state.bgTolerance = Number(el.bgTolRange.value);
      el.bgTolDisplay.textContent = String(state.bgTolerance);
      scheduleRender();
    });

    el.btnResetDefaults.addEventListener("click", function () {
      state.unit = "in";
      state.targetSizeIn = 3;
      state.radiusPxAt300 = 24;
      state.fillHoles = true;
      state.borderColor = "#ffffff";
      state.scissorGuide = false;
      state.showCutLine = true;
      state.removeBg = false;
      state.bgTolerance = 28;
      el.fillHolesToggle.checked = true;
      el.scissorGuideToggle.checked = false;
      el.cutLineToggle.checked = true;
      el.removeBgToggle.checked = false;
      el.bgTolWrap.classList.add("hidden");
      el.bgTolRange.value = "28";
      el.bgTolDisplay.textContent = "28";
      el.colorPicker.value = "#ffffff";
      document.querySelectorAll("[data-unit]").forEach(function (b) {
        b.classList.toggle("is-active", b.getAttribute("data-unit") === "in");
      });
      document.querySelectorAll("[data-size-in]").forEach(function (b) {
        b.classList.toggle("is-active", b.getAttribute("data-size-in") === "3");
      });
      document.querySelectorAll("[data-color]").forEach(function (s) {
        s.classList.toggle("is-active", s.getAttribute("data-color") === "#ffffff");
      });
      syncRadiusUI();
      scheduleRender();
    });

    el.btnDownload.addEventListener("click", exportFullPng);

    if (el.presetBannerClose) {
      el.presetBannerClose.addEventListener("click", function () {
        el.presetBanner.classList.add("hidden");
      });
    }

    // Pro buttons (real exports when unlocked, Checkout / Waitlist modal when locked)
    document.querySelectorAll("[data-pro-feature]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        handleProAction(btn.getAttribute("data-pro-action"), btn.getAttribute("data-pro-feature"));
      });
    });

    if (el.btnOpenRestore) {
      el.btnOpenRestore.addEventListener("click", function () {
        openProModal("Pro Pack", true);
      });
    }

    if (el.btnCopyLicense) {
      el.btnCopyLicense.addEventListener("click", function () {
        if (!state.proLicense || !state.proLicense.key) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(state.proLicense.key).then(function () {
            el.btnCopyLicense.textContent = "Copied!";
            setTimeout(function () { el.btnCopyLicense.textContent = "Copy Key"; }, 1800);
          }).catch(function () {});
        }
      });
    }

    if (el.btnSignOutLicense) {
      el.btnSignOutLicense.addEventListener("click", function () {
        saveStoredLicense(null);
      });
    }

    el.proModalClose.addEventListener("click", closeProModal);
    el.proModalBackdrop.addEventListener("click", function (e) {
      if (e.target === el.proModalBackdrop) closeProModal();
    });
    window.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        if (!el.proModalBackdrop.classList.contains("hidden")) closeProModal();
        if (el.sheetModalBackdrop && !el.sheetModalBackdrop.classList.contains("hidden")) el.sheetModalBackdrop.classList.add("hidden");
        if (el.batchModalBackdrop && !el.batchModalBackdrop.classList.contains("hidden")) el.batchModalBackdrop.classList.add("hidden");
      }
    });
    el.checkoutForm.addEventListener("submit", handleCheckoutSubmit);
    el.waitlistForm.addEventListener("submit", handleWaitlistSubmit);
    el.restoreForm.addEventListener("submit", handleRestoreSubmit);

    // Sheet Export Modal wiring
    if (el.sheetModalClose) {
      el.sheetModalClose.addEventListener("click", function () { el.sheetModalBackdrop.classList.add("hidden"); });
      el.sheetModalBackdrop.addEventListener("click", function (e) {
        if (e.target === el.sheetModalBackdrop) el.sheetModalBackdrop.classList.add("hidden");
      });
      el.sheetPresetSelect.addEventListener("change", updateSheetModalMeta);
      el.sheetSpacingSelect.addEventListener("change", updateSheetModalMeta);
      el.btnExportSheetNow.addEventListener("click", function () {
        if (!PRO || !state.sourceCanvas) return;
        var orig = el.btnExportSheetNow.textContent;
        el.btnExportSheetNow.disabled = true;
        el.btnExportSheetNow.textContent = "Rendering 300 DPI sheet...";
        PRO.exportPrintSheetPng(
          state.sourceCanvas,
          computeExportDims(),
          currentRenderOptions(),
          {
            preset: el.sheetPresetSelect.value,
            spacing: el.sheetSpacingSelect.value,
            whiteBackground: el.sheetWhiteBg.checked,
            cropMarks: el.sheetCropMarks.checked
          },
          state.sourceName
        )
          .then(function () {
            el.btnExportSheetNow.disabled = false;
            el.btnExportSheetNow.textContent = orig;
            trackEvent("pro_sheet_exported", { preset: el.sheetPresetSelect.value });
          })
          .catch(function (err) {
            el.btnExportSheetNow.disabled = false;
            el.btnExportSheetNow.textContent = orig;
            alert(err && err.message ? err.message : "Could not export print sheet.");
          });
      });
    }

    // Batch ZIP Modal wiring
    if (el.batchModalClose) {
      el.batchModalClose.addEventListener("click", function () { el.batchModalBackdrop.classList.add("hidden"); });
      el.batchModalBackdrop.addEventListener("click", function (e) {
        if (e.target === el.batchModalBackdrop) el.batchModalBackdrop.classList.add("hidden");
      });
      el.batchFileInput.addEventListener("change", function (e) {
        var files = Array.prototype.slice.call(e.target.files || []).slice(0, 20);
        state.batchFiles = files;
        el.batchFileCount.textContent = files.length ? (files.length + " image(s) queued (max 20)") : "No files selected yet";
        el.btnExportBatchNow.disabled = files.length === 0;
      });
      el.btnExportBatchNow.addEventListener("click", function () {
        if (!PRO || !state.batchFiles.length) return;
        var orig = el.btnExportBatchNow.textContent;
        el.btnExportBatchNow.disabled = true;
        el.batchProgressMeta.classList.remove("hidden");
        PRO.exportBatchZip(state.batchFiles, currentRenderOptions(), function (done, total, name) {
          el.batchProgressMeta.textContent = "Processing " + done + " / " + total + ": " + name;
        })
          .then(function (info) {
            el.btnExportBatchNow.disabled = false;
            el.btnExportBatchNow.textContent = orig;
            el.batchProgressMeta.textContent = "Done! Downloaded " + info.filename + " (" + info.fileCount + " stickers).";
            trackEvent("pro_batch_exported", { count: info.fileCount });
          })
          .catch(function (err) {
            el.btnExportBatchNow.disabled = false;
            el.btnExportBatchNow.textContent = orig;
            el.batchProgressMeta.textContent = "Error: " + (err && err.message ? err.message : "Batch failed");
          });
      });
    }
  }

  /* ---------- URL query preset loader (deep links for guides & AI answers) ---------- */
  var NAMED_PRESETS = {
    cricut: {
      unit: "in", size: 3, border: 0.08, fill: true, bg: false, guide: false,
      label: 'Cricut Print Then Cut (3" · 0.08" white · Hole-fill ON)'
    },
    silhouette: {
      unit: "in", size: 3, border: 0.08, fill: true, bg: false, guide: false,
      label: 'Silhouette Studio Outer-Trace (3" · 0.08" white · Hole-fill ON)'
    },
    photo: {
      unit: "in", size: 3, border: 0.10, fill: true, bg: true, guide: false,
      label: 'Photo / JPG Cutout (3" · 0.10" white · Auto-strip BG ON)'
    },
    "kiss-cut": {
      unit: "in", size: 2, border: 0.05, fill: true, bg: false, guide: false,
      label: 'Slim Kiss-Cut Sheet (2" · 0.05" / 1.3 mm)'
    },
    vinyl: {
      unit: "in", size: 3, border: 0.125, fill: true, bg: false, guide: false,
      label: 'Bold Die-Cut Vinyl (3" · 0.125" / 3.2 mm)'
    },
    metric: {
      unit: "mm", size: 3, border: 2.0, fill: true, bg: false, guide: false,
      label: "Metric Vinyl Preset (2.0 mm @ 300 DPI · UK/AU/EU)"
    }
  };

  function applyUrlPresets() {
    var qs;
    try {
      qs = new URLSearchParams(window.location.search || "");
    } catch (_) {
      return;
    }
    var presetKey = (qs.get("preset") || "").trim().toLowerCase();
    var preset = NAMED_PRESETS[presetKey] || null;
    var hasExplicit = ["unit", "size", "border", "fill", "bg", "guide", "color"].some(function (k) {
      return qs.has(k);
    });
    if (!preset && !hasExplicit) return;

    if (preset) {
      state.unit = preset.unit;
      state.targetSizeIn = preset.size;
      setRadiusFromUnitValue(preset.border);
      state.fillHoles = preset.fill;
      state.removeBg = preset.bg;
      state.scissorGuide = preset.guide;
    }

    var qUnit = (qs.get("unit") || "").trim().toLowerCase();
    if (qUnit === "in" || qUnit === "mm" || qUnit === "px") {
      state.unit = qUnit;
    }
    if (qs.has("size")) {
      var qSize = Number(qs.get("size"));
      if (qSize === 0 || qSize === 2 || qSize === 3 || qSize === 4) {
        state.targetSizeIn = qSize;
      }
    }
    if (qs.has("border")) {
      var qBorder = Number(qs.get("border"));
      if (isFinite(qBorder) && qBorder > 0) {
        setRadiusFromUnitValue(qBorder);
      }
    }
    if (qs.has("fill")) state.fillHoles = qs.get("fill") !== "0";
    if (qs.has("bg")) state.removeBg = qs.get("bg") === "1";
    if (qs.has("guide")) state.scissorGuide = qs.get("guide") === "1";
    if (qs.has("color")) {
      var qColor = (qs.get("color") || "").trim().replace(/^#/, "");
      if (/^[0-9a-fA-F]{6}$/.test(qColor)) {
        state.borderColor = "#" + qColor.toLowerCase();
      }
    }

    // Sync controls to match applied preset
    document.querySelectorAll("[data-unit]").forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-unit") === state.unit);
    });
    document.querySelectorAll("[data-size-in]").forEach(function (b) {
      b.classList.toggle("is-active", Number(b.getAttribute("data-size-in")) === state.targetSizeIn);
    });
    el.fillHolesToggle.checked = state.fillHoles;
    el.removeBgToggle.checked = state.removeBg;
    el.bgTolWrap.classList.toggle("hidden", !state.removeBg);
    el.scissorGuideToggle.checked = state.scissorGuide;
    el.colorPicker.value = state.borderColor;
    document.querySelectorAll("[data-color]").forEach(function (s) {
      s.classList.toggle("is-active", s.getAttribute("data-color").toLowerCase() === state.borderColor.toLowerCase());
    });

    if (el.presetBanner && el.presetBannerText) {
      var unitLabel = state.unit === "in"
        ? (state.radiusPxAt300 / DPI).toFixed(2) + '"'
        : state.unit === "mm"
          ? ((state.radiusPxAt300 / DPI) * 25.4).toFixed(1) + " mm"
          : state.radiusPxAt300 + " px";
      var sizeLabel = state.targetSizeIn > 0 ? state.targetSizeIn + '"' : "Original px";
      var text = preset && !hasExplicit
        ? "Preset loaded: " + preset.label
        : "Custom preset loaded: " + sizeLabel + " · " + unitLabel + " border" +
          (state.fillHoles ? " · Hole-fill ON" : "") +
          (state.removeBg ? " · Auto-strip BG ON" : "");
      el.presetBannerText.textContent = text;
      el.presetBanner.classList.remove("hidden");
    }
  }

  function init() {
    initAnalytics();
    cacheElements();
    state.proLicense = loadStoredLicense();
    syncProUI();
    applyUrlPresets();
    syncRadiusUI();
    bindEvents();
    fetchBillingStatus();
    verifyStoredLicenseQuietly();
    handleCheckoutReturn();
    // Render built-in hollow ring badge immediately so Cricut hole-fill shines above the fold
    setSourceCanvas(buildSampleRingBadge(), "sample-hollow-badge", false);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
