/* StickerBorder Pro Suite — 100% client-side SVG, Print-Then-Cut Sheet & Batch ZIP exports */
(function (root) {
  "use strict";

  var ENG = root.StickerEngine;
  var DPI = 300;
  var EXPORT_MAX_SIDE = 4096;

  var SHEET_SPECS = {
    cricut: {
      label: 'Cricut Print Then Cut (6.75" × 9.25")',
      widthIn: 6.75,
      heightIn: 9.25,
      snug: { marginIn: 0.05, gapIn: 0.075 },
      comfortable: { marginIn: 0.10, gapIn: 0.15 }
    },
    letter: {
      label: 'US Letter (8.5" × 11.0")',
      widthIn: 8.5,
      heightIn: 11.0,
      snug: { marginIn: 0.25, gapIn: 0.125 },
      comfortable: { marginIn: 0.40, gapIn: 0.20 }
    },
    a4: {
      label: "A4 Metric (210 × 297 mm)",
      widthIn: 210 / 25.4,
      heightIn: 297 / 25.4,
      snug: { marginIn: 12 / 25.4, gapIn: 3 / 25.4 },
      comfortable: { marginIn: 15 / 25.4, gapIn: 5 / 25.4 }
    }
  };

  function createCanvas(w, h) {
    var c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  function triggerDownload(blob, filename) {
    var a = document.createElement("a");
    var url = URL.createObjectURL(blob);
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      a.remove();
    }, 600);
  }

  function renderFullComposed(sourceCanvas, dims, opts) {
    var drawCanvas = createCanvas(dims.drawW, dims.drawH);
    var dctx = drawCanvas.getContext("2d");
    dctx.imageSmoothingEnabled = true;
    dctx.imageSmoothingQuality = "high";
    dctx.drawImage(sourceCanvas, 0, 0, drawCanvas.width, drawCanvas.height);

    var srcData = dctx.getImageData(0, 0, drawCanvas.width, drawCanvas.height);
    var composed = ENG.composeStickerRGBA(srcData.data, drawCanvas.width, drawCanvas.height, {
      radiusPx: dims.radiusPx,
      fillHoles: opts.fillHoles,
      borderColor: opts.borderColor,
      scissorGuide: opts.scissorGuide,
      removeBg: opts.removeBg,
      bgTolerance: opts.bgTolerance
    });

    var outCanvas = createCanvas(composed.width, composed.height);
    outCanvas.getContext("2d").putImageData(
      new ImageData(composed.rgba, composed.width, composed.height),
      0,
      0
    );

    return { composed: composed, canvas: outCanvas };
  }

  function exportCutLineSvg(sourceCanvas, dims, opts, sourceName) {
    var res = renderFullComposed(sourceCanvas, dims, opts);
    var svgRes = ENG.buildCutLineSVG(
      res.composed.solidMask,
      res.composed.width,
      res.composed.height,
      DPI,
      { includeSilhouette: true, epsilon: 1.2, strokeColor: "#ff00aa" }
    );
    var blob = new Blob([svgRes.svg], { type: "image/svg+xml;charset=utf-8" });
    var filename = (sourceName || "sticker") + "-cutline-300dpi.svg";
    triggerDownload(blob, filename);
    return { filename: filename, pointCount: svgRes.pointCount, widthIn: svgRes.widthIn, heightIn: svgRes.heightIn };
  }

  function getSheetSpec(preset) {
    return SHEET_SPECS[preset] || SHEET_SPECS.cricut;
  }

  function computeSheetLayout(stickerWIn, stickerHIn, preset, spacingMode) {
    var spec = getSheetSpec(preset);
    var spacing = spacingMode === "comfortable" ? spec.comfortable : spec.snug;
    var pack = ENG.computeSheetPacking(
      stickerWIn,
      stickerHIn,
      spec.widthIn,
      spec.heightIn,
      spacing.marginIn,
      spacing.gapIn
    );
    return {
      spec: spec,
      spacing: spacing,
      pack: pack,
      sheetWpx: Math.round(spec.widthIn * DPI),
      sheetHpx: Math.round(spec.heightIn * DPI)
    };
  }

  function drawCropMark(ctx, x, y, len, dx, dy) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx * len, y);
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + dy * len);
    ctx.stroke();
  }

  function exportPrintSheetPng(sourceCanvas, dims, opts, sheetOpts, sourceName) {
    return new Promise(function (resolve, reject) {
      try {
        var rendered = renderFullComposed(sourceCanvas, dims, opts);
        var stickerCanvas = rendered.canvas;
        var wIn = rendered.composed.width / DPI;
        var hIn = rendered.composed.height / DPI;
        var preset = (sheetOpts && sheetOpts.preset) || "cricut";
        var spacingMode = (sheetOpts && sheetOpts.spacing) || "snug";
        var layout = computeSheetLayout(wIn, hIn, preset, spacingMode);

        if (layout.pack.count === 0) {
          reject(new Error("Sticker exceeds printable sheet size. Choose a smaller target size."));
          return;
        }

        var sheetCanvas = createCanvas(layout.sheetWpx, layout.sheetHpx);
        var sctx = sheetCanvas.getContext("2d");

        if (sheetOpts && sheetOpts.whiteBackground) {
          sctx.fillStyle = "#ffffff";
          sctx.fillRect(0, 0, sheetCanvas.width, sheetCanvas.height);
        }

        sctx.imageSmoothingEnabled = true;
        sctx.imageSmoothingQuality = "high";

        layout.pack.positions.forEach(function (pos) {
          var px = Math.round(pos.x * DPI);
          var py = Math.round(pos.y * DPI);
          var pw = Math.round(pos.w * DPI);
          var ph = Math.round(pos.h * DPI);
          if (layout.pack.rotated) {
            sctx.save();
            sctx.translate(px + pw / 2, py + ph / 2);
            sctx.rotate(Math.PI / 2);
            sctx.drawImage(stickerCanvas, -ph / 2, -pw / 2, ph, pw);
            sctx.restore();
          } else {
            sctx.drawImage(stickerCanvas, px, py, pw, ph);
          }
        });

        if (sheetOpts && sheetOpts.cropMarks) {
          sctx.save();
          sctx.strokeStyle = "rgba(15, 23, 42, 0.55)";
          sctx.lineWidth = 2;
          var m = 28;
          var len = 24;
          drawCropMark(sctx, m, m, len, 1, 1);
          drawCropMark(sctx, sheetCanvas.width - m, m, len, -1, 1);
          drawCropMark(sctx, m, sheetCanvas.height - m, len, 1, -1);
          drawCropMark(sctx, sheetCanvas.width - m, sheetCanvas.height - m, len, -1, -1);
          sctx.restore();
        }

        sheetCanvas.toBlob(function (blob) {
          if (!blob) {
            reject(new Error("Could not encode print sheet PNG in this browser."));
            return;
          }
          var filename = (sourceName || "sticker") + "-" + preset + "-sheet-300dpi.png";
          triggerDownload(blob, filename);
          resolve({
            filename: filename,
            count: layout.pack.count,
            cols: layout.pack.cols,
            rows: layout.pack.rows,
            sheetW: sheetCanvas.width,
            sheetH: sheetCanvas.height
          });
        }, "image/png");
      } catch (err) {
        reject(err);
      }
    });
  }

  function sanitizeBaseName(filename) {
    return String(filename || "sticker")
      .replace(/\.[^.]+$/, "")
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/^-+|-+$/g, "") || "sticker";
  }

  function loadImageFileToCanvas(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var maxIn = 2400;
        var scale = Math.min(1, maxIn / Math.max(img.naturalWidth, img.naturalHeight));
        var c = createCanvas(
          Math.max(1, Math.round(img.naturalWidth * scale)),
          Math.max(1, Math.round(img.naturalHeight * scale))
        );
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        resolve(c);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("Could not decode " + file.name));
      };
      img.src = url;
    });
  }

  function canvasToPngBytes(canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (!blob) {
          reject(new Error("PNG encoding failed."));
          return;
        }
        blob.arrayBuffer().then(function (buf) {
          resolve(new Uint8Array(buf));
        }).catch(reject);
      }, "image/png");
    });
  }

  function computeDimsForSource(srcW, srcH, targetSizeIn, radiusPxAt300) {
    if (targetSizeIn === 0) {
      var capScale = Math.min(1, (EXPORT_MAX_SIDE - radiusPxAt300 * 2 - 32) / Math.max(srcW, srcH));
      return {
        drawW: Math.max(1, Math.round(srcW * capScale)),
        drawH: Math.max(1, Math.round(srcH * capScale)),
        radiusPx: radiusPxAt300
      };
    }
    var targetMaxPx = Math.round(targetSizeIn * DPI);
    var artMaxPx = Math.max(120, targetMaxPx - radiusPxAt300 * 2);
    var scale = artMaxPx / Math.max(srcW, srcH);
    return {
      drawW: Math.max(1, Math.round(srcW * scale)),
      drawH: Math.max(1, Math.round(srcH * scale)),
      radiusPx: radiusPxAt300
    };
  }

  async function exportBatchZip(fileList, settings, onProgress) {
    var files = Array.prototype.slice.call(fileList || []).filter(function (f) {
      return f && /^image\/(png|webp|jpeg|jpg|gif)$/i.test(f.type || "");
    }).slice(0, 20);

    if (!files.length) {
      throw new Error("Please select between 1 and 20 PNG, WebP, or JPG files.");
    }

    var entries = [];
    var usedNames = Object.create(null);

    for (var i = 0; i < files.length; i++) {
      var file = files[i];
      if (typeof onProgress === "function") {
        onProgress(i, files.length, file.name);
      }
      var srcCanvas = await loadImageFileToCanvas(file);
      var dims = computeDimsForSource(srcCanvas.width, srcCanvas.height, settings.targetSizeIn, settings.radiusPxAt300);
      var rendered = renderFullComposed(srcCanvas, dims, settings);
      var bytes = await canvasToPngBytes(rendered.canvas);

      var base = sanitizeBaseName(file.name);
      var entryName = base + "-sticker-border-300dpi.png";
      var dupIdx = 2;
      while (usedNames[entryName]) {
        entryName = base + "-" + dupIdx + "-sticker-border-300dpi.png";
        dupIdx++;
      }
      usedNames[entryName] = true;
      entries.push({ name: entryName, bytes: bytes });
    }

    if (typeof onProgress === "function") {
      onProgress(files.length, files.length, "Packing ZIP...");
    }

    var zipBytes = ENG.buildZipArchive(entries);
    var blob = new Blob([zipBytes], { type: "application/zip" });
    var zipName = "stickerborder-batch-300dpi.zip";
    triggerDownload(blob, zipName);
    return { filename: zipName, fileCount: entries.length, byteLength: zipBytes.length };
  }

  root.StickerProTools = {
    SHEET_SPECS: SHEET_SPECS,
    computeSheetLayout: computeSheetLayout,
    exportCutLineSvg: exportCutLineSvg,
    exportPrintSheetPng: exportPrintSheetPng,
    exportBatchZip: exportBatchZip
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
