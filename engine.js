/* Pure algorithmic engine for StickerBorder (browser + Node CommonJS compatible) */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.StickerEngine = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var INF = 1e20;

  /**
   * 1D squared Euclidean Distance Transform (Felzenszwalb & Huttenlocher, O(n)).
   * f[p] holds initial cost (0 for foreground, INF for background).
   * Writes squared distances into out (Float64Array of length n).
   */
  function edt1d(f, n, out, v, z) {
    var k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;

    for (var q = 1; q < n; q++) {
      var fq = f[q] + q * q;
      var s;
      while (true) {
        var r = v[k];
        s = (fq - (f[r] + r * r)) / (2 * (q - r));
        if (s > z[k]) break;
        k--;
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }

    k = 0;
    for (var i = 0; i < n; i++) {
      while (z[k + 1] < i) k++;
      var dx = i - v[k];
      out[i] = dx * dx + f[v[k]];
    }
  }

  /**
   * 2D exact Euclidean Distance Transform from foreground pixels (mask[i] === 1).
   * Returns Float32Array of Euclidean distances in pixels.
   */
  function edt2d(mask, w, h) {
    var size = w * h;
    var grid = new Float64Array(size);
    for (var i = 0; i < size; i++) {
      grid[i] = mask[i] ? 0 : INF;
    }

    var maxDim = Math.max(w, h);
    var f = new Float64Array(maxDim);
    var d = new Float64Array(maxDim);
    var v = new Int32Array(maxDim);
    var z = new Float64Array(maxDim + 1);

    // Column pass
    for (var x = 0; x < w; x++) {
      for (var y = 0; y < h; y++) {
        f[y] = grid[y * w + x];
      }
      edt1d(f, h, d, v, z);
      for (var y2 = 0; y2 < h; y2++) {
        grid[y2 * w + x] = d[y2];
      }
    }

    // Row pass
    var dist = new Float32Array(size);
    for (var ry = 0; ry < h; ry++) {
      var rowOff = ry * w;
      for (var rx = 0; rx < w; rx++) {
        f[rx] = grid[rowOff + rx];
      }
      edt1d(f, w, d, v, z);
      for (var rx2 = 0; rx2 < w; rx2++) {
        var val = d[rx2];
        dist[rowOff + rx2] = val > 0 ? Math.sqrt(val) : 0;
      }
    }

    return dist;
  }

  function hexToRgb(hex) {
    var clean = String(hex || "#ffffff").replace(/^#/, "").trim();
    if (clean.length === 3) {
      clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    }
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
      return { r: 255, g: 255, b: 255 };
    }
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16)
    };
  }

  function colorDist(r1, g1, b1, r2, g2, b2) {
    var dr = r1 - r2;
    var dg = g1 - g2;
    var db = b1 - b2;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  }

  /**
   * Optional corner-seeded BFS flood-fill to strip solid backgrounds
   * (useful for JPGs or opaque PNGs). Leaves interior matching colors intact.
   */
  function removeEdgeBackground(rgba, w, h, tolerance) {
    var out = new Uint8ClampedArray(rgba);
    var tol = typeof tolerance === "number" ? tolerance : 28;
    var maxDist = Math.max(4, Math.min(240, tol * 2.4));
    var feather = 22;

    var corners = [
      0,
      (w - 1) * 4,
      (h - 1) * w * 4,
      ((h - 1) * w + (w - 1)) * 4
    ];

    var opaqueCorners = [];
    for (var c = 0; c < corners.length; c++) {
      var ci = corners[c];
      if (out[ci + 3] > 200) {
        opaqueCorners.push([out[ci], out[ci + 1], out[ci + 2]]);
      }
    }

    if (opaqueCorners.length === 0) {
      return { rgba: out, removedPixels: 0 };
    }

    // Pick corner color with highest neighbor agreement
    var bestIdx = 0;
    var bestScore = -1;
    for (var i = 0; i < opaqueCorners.length; i++) {
      var score = 0;
      for (var j = 0; j < opaqueCorners.length; j++) {
        if (colorDist(
          opaqueCorners[i][0], opaqueCorners[i][1], opaqueCorners[i][2],
          opaqueCorners[j][0], opaqueCorners[j][1], opaqueCorners[j][2]
        ) <= maxDist) {
          score++;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    var seed = opaqueCorners[bestIdx];
    var sr = seed[0];
    var sg = seed[1];
    var sb = seed[2];

    var size = w * h;
    var visited = new Uint8Array(size);
    var queue = new Int32Array(size);
    var head = 0;
    var tail = 0;
    var removedPixels = 0;

    function tryPush(idx) {
      if (visited[idx]) return;
      var p = idx * 4;
      if (out[p + 3] === 0) {
        visited[idx] = 1;
        queue[tail++] = idx;
        return;
      }
      var cd = colorDist(out[p], out[p + 1], out[p + 2], sr, sg, sb);
      if (cd <= maxDist) {
        visited[idx] = 1;
        out[p + 3] = 0;
        removedPixels++;
        queue[tail++] = idx;
      } else if (cd < maxDist + feather) {
        visited[idx] = 1;
        var ratio = (cd - maxDist) / feather;
        var nextA = Math.round(out[p + 3] * ratio);
        if (nextA < out[p + 3]) out[p + 3] = nextA;
      }
    }

    for (var bx = 0; bx < w; bx++) {
      tryPush(bx);
      tryPush((h - 1) * w + bx);
    }
    for (var by = 1; by < h - 1; by++) {
      tryPush(by * w);
      tryPush(by * w + (w - 1));
    }

    while (head < tail) {
      var cur = queue[head++];
      var cx = cur % w;
      var cy = (cur - cx) / w;
      if (cx > 0) tryPush(cur - 1);
      if (cx < w - 1) tryPush(cur + 1);
      if (cy > 0) tryPush(cur - w);
      if (cy < h - 1) tryPush(cur + w);
    }

    return { rgba: out, removedPixels: removedPixels };
  }

  /**
   * Detect whether an RGBA image has mostly opaque edges (hint for background removal).
   */
  function hasOpaqueBackground(rgba, w, h) {
    if (w < 4 || h < 4) return false;
    var samples = 0;
    var opaque = 0;
    var stepX = Math.max(1, Math.floor(w / 24));
    var stepY = Math.max(1, Math.floor(h / 24));
    for (var x = 0; x < w; x += stepX) {
      samples += 2;
      if (rgba[x * 4 + 3] > 220) opaque++;
      if (rgba[((h - 1) * w + x) * 4 + 3] > 220) opaque++;
    }
    for (var y = stepY; y < h - stepY; y += stepY) {
      samples += 2;
      if (rgba[y * w * 4 + 3] > 220) opaque++;
      if (rgba[(y * w + (w - 1)) * 4 + 3] > 220) opaque++;
    }
    return samples > 0 && opaque / samples > 0.9;
  }

  /**
   * Border-seeded BFS flood-fill to mark enclosed interior holes as solid (1).
   * Returns { filledMask, exteriorMask, holesFilledCount, filledPixelCount }.
   */
  function fillInteriorHoles(solidMask, w, h) {
    var size = w * h;
    var exterior = new Uint8Array(size);
    var queue = new Int32Array(size);
    var head = 0;
    var tail = 0;

    function seed(idx) {
      if (!exterior[idx] && solidMask[idx] === 0) {
        exterior[idx] = 1;
        queue[tail++] = idx;
      }
    }

    for (var x = 0; x < w; x++) {
      seed(x);
      seed((h - 1) * w + x);
    }
    for (var y = 1; y < h - 1; y++) {
      seed(y * w);
      seed(y * w + (w - 1));
    }

    while (head < tail) {
      var cur = queue[head++];
      var cx = cur % w;
      var cy = (cur - cx) / w;
      if (cx > 0) seed(cur - 1);
      if (cx < w - 1) seed(cur + 1);
      if (cy > 0) seed(cur - w);
      if (cy < h - 1) seed(cur + w);
    }

    var filledMask = new Uint8Array(solidMask);
    var filledPixelCount = 0;
    for (var i = 0; i < size; i++) {
      if (solidMask[i] === 0 && !exterior[i]) {
        filledMask[i] = 1;
        filledPixelCount++;
      }
    }

    // Count distinct filled hole pockets (4-connected components)
    var holesFilledCount = 0;
    if (filledPixelCount > 0) {
      var seenHole = new Uint8Array(size);
      var hq = new Int32Array(filledPixelCount);
      for (var k = 0; k < size; k++) {
        if (solidMask[k] === 0 && !exterior[k] && !seenHole[k]) {
          holesFilledCount++;
          var hh = 0;
          var ht = 0;
          seenHole[k] = 1;
          hq[ht++] = k;
          while (hh < ht) {
            var p = hq[hh++];
            var px = p % w;
            var py = (p - px) / w;
            if (px > 0 && solidMask[p - 1] === 0 && !exterior[p - 1] && !seenHole[p - 1]) {
              seenHole[p - 1] = 1;
              hq[ht++] = p - 1;
            }
            if (px < w - 1 && solidMask[p + 1] === 0 && !exterior[p + 1] && !seenHole[p + 1]) {
              seenHole[p + 1] = 1;
              hq[ht++] = p + 1;
            }
            if (py > 0 && solidMask[p - w] === 0 && !exterior[p - w] && !seenHole[p - w]) {
              seenHole[p - w] = 1;
              hq[ht++] = p - w;
            }
            if (py < h - 1 && solidMask[p + w] === 0 && !exterior[p + w] && !seenHole[p + w]) {
              seenHole[p + w] = 1;
              hq[ht++] = p + w;
            }
          }
        }
      }
    }

    return {
      filledMask: filledMask,
      exteriorMask: exterior,
      holesFilledCount: holesFilledCount,
      filledPixelCount: filledPixelCount
    };
  }

  function perpendicularDistSq(px, py, ax, ay, bx, by) {
    var dx = bx - ax;
    var dy = by - ay;
    if (dx === 0 && dy === 0) {
      var sx = px - ax;
      var sy = py - ay;
      return sx * sx + sy * sy;
    }
    var t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy);
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    var cx = ax + t * dx;
    var cy = ay + t * dy;
    var ex = px - cx;
    var ey = py - cy;
    return ex * ex + ey * ey;
  }

  function simplifyDP(pts, epsilon) {
    if (pts.length <= 4) return pts;
    var epsSq = epsilon * epsilon;
    var keep = new Uint8Array(pts.length);
    keep[0] = 1;
    keep[pts.length - 1] = 1;

    var stack = [[0, pts.length - 1]];
    while (stack.length > 0) {
      var seg = stack.pop();
      var start = seg[0];
      var end = seg[1];
      var maxDist = 0;
      var index = start;
      for (var i = start + 1; i < end; i++) {
        var d = perpendicularDistSq(
          pts[i][0], pts[i][1],
          pts[start][0], pts[start][1],
          pts[end][0], pts[end][1]
        );
        if (d > maxDist) {
          maxDist = d;
          index = i;
        }
      }
      if (maxDist > epsSq && index !== start) {
        keep[index] = 1;
        stack.push([start, index]);
        stack.push([index, end]);
      }
    }

    var out = [];
    for (var j = 0; j < pts.length; j++) {
      if (keep[j]) out.push(pts[j]);
    }
    return out;
  }

  /**
   * Moore-neighbor outer boundary trace on a binary solid mask, simplified via
   * Douglas-Peucker for clean dashed vector cut-line previews.
   */
  function buildStickerContourPoints(solidMask, w, h, epsilon) {
    var startX = -1;
    var startY = -1;
    outer: for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        if (solidMask[y * w + x]) {
          startX = x;
          startY = y;
          break outer;
        }
      }
    }
    if (startX === -1) return [];

    // 8-neighbors clockwise starting from West
    var dirs = [
      [-1, 0], [-1, -1], [0, -1], [1, -1],
      [1, 0], [1, 1], [0, 1], [-1, 1]
    ];

    var points = [[startX, startY]];
    var cx = startX;
    var cy = startY;
    var backDir = 0; // came from empty pixel to the West
    var maxSteps = Math.max(64, w * h * 2);

    for (var step = 0; step < maxSteps; step++) {
      var found = false;
      for (var i = 0; i < 8; i++) {
        var dirIdx = (backDir + i) % 8;
        var nx = cx + dirs[dirIdx][0];
        var ny = cy + dirs[dirIdx][1];
        if (nx >= 0 && nx < w && ny >= 0 && ny < h && solidMask[ny * w + nx]) {
          if (nx === startX && ny === startY && step > 1) {
            var eps = typeof epsilon === "number" ? epsilon : 1.4;
            var simplified = simplifyDP(points, eps);
            if (simplified.length > 2) {
              simplified.push([simplified[0][0], simplified[0][1]]);
            }
            return simplified;
          }
          points.push([nx, ny]);
          cx = nx;
          cy = ny;
          // Next search starts from the empty pixel before the direction we entered
          backDir = (dirIdx + 5) % 8;
          found = true;
          break;
        }
      }
      if (!found) break;
    }

    var epsFallback = typeof epsilon === "number" ? epsilon : 1.4;
    var outPts = simplifyDP(points, epsFallback);
    if (outPts.length > 2) {
      outPts.push([outPts[0][0], outPts[0][1]]);
    }
    return outPts;
  }

  /**
   * Computes optimal grid packing on a sheet (tries 0 deg and 90 deg rotation).
   */
  function computeSheetPacking(stickerWidthIn, stickerHeightIn, sheetW, sheetH, marginIn, gapIn) {
    var sw = Math.max(0.1, Number(stickerWidthIn) || 0);
    var sh = Math.max(0.1, Number(stickerHeightIn) || 0);
    var m = Math.max(0, Number(marginIn) || 0);
    var g = Math.max(0, Number(gapIn) || 0);
    var uw = sheetW - 2 * m;
    var uh = sheetH - 2 * m;

    if (uw <= 0 || uh <= 0) {
      return { count: 0, cols: 0, rows: 0, rotated: false, itemW: sw, itemH: sh, positions: [] };
    }

    function calc(w, h) {
      var cols = w <= uw + 1e-6 ? Math.floor((uw + g + 1e-6) / (w + g)) : 0;
      var rows = h <= uh + 1e-6 ? Math.floor((uh + g + 1e-6) / (h + g)) : 0;
      return { cols: Math.max(0, cols), rows: Math.max(0, rows), count: Math.max(0, cols) * Math.max(0, rows) };
    }

    var normal = calc(sw, sh);
    var rot = calc(sh, sw);
    var useRot = rot.count > normal.count;
    var best = useRot ? rot : normal;
    var itemW = useRot ? sh : sw;
    var itemH = useRot ? sw : sh;

    var positions = [];
    if (best.count > 0) {
      var gridW = best.cols * itemW + (best.cols - 1) * g;
      var gridH = best.rows * itemH + (best.rows - 1) * g;
      var startX = (sheetW - gridW) / 2;
      var startY = (sheetH - gridH) / 2;
      for (var r = 0; r < best.rows; r++) {
        for (var c = 0; c < best.cols; c++) {
          positions.push({
            x: startX + c * (itemW + g),
            y: startY + r * (itemH + g),
            w: itemW,
            h: itemH
          });
        }
      }
    }

    return {
      count: best.count,
      cols: best.cols,
      rows: best.rows,
      rotated: useRot,
      itemW: itemW,
      itemH: itemH,
      positions: positions
    };
  }

  /**
   * Pure RGBA sticker border composer.
   * Returns { rgba, width, height, solidMask, filledPixelCount, holesFilledCount, hadHoles, bgRemovedPixels }.
   */
  function composeStickerRGBA(srcRgba, srcW, srcH, opts) {
    var options = opts || {};
    var radiusPx = Math.max(0, Number(options.radiusPx) || 0);
    var alphaThreshold = typeof options.alphaThreshold === "number" ? options.alphaThreshold : 24;
    var fillHoles = options.fillHoles !== false;
    var borderRgb = hexToRgb(options.borderColor || "#ffffff");
    var scissorGuide = Boolean(options.scissorGuide);
    var removeBg = Boolean(options.removeBg);
    var bgTolerance = typeof options.bgTolerance === "number" ? options.bgTolerance : 28;
    var pad = Math.ceil(radiusPx) + 8;

    var processedSrc = srcRgba;
    var bgRemovedPixels = 0;
    if (removeBg) {
      var stripped = removeEdgeBackground(srcRgba, srcW, srcH, bgTolerance);
      processedSrc = stripped.rgba;
      bgRemovedPixels = stripped.removedPixels;
    }

    var W = srcW + pad * 2;
    var H = srcH + pad * 2;
    var size = W * H;

    var fgMask = new Uint8Array(size);
    var srcPad = new Uint8ClampedArray(size * 4);

    for (var y = 0; y < srcH; y++) {
      var srcRow = y * srcW * 4;
      var dstRow = ((y + pad) * W + pad) * 4;
      for (var x = 0; x < srcW; x++) {
        var si = srcRow + x * 4;
        var di = dstRow + x * 4;
        var a = processedSrc[si + 3];
        srcPad[di] = processedSrc[si];
        srcPad[di + 1] = processedSrc[si + 1];
        srcPad[di + 2] = processedSrc[si + 2];
        srcPad[di + 3] = a;
        if (a > alphaThreshold) {
          fgMask[(y + pad) * W + (x + pad)] = 1;
        }
      }
    }

    var dist = edt2d(fgMask, W, H);
    var solidMask = new Uint8Array(size);
    for (var i = 0; i < size; i++) {
      if (fgMask[i] || dist[i] <= radiusPx) {
        solidMask[i] = 1;
      }
    }

    var holesFilledCount = 0;
    var filledPixelCount = 0;
    var exteriorMask = null;

    if (fillHoles) {
      var holeRes = fillInteriorHoles(solidMask, W, H);
      solidMask = holeRes.filledMask;
      exteriorMask = holeRes.exteriorMask;
      holesFilledCount = holeRes.holesFilledCount;
      filledPixelCount = holeRes.filledPixelCount;
    } else if (scissorGuide) {
      // Compute exterior mask only for clean outer scissor line
      var extCheck = fillInteriorHoles(solidMask, W, H);
      exteriorMask = extCheck.exteriorMask;
    }

    var out = new Uint8ClampedArray(size * 4);
    var br = borderRgb.r;
    var bg = borderRgb.g;
    var bb = borderRgb.b;

    for (var p = 0; p < size; p++) {
      var o = p * 4;
      var borderAlpha = 0;

      if (solidMask[p]) {
        borderAlpha = 255;
      } else {
        var dp = dist[p];
        if (dp <= radiusPx + 0.65 && radiusPx > 0) {
          var t = Math.max(0, Math.min(1, radiusPx + 0.65 - dp));
          // Smoothstep anti-aliasing along outer rounded border
          borderAlpha = Math.round(t * t * (3 - 2 * t) * 255);
        }
      }

      if (borderAlpha > 0) {
        out[o] = br;
        out[o + 1] = bg;
        out[o + 2] = bb;
        out[o + 3] = borderAlpha;
      } else if (scissorGuide && (!exteriorMask || exteriorMask[p])) {
        var gd = dist[p];
        if (gd >= radiusPx + 2.5 && gd < radiusPx + 3.6) {
          out[o] = 148;
          out[o + 1] = 163;
          out[o + 2] = 184;
          out[o + 3] = 180;
        }
      }

      // Alpha-composite original artwork cleanly on top (Porter-Duff source-over)
      var sa = srcPad[o + 3] / 255;
      if (sa > 0) {
        var da = out[o + 3] / 255;
        var outA = sa + da * (1 - sa);
        if (outA > 0) {
          out[o] = Math.round((srcPad[o] * sa + out[o] * da * (1 - sa)) / outA);
          out[o + 1] = Math.round((srcPad[o + 1] * sa + out[o + 1] * da * (1 - sa)) / outA);
          out[o + 2] = Math.round((srcPad[o + 2] * sa + out[o + 2] * da * (1 - sa)) / outA);
          out[o + 3] = Math.round(outA * 255);
        }
      }
    }

    return {
      rgba: out,
      width: W,
      height: H,
      solidMask: solidMask,
      filledPixelCount: filledPixelCount,
      holesFilledCount: holesFilledCount,
      hadHoles: filledPixelCount > 0,
      bgRemovedPixels: bgRemovedPixels
    };
  }

  /* ---------- Pro Export Primitives (SVG Cut-Line & Pure-JS ZIP Store) ---------- */
  var CRC32_TABLE = null;
  function getCrc32Table() {
    if (CRC32_TABLE) return CRC32_TABLE;
    CRC32_TABLE = new Uint32Array(256);
    for (var i = 0; i < 256; i++) {
      var c = i;
      for (var j = 0; j < 8; j++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      CRC32_TABLE[i] = c >>> 0;
    }
    return CRC32_TABLE;
  }

  function crc32(bytes) {
    var table = getCrc32Table();
    var c = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) {
      c = table[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function encodeUtf8(str) {
    if (typeof TextEncoder !== "undefined") {
      return new TextEncoder().encode(str);
    }
    var buf = [];
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i);
      if (code < 0x80) buf.push(code);
      else if (code < 0x800) {
        buf.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      } else {
        buf.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
      }
    }
    return new Uint8Array(buf);
  }

  function buildCutLineSVG(solidMask, width, height, dpi, opts) {
    var options = opts || {};
    var targetDpi = Math.max(72, Number(dpi) || 300);
    var epsilon = typeof options.epsilon === "number" ? options.epsilon : 1.2;
    var includeSilhouette = options.includeSilhouette !== false;
    var strokeColor = options.strokeColor || "#ff00aa";
    var pts = buildStickerContourPoints(solidMask, width, height, epsilon);
    var wIn = (width / targetDpi).toFixed(4);
    var hIn = (height / targetDpi).toFixed(4);

    if (pts.length < 3) {
      return {
        svg: '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="' + wIn + 'in" height="' + hIn + 'in" viewBox="0 0 ' + width + " " + height + '"></svg>\n',
        pointCount: 0,
        widthIn: Number(wIn),
        heightIn: Number(hIn)
      };
    }

    var cmds = [];
    for (var i = 0; i < pts.length; i++) {
      var px = Math.round(pts[i][0] * 100) / 100;
      var py = Math.round(pts[i][1] * 100) / 100;
      cmds.push((i === 0 ? "M " : "L ") + px + " " + py);
    }
    var dAttr = cmds.join(" ") + " Z";

    var layers = [];
    if (includeSilhouette) {
      layers.push('  <path id="sticker-silhouette" d="' + dAttr + '" fill="#ffffff" stroke="none"/>');
    }
    layers.push('  <path id="sticker-cut-line" d="' + dAttr + '" fill="none" stroke="' + strokeColor + '" stroke-width="1" vector-effect="non-scaling-stroke"/>');

    var svg =
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + wIn + 'in" height="' + hIn + 'in" viewBox="0 0 ' + width + " " + height + '">\n' +
      "  <title>StickerBorder Die-Cut Contour</title>\n" +
      layers.join("\n") + "\n" +
      "</svg>\n";

    return {
      svg: svg,
      pointCount: pts.length,
      widthIn: Number(wIn),
      heightIn: Number(hIn)
    };
  }

  function sanitizeZipEntryName(name) {
    var clean = String(name || "sticker.png").replace(/\\/g, "/");
    var parts = clean.split("/").filter(function (seg) {
      return seg && seg !== "." && seg !== "..";
    });
    return parts.join("/") || "sticker.png";
  }

  function buildZipArchive(entries) {
    var list = Array.isArray(entries) ? entries : [];
    var localParts = [];
    var centralParts = [];
    var offset = 0;

    for (var i = 0; i < list.length; i++) {
      var entry = list[i];
      var nameBytes = encodeUtf8(sanitizeZipEntryName(entry.name));
      var dataBytes = entry.bytes instanceof Uint8Array ? entry.bytes : new Uint8Array(entry.bytes || []);
      var sum = crc32(dataBytes);
      var size = dataBytes.length;

      // Local File Header (30 bytes + filename)
      var lh = new Uint8Array(30 + nameBytes.length);
      var lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true); // signature
      lv.setUint16(4, 20, true);         // version needed
      lv.setUint16(6, 0x0800, true);     // UTF-8 filename flag
      lv.setUint16(8, 0, true);          // method 0 = Store
      lv.setUint16(10, 0, true);         // mod time
      lv.setUint16(12, 0x5d97, true);    // mod date (2026-12-23)
      lv.setUint32(14, sum, true);       // crc-32
      lv.setUint32(18, size, true);      // compressed size
      lv.setUint32(22, size, true);      // uncompressed size
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);         // extra length
      lh.set(nameBytes, 30);

      localParts.push(lh, dataBytes);

      // Central Directory Header (46 bytes + filename)
      var ch = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true); // signature
      cv.setUint16(4, 20, true);         // version made by
      cv.setUint16(6, 20, true);         // version needed
      cv.setUint16(8, 0x0800, true);     // UTF-8 flag
      cv.setUint16(10, 0, true);         // method 0 = Store
      cv.setUint16(12, 0, true);         // mod time
      cv.setUint16(14, 0x5d97, true);    // mod date
      cv.setUint32(16, sum, true);       // crc-32
      cv.setUint32(20, size, true);      // compressed size
      cv.setUint32(24, size, true);      // uncompressed size
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);         // extra length
      cv.setUint16(32, 0, true);         // comment length
      cv.setUint16(34, 0, true);         // disk number start
      cv.setUint16(36, 0, true);         // internal attrs
      cv.setUint32(38, 0, true);         // external attrs
      cv.setUint32(42, offset, true);    // relative offset of local header
      ch.set(nameBytes, 46);

      centralParts.push(ch);
      offset += lh.length + dataBytes.length;
    }

    var cdSize = 0;
    for (var j = 0; j < centralParts.length; j++) {
      cdSize += centralParts[j].length;
    }

    // End of Central Directory Record (22 bytes)
    var eocd = new Uint8Array(22);
    var ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, list.length, true);
    ev.setUint16(10, list.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    var totalLen = offset + cdSize + eocd.length;
    var out = new Uint8Array(totalLen);
    var pos = 0;
    for (var a = 0; a < localParts.length; a++) {
      out.set(localParts[a], pos);
      pos += localParts[a].length;
    }
    for (var b = 0; b < centralParts.length; b++) {
      out.set(centralParts[b], pos);
      pos += centralParts[b].length;
    }
    out.set(eocd, pos);
    return out;
  }

  return {
    edt1d: edt1d,
    edt2d: edt2d,
    removeEdgeBackground: removeEdgeBackground,
    hasOpaqueBackground: hasOpaqueBackground,
    fillInteriorHoles: fillInteriorHoles,
    buildStickerContourPoints: buildStickerContourPoints,
    buildCutLineSVG: buildCutLineSVG,
    buildZipArchive: buildZipArchive,
    computeSheetPacking: computeSheetPacking,
    composeStickerRGBA: composeStickerRGBA
  };
});
