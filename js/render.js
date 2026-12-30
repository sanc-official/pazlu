(function (root) {
  'use strict';

  var CONFIG = root.SHIO.CONFIG;
  var Core = root.SHIO.Core;

  var ROWS = CONFIG.ROWS;
  var COLS = CONFIG.COLS;
  var PAL = CONFIG.PALETTE;
  var GLASS = CONFIG.GLASS_TYPES;

  var fxMap = new WeakMap();

  function getFx(canvas) {
    var fx = fxMap.get(canvas);
    if (!fx) {
      fx = {
        particles: [],
        rings: [],
        popAnims: [],
        popups: [],
        swapTrails: [],
        tideOrbs: [],
        prevFalling: {},
        landingBounce: {},
        microShake: 0,
        prismFlash: 0,
        cursorVisX: null,
        cursorVisY: null,
        glintClock: 0,
        panicMix: 0,
        panicPhase: 0
      };
      fxMap.set(canvas, fx);
    }
    return fx;
  }

  function easeOutCubic(t) {
    var u = 1 - Math.max(0, Math.min(1, t));
    return 1 - u * u * u;
  }

  function easeOutQuad(t) {
    var u = 1 - Math.max(0, Math.min(1, t));
    return 1 - u * u;
  }

  function easeOutBack(t) {
    var c1 = 1.70158;
    var c3 = c1 + 1;
    var x = Math.max(0, Math.min(1, t)) - 1;
    return 1 + c3 * x * x * x + c1 * x * x;
  }

  function prefersReducedMotion() {
    return typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function roundedRectPath(ctx, x, y, w, h, rad) {
    var r = Math.min(rad, w * 0.5, h * 0.5);
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function getGemPolygon(typeIdx, x, y, s, inset) {
    var x0 = x + inset;
    var y0 = y + inset;
    var x1 = x + s - inset;
    var y1 = y + s - inset;
    var w = x1 - x0;
    var h = y1 - y0;
    var cx = x0 + w * 0.5;
    var cy = y0 + h * 0.5;

    if (typeIdx === 0) {
      var ch = w * 0.24;
      return [
        [x0 + ch, y0], [x1 - ch, y0],
        [x1, y0 + ch], [x1, y1 - ch],
        [x1 - ch, y1], [x0 + ch, y1],
        [x0, y1 - ch], [x0, y0 + ch]
      ];
    }
    if (typeIdx === 1) {
      var ch1 = w * 0.1;
      return [
        [x0 + ch1, y0], [x1 - ch1, y0],
        [x1, y0 + ch1], [x1, y1 - ch1],
        [x1 - ch1, y1], [x0 + ch1, y1],
        [x0, y1 - ch1], [x0, y0 + ch1]
      ];
    }
    if (typeIdx === 2) {
      return [
        [x0 + w * 0.22, y0 + h * 0.04],
        [x1 - w * 0.22, y0 + h * 0.04],
        [x1, cy],
        [x1 - w * 0.22, y1 - h * 0.04],
        [x0 + w * 0.22, y1 - h * 0.04],
        [x0, cy]
      ];
    }
    if (typeIdx === 3) {
      var pts3 = [];
      var rx = w * 0.49;
      var ry = h * 0.49;
      for (var i = 0; i < 12; i++) {
        var ang = (i / 12) * Math.PI * 2 - Math.PI * 0.5;
        var sq = 0.96 + 0.04 * Math.abs(Math.cos(ang * 2));
        pts3.push([cx + Math.cos(ang) * rx * sq, cy + Math.sin(ang) * ry * sq]);
      }
      return pts3;
    }
    if (typeIdx === 4) {
      return [
        [x0 + w * 0.24, y0],
        [x1 - w * 0.24, y0],
        [x1 - w * 0.06, y0 + h * 0.34],
        [x1, y1 - h * 0.16],
        [x1 - w * 0.14, y1],
        [x0 + w * 0.14, y1],
        [x0, y1 - h * 0.16],
        [x0 + w * 0.06, y0 + h * 0.34]
      ];
    }
    return [
      [cx, y0],
      [x1 - w * 0.12, y0 + h * 0.16],
      [x1, cy],
      [x1 - w * 0.12, y1 - h * 0.16],
      [cx, y1],
      [x0 + w * 0.12, y1 - h * 0.16],
      [x0, cy],
      [x0 + w * 0.12, y0 + h * 0.16]
    ];
  }

  function tracePoly(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
    ctx.closePath();
  }

  function drawGlassPiece(ctx, x, y, size, typeIdx, opts) {
    opts = opts || {};
    if (opts.popped) return;

    var g = GLASS[typeIdx] || GLASS[0];
    var pad = Math.max(1.2, size * 0.04);
    var bevel = Math.max(2.6, size * 0.175);
    var cx = x + size * 0.5;
    var cy = y + size * 0.5;
    var r = size * 0.5 - pad;

    ctx.save();
    if (opts.alpha !== undefined) {
      ctx.globalAlpha = opts.alpha;
    }

    var outer = getGemPolygon(typeIdx, x, y, size, pad);
    var inner = getGemPolygon(typeIdx, x, y, size, pad + bevel);

    ctx.fillStyle = 'rgba(4, 10, 16, 0.45)';
    ctx.save();
    ctx.translate(0, Math.max(1, size * 0.04));
    tracePoly(ctx, outer);
    ctx.fill();
    ctx.restore();

    tracePoly(ctx, outer);
    ctx.fillStyle = opts.seaweed ? '#2B3B38' : g.mid;
    ctx.fill();

    var n = outer.length;
    for (var i = 0; i < n; i++) {
      var j = (i + 1) % n;
      var mx = (outer[i][0] + outer[j][0]) * 0.5 - cx;
      var my = (outer[i][1] + outer[j][1]) * 0.5 - cy;
      var len = Math.sqrt(mx * mx + my * my) || 1;
      var lightDot = (-0.62 * mx - 0.78 * my) / len;

      ctx.beginPath();
      ctx.moveTo(outer[i][0], outer[i][1]);
      ctx.lineTo(outer[j][0], outer[j][1]);
      ctx.lineTo(inner[j][0], inner[j][1]);
      ctx.lineTo(inner[i][0], inner[i][1]);
      ctx.closePath();

      if (opts.seaweed) {
        ctx.fillStyle = lightDot > 0.25 ? '#4E665F' : (lightDot < -0.2 ? '#1A2624' : '#31443F');
      } else if (lightDot > 0.35) {
        ctx.fillStyle = g.light;
      } else if (lightDot > -0.1) {
        ctx.fillStyle = g.color;
      } else if (lightDot > -0.55) {
        ctx.fillStyle = g.mid;
      } else {
        ctx.fillStyle = g.dark;
      }
      ctx.fill();

      ctx.strokeStyle = opts.seaweed
        ? 'rgba(12, 22, 20, 0.45)'
        : (lightDot > 0.2 ? 'rgba(255, 255, 255, 0.35)' : 'rgba(8, 16, 26, 0.28)');
      ctx.lineWidth = Math.max(0.6, size * 0.02);
      ctx.stroke();
    }

    tracePoly(ctx, inner);
    var tableGrad = ctx.createLinearGradient(cx, y + pad + bevel, cx, y + size - pad - bevel);
    if (opts.seaweed) {
      tableGrad.addColorStop(0, '#22312E');
      tableGrad.addColorStop(0.5, g.dark);
      tableGrad.addColorStop(1, '#2D423B');
    } else {
      tableGrad.addColorStop(0, g.dark);
      tableGrad.addColorStop(0.32, g.color);
      tableGrad.addColorStop(0.82, g.light);
      tableGrad.addColorStop(1, g.glow);
    }
    ctx.fillStyle = tableGrad;
    ctx.fill();

    ctx.strokeStyle = opts.seaweed ? 'rgba(90, 193, 123, 0.35)' : 'rgba(255, 255, 255, 0.52)';
    ctx.lineWidth = Math.max(0.8, size * 0.025);
    ctx.stroke();

    tracePoly(ctx, outer);
    ctx.lineWidth = Math.max(1.2, size * 0.048);
    ctx.strokeStyle = opts.flashing
      ? '#FFFFFF'
      : (opts.seaweed ? '#11211B' : 'rgba(10, 18, 28, 0.85)');
    ctx.stroke();

    if (!opts.seaweed && size >= 16) {
      ctx.save();
      tracePoly(ctx, inner);
      ctx.clip();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.beginPath();
      ctx.ellipse(cx - r * 0.28, cy - r * 0.32, r * 0.38, r * 0.16, -0.58, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    var markColor = typeIdx === 5 ? '#153A4A' : 'rgba(255, 253, 245, 0.94)';
    var markShadow = typeIdx === 5 ? 'rgba(255, 255, 255, 0.65)' : 'rgba(12, 22, 34, 0.58)';
    if (opts.seaweed) {
      markColor = 'rgba(220, 238, 228, 0.55)';
      markShadow = 'rgba(8, 16, 14, 0.7)';
    }
    var lw = Math.max(1.1, size * 0.058);
    var mr = r * 0.56;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    function strokeCrest(drawFn) {
      ctx.strokeStyle = markShadow;
      ctx.lineWidth = lw + 1.3;
      ctx.beginPath();
      drawFn();
      ctx.stroke();

      ctx.strokeStyle = markColor;
      ctx.lineWidth = lw;
      ctx.beginPath();
      drawFn();
      ctx.stroke();
    }

    if (typeIdx === 0) {
      strokeCrest(function () {
        ctx.moveTo(cx, cy + mr * 0.72);
        ctx.lineTo(cx, cy - mr * 0.72);
        ctx.moveTo(cx - mr * 0.12, cy + mr * 0.66);
        ctx.lineTo(cx - mr * 0.65, cy - mr * 0.42);
        ctx.moveTo(cx + mr * 0.12, cy + mr * 0.66);
        ctx.lineTo(cx + mr * 0.65, cy - mr * 0.42);
      });
    } else if (typeIdx === 1) {
      strokeCrest(function () {
        ctx.moveTo(cx, cy - mr * 0.66);
        ctx.lineTo(cx, cy + mr * 0.66);
        ctx.moveTo(cx - mr * 0.48, cy - mr * 0.25);
        ctx.lineTo(cx + mr * 0.48, cy - mr * 0.25);
        ctx.moveTo(cx - mr * 0.58, cy + mr * 0.26);
        ctx.quadraticCurveTo(cx, cy + mr * 0.92, cx + mr * 0.58, cy + mr * 0.26);
      });
    } else if (typeIdx === 2) {
      strokeCrest(function () {
        ctx.arc(cx - mr * 0.18, cy, mr * 0.48, -0.55 * Math.PI, 0.55 * Math.PI);
        ctx.moveTo(cx + mr * 0.28, cy - mr * 0.34);
        ctx.arc(cx + mr * 0.2, cy, mr * 0.38, -0.5 * Math.PI, 0.5 * Math.PI);
      });
      ctx.fillStyle = markColor;
      ctx.beginPath();
      ctx.arc(cx - mr * 0.54, cy - mr * 0.05, Math.max(1.2, size * 0.05), 0, Math.PI * 2);
      ctx.fill();
    } else if (typeIdx === 3) {
      ctx.fillStyle = markShadow;
      ctx.beginPath();
      ctx.arc(cx + mr * 0.08, cy + 0.8, mr * 0.72, 0.32 * Math.PI, 1.68 * Math.PI, false);
      ctx.quadraticCurveTo(cx - mr * 0.24, cy + 0.8, cx + mr * 0.44, cy + mr * 0.62 + 0.8);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = markColor;
      ctx.beginPath();
      ctx.arc(cx + mr * 0.06, cy, mr * 0.7, 0.32 * Math.PI, 1.68 * Math.PI, false);
      ctx.quadraticCurveTo(cx - mr * 0.24, cy, cx + mr * 0.42, cy + mr * 0.6);
      ctx.closePath();
      ctx.fill();
    } else if (typeIdx === 4) {
      strokeCrest(function () {
        ctx.moveTo(cx - mr * 0.56, cy + mr * 0.08);
        ctx.lineTo(cx + mr * 0.56, cy + mr * 0.08);
        ctx.moveTo(cx - mr * 0.68, cy + mr * 0.42);
        ctx.lineTo(cx + mr * 0.68, cy + mr * 0.42);
        ctx.moveTo(cx - mr * 0.42, cy - mr * 0.25);
        ctx.quadraticCurveTo(cx, cy - mr * 0.72, cx + mr * 0.42, cy - mr * 0.25);
      });
      ctx.fillStyle = markColor;
      ctx.beginPath();
      ctx.arc(cx, cy + mr * 0.74, Math.max(1.3, size * 0.055), 0, Math.PI * 2);
      ctx.fill();
    } else {
      strokeCrest(function () {
        ctx.moveTo(cx - mr * 0.74, cy - mr * 0.14);
        ctx.bezierCurveTo(cx - mr * 0.25, cy - mr * 0.68, cx + mr * 0.22, cy + mr * 0.34, cx + mr * 0.74, cy - mr * 0.22);
        ctx.moveTo(cx - mr * 0.74, cy + mr * 0.32);
        ctx.bezierCurveTo(cx - mr * 0.25, cy - mr * 0.22, cx + mr * 0.22, cy + mr * 0.8, cx + mr * 0.74, cy + mr * 0.24);
      });
    }

    if (!opts.seaweed && size >= 24) {
      var gx = x + pad + bevel * 0.7;
      var gy = y + pad + bevel * 0.7;
      var gr = Math.max(1.5, size * 0.055);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.beginPath();
      ctx.moveTo(gx, gy - gr * 1.4);
      ctx.lineTo(gx + gr * 0.35, gy - gr * 0.35);
      ctx.lineTo(gx + gr * 1.4, gy);
      ctx.lineTo(gx + gr * 0.35, gy + gr * 0.35);
      ctx.lineTo(gx, gy + gr * 1.4);
      ctx.lineTo(gx - gr * 0.35, gy + gr * 0.35);
      ctx.lineTo(gx - gr * 1.4, gy);
      ctx.lineTo(gx - gr * 0.35, gy - gr * 0.35);
      ctx.closePath();
      ctx.fill();
    }

    if (opts.flashing || (opts.ambientSheen !== undefined && opts.ambientSheen >= 0 && opts.ambientSheen <= 1)) {
      // Smooth glossy diagonal sheen sweep across the gem
      var sp = opts.flashing ? opts.sheenProgress : opts.ambientSheen;
      if (sp !== undefined && sp >= 0 && sp <= 1) {
        ctx.save();
        tracePoly(ctx, outer);
        ctx.clip();
        var sweepX = x + (sp * 1.8 - 0.4) * size;
        var sheenGrad = ctx.createLinearGradient(sweepX - size * 0.28, y, sweepX + size * 0.28, y + size);
        var peakA = opts.flashing ? 0.78 : 0.36;
        sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
        sheenGrad.addColorStop(0.5, 'rgba(255, 255, 255, ' + peakA + ')');
        sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = sheenGrad;
        ctx.fillRect(x, y, size, size);
        ctx.restore();
      }
      if (opts.flashing) {
        tracePoly(ctx, outer);
        ctx.fillStyle = 'rgba(255, 255, 245, ' + (opts.flashAlpha !== undefined ? opts.flashAlpha : 0.42) + ')';
        ctx.fill();
      }
    }

    if (opts.seaweed) {
      ctx.strokeStyle = '#112E1E';
      ctx.lineWidth = Math.max(2.6, size * 0.14);
      ctx.beginPath();
      ctx.moveTo(x + pad + 1, y + size * 0.26);
      ctx.quadraticCurveTo(cx, y + size * 0.48, x + size - pad - 1, y + size * 0.22);
      ctx.moveTo(x + pad + 1, y + size * 0.76);
      ctx.quadraticCurveTo(cx, y + size * 0.54, x + size - pad - 1, y + size * 0.78);
      ctx.stroke();

      ctx.strokeStyle = '#58C479';
      ctx.lineWidth = Math.max(1.3, size * 0.07);
      ctx.beginPath();
      ctx.moveTo(x + pad + 1, y + size * 0.26);
      ctx.quadraticCurveTo(cx, y + size * 0.48, x + size - pad - 1, y + size * 0.22);
      ctx.moveTo(x + pad + 1, y + size * 0.76);
      ctx.quadraticCurveTo(cx, y + size * 0.54, x + size - pad - 1, y + size * 0.78);
      ctx.stroke();

      ctx.strokeStyle = '#256940';
      ctx.lineWidth = Math.max(1.8, size * 0.085);
      ctx.beginPath();
      ctx.moveTo(x + size * 0.22, y + pad + 1);
      ctx.lineTo(x + size * 0.78, y + size - pad - 1);
      ctx.stroke();
    }

    ctx.restore();
  }

  // Draw a Panel-de-Pon style garbage bar / multi-row slab (1 row or thick multi-row merged block)
  function drawGarbageBar(ctx, x, y, w, h, cellSize, opts) {
    opts = opts || {};
    var pad = Math.max(1.2, cellSize * 0.04);
    var bx = x + pad;
    var by = y + pad;
    var bw = Math.max(4, w - pad * 2);
    var bh = Math.max(4, h - pad * 2);
    var rad = Math.max(3.5, cellSize * 0.14);
    var cols = opts.cols || Math.max(1, Math.round(w / cellSize));
    var rows = opts.rows || Math.max(1, Math.round(h / cellSize));
    var pal = opts.palette || {
      base: '#DF64C8',
      light: '#FFB5F0',
      dark: '#872478',
      dot: '#BA3EA3',
      mark: '#FFED75'
    };

    ctx.save();

    // Crisp drop shadow beneath slab
    ctx.fillStyle = 'rgba(4, 10, 16, 0.52)';
    ctx.beginPath();
    roundedRectPath(ctx, bx, by + 2.2, bw, bh, rad);
    ctx.fill();

    // Main body fill: bright character-colored slab normally, dotted silver-grey slab while thawing!
    var bodyGrad = ctx.createLinearGradient(bx, by, bx, by + bh);
    if (opts.thawing) {
      bodyGrad.addColorStop(0, '#B8C4CE');
      bodyGrad.addColorStop(0.5, '#8B98A4');
      bodyGrad.addColorStop(1, '#63707C');
    } else {
      bodyGrad.addColorStop(0, pal.light);
      bodyGrad.addColorStop(0.16, pal.base);
      bodyGrad.addColorStop(0.84, pal.base);
      bodyGrad.addColorStop(1, pal.dark);
    }
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    roundedRectPath(ctx, bx, by, bw, bh, rad);
    ctx.fill();

    // Clip interior for bevel frame, pixel-crisp pattern, cracks, and symbols
    var bevel = Math.max(2.5, Math.min(5.5, cellSize * 0.12));
    ctx.save();
    ctx.beginPath();
    roundedRectPath(ctx, bx, by, bw, bh, rad);
    ctx.clip();

    // Classic Panel-de-Pon 3D raised bevel edges (top/left bright, bottom/right deep)
    ctx.fillStyle = opts.thawing ? 'rgba(240, 248, 255, 0.58)' : 'rgba(255, 255, 255, 0.42)';
    ctx.fillRect(bx, by, bw, bevel);
    ctx.fillRect(bx, by, bevel, bh);
    ctx.fillStyle = opts.thawing ? 'rgba(32, 42, 52, 0.52)' : 'rgba(20, 8, 24, 0.36)';
    ctx.fillRect(bx, by + bh - bevel, bw, bevel);
    ctx.fillRect(bx + bw - bevel, by, bevel, bh);

    // Subtle inner hairline frame
    ctx.strokeStyle = opts.thawing ? 'rgba(255, 255, 255, 0.28)' : 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx + bevel + 0.5, by + bevel + 0.5, Math.max(1, bw - bevel * 2 - 1), Math.max(1, bh - bevel * 2 - 1));

    if (opts.thawing) {
      // Thawing silver-grey dotted / cracked stone texture (Panel-de-Pon style!)
      var dotStep = Math.max(6, cellSize * 0.24);
      for (var dy = by + bevel + 3; dy < by + bh - bevel - 2; dy += dotStep) {
        for (var dx = bx + bevel + 3; dx < bx + bw - bevel - 2; dx += dotStep) {
          var parity = (Math.round(dx / dotStep) + Math.round(dy / dotStep)) % 2;
          ctx.fillStyle = parity === 0 ? 'rgba(255, 255, 255, 0.32)' : 'rgba(36, 46, 56, 0.34)';
          ctx.fillRect(dx, dy, 2.2, 2.2);
        }
      }
      // Subtle crack lines across thawing bar
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.2;
      for (var ck = 1; ck < cols; ck++) {
        var ckx = x + ck * cellSize;
        ctx.beginPath();
        ctx.moveTo(ckx, by + bevel);
        ctx.lineTo(ckx - 3, by + bh * 0.45);
        ctx.lineTo(ckx + 2, by + bh * 0.72);
        ctx.lineTo(ckx - 1, by + bh - bevel);
        ctx.stroke();
      }
    } else {
      // Panel-de-Pon style star/flower dot motif tiled cleanly per cell across the slab!
      var faceRow = 0; // Face sits centered on top row for multi-row slabs (just like Panel-de-Pon!)
      var faceMidCol = (cols - 1) * 0.5;
      for (var pr = 0; pr < rows; pr++) {
        for (var pc = 0; pc < cols; pc++) {
          // Skip center face area on the face row and end crescent marks on top row
          var isFaceCell = (pr === faceRow) && Math.abs(pc - faceMidCol) <= (cols >= 4 ? 0.65 : 0.5);
          var isMarkCell = (pr === faceRow) && cols >= 3 && (pc === 0 || pc === cols - 1);
          if (isFaceCell || isMarkCell) continue;

          var dcx = x + (pc + 0.5) * cellSize;
          var dcy = y + (pr + 0.5) * cellSize;
          var dr = Math.max(2.6, cellSize * 0.14);
          // 4-point star / flower cross dot (iconic Panel-de-Pon slab texture)
          ctx.fillStyle = pal.dot;
          ctx.beginPath();
          ctx.moveTo(dcx, dcy - dr * 1.15);
          ctx.lineTo(dcx + dr * 0.38, dcy - dr * 0.38);
          ctx.lineTo(dcx + dr * 1.15, dcy);
          ctx.lineTo(dcx + dr * 0.38, dcy + dr * 0.38);
          ctx.lineTo(dcx, dcy + dr * 1.15);
          ctx.lineTo(dcx - dr * 0.38, dcy + dr * 0.38);
          ctx.lineTo(dcx - dr * 1.15, dcy);
          ctx.lineTo(dcx - dr * 0.38, dcy - dr * 0.38);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
          ctx.beginPath();
          ctx.arc(dcx, dcy, dr * 0.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Subtle column alignment notches along bottom edge only (keeps slab unified while helping aim!)
      if (cols > 1) {
        ctx.strokeStyle = 'rgba(18, 10, 22, 0.20)';
        ctx.lineWidth = 1;
        for (var sc = 1; sc < cols; sc++) {
          var seamX = x + sc * cellSize;
          ctx.beginPath();
          ctx.moveTo(seamX, by + bh - bevel - 4);
          ctx.lineTo(seamX, by + bh - bevel);
          ctx.stroke();
        }
      }

      // End crescent / sea-moon emblems on both ends of the top row (iconic Panel-de-Pon detail!)
      if (cols >= 3 && (!opts.isCompact || bw >= cellSize * 2.5)) {
        var mkY = y + cellSize * 0.5;
        var mkR = Math.max(3.2, cellSize * 0.17);
        var ends = [
          { mx: x + cellSize * 0.52, flip: 1 },
          { mx: x + (cols - 0.52) * cellSize, flip: -1 }
        ];
        for (var ei = 0; ei < ends.length; ei++) {
          var em = ends[ei];
          ctx.save();
          ctx.translate(em.mx, mkY);
          ctx.scale(em.flip, 1);
          // Crescent moon glow & shape
          ctx.fillStyle = 'rgba(30, 14, 24, 0.28)';
          ctx.beginPath();
          ctx.arc(0, 1.2, mkR, 0.25 * Math.PI, 1.75 * Math.PI, false);
          ctx.quadraticCurveTo(-mkR * 0.25, 1.2, mkR * 0.7, mkR * 0.7 + 1.2);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = pal.mark || '#FFED75';
          ctx.beginPath();
          ctx.arc(0, 0, mkR, 0.25 * Math.PI, 1.75 * Math.PI, false);
          ctx.quadraticCurveTo(-mkR * 0.25, 0, mkR * 0.7, mkR * 0.7);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // Cute Panel-de-Pon smiling / surprised face centered on the slab!
      if (!opts.isCompact || bw >= cellSize * 2) {
        var fcx = bx + bw * 0.5;
        var fcy = y + cellSize * 0.5;
        var eyeGap = Math.max(5.5, cellSize * 0.24);
        var eyeR = Math.max(2.1, cellSize * 0.085);

        // Rosy cheeks
        ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
        ctx.beginPath();
        ctx.ellipse(fcx - eyeGap * 1.45, fcy + eyeR * 0.9, eyeR * 1.15, eyeR * 0.65, 0, 0, Math.PI * 2);
        ctx.ellipse(fcx + eyeGap * 1.45, fcy + eyeR * 0.9, eyeR * 1.15, eyeR * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();

        // Crisp dark eyes with bright white specular catchlight
        ctx.fillStyle = '#1E1626';
        ctx.beginPath();
        ctx.ellipse(fcx - eyeGap, fcy - eyeR * 0.15, eyeR * 0.95, eyeR * 1.15, 0, 0, Math.PI * 2);
        ctx.ellipse(fcx + eyeGap, fcy - eyeR * 0.15, eyeR * 0.95, eyeR * 1.15, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(fcx - eyeGap - eyeR * 0.28, fcy - eyeR * 0.52, eyeR * 0.42, 0, Math.PI * 2);
        ctx.arc(fcx + eyeGap - eyeR * 0.28, fcy - eyeR * 0.52, eyeR * 0.42, 0, Math.PI * 2);
        ctx.fill();

        // Cute mouth: surprised 'o' while falling, happy grin once landed!
        if (opts.falling) {
          ctx.fillStyle = '#1E1626';
          ctx.beginPath();
          ctx.ellipse(fcx, fcy + eyeR * 1.35, eyeR * 0.72, eyeR * 0.9, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FF8FA8';
          ctx.beginPath();
          ctx.arc(fcx, fcy + eyeR * 1.65, eyeR * 0.35, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.strokeStyle = '#1E1626';
          ctx.lineWidth = Math.max(1.5, cellSize * 0.052);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(fcx, fcy + eyeR * 0.65, eyeR * 1.05, 0.18 * Math.PI, 0.82 * Math.PI);
          ctx.stroke();
        }
      }
    }

    // Left glowing crack edge while peeling open from left to right
    if (opts.peelingEdge) {
      var edgeGrad = ctx.createLinearGradient(bx, by, bx + cellSize * 0.45, by);
      edgeGrad.addColorStop(0, 'rgba(255, 255, 240, 0.95)');
      edgeGrad.addColorStop(0.5, 'rgba(124, 247, 239, 0.58)');
      edgeGrad.addColorStop(1, 'rgba(124, 247, 239, 0)');
      ctx.fillStyle = edgeGrad;
      ctx.fillRect(bx, by, cellSize * 0.45, bh);
    }

    // Flash overlay during thaw anticipation
    if (opts.thawing && opts.flashAlpha > 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, ' + opts.flashAlpha.toFixed(2) + ')';
      ctx.fillRect(bx, by, bw, bh);
    }

    ctx.restore();

    // Crisp outer dark border so the slab pops brightly off the dark sea board
    ctx.strokeStyle = opts.thawing ? '#E8F7FF' : '#121822';
    ctx.lineWidth = Math.max(1.5, cellSize * 0.05);
    ctx.beginPath();
    roundedRectPath(ctx, bx, by, bw, bh, rad);
    ctx.stroke();

    ctx.restore();
  }

  // Called from main.js on every logic tick so zero pop/shatter events are skipped
  function ingestBoardEvents(canvas, board) {
    if (!canvas || !board) return;
    var m = canvas._boardMetrics;
    if (!m) return;
    var reduced = prefersReducedMotion();
    var fx = getFx(canvas);
    var events = board.lastEvents || [];

    // Track falling -> landed transitions for smooth soft landing squash-and-stretch
    if (!reduced) {
      var nextFalling = {};
      for (var r = 0; r < ROWS; r++) {
        for (var c = 0; c < COLS; c++) {
          var cell = board.grid[r][c];
          var key = r + ',' + c;
          if (cell && cell.state === 'falling') {
            nextFalling[key] = true;
          } else if (cell && cell.state === 'idle') {
            var aboveKey = (r - board.gravity) + ',' + c;
            if (fx.prevFalling[key] || fx.prevFalling[aboveKey]) {
              fx.landingBounce[key] = 9;
            }
          }
        }
      }
      fx.prevFalling = nextFalling;
    }

    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (!reduced && ev.type === 'swapStart') {
        var swX = m.originX + (ev.x + 1) * m.cellSize;
        var swY = m.originY + (ev.y + 0.5) * m.cellSize - (m.risePx || 0);
        fx.swapTrails.push({
          x: swX,
          y: swY,
          w: m.cellSize * 1.8,
          h: m.cellSize * 0.56,
          age: 0,
          duration: 10
        });
      } else if (!reduced && ev.type === 'land') {
        fx.landingBounce[ev.r + ',' + ev.c] = 10;
        if (fx.particles.length < 220) {
          var lx = m.originX + (ev.c + 0.5) * m.cellSize;
          var ly = m.originY + (ev.r + 0.94) * m.cellSize - (m.risePx || 0);
          for (var ld = -1; ld <= 1; ld += 2) {
            fx.particles.push({
              kind: 'sparkle',
              x: lx + ld * m.cellSize * 0.22,
              y: ly,
              vx: ld * (0.65 * (m.cellSize / 38)),
              vy: -0.45 * (m.cellSize / 38),
              drag: 0.90,
              gravity: 0.04,
              size: Math.max(1.8, m.cellSize * 0.075),
              color: '#FFF3C4',
              age: 0,
              duration: 12,
              phase: ld
            });
          }
        }
      } else if (ev.type === 'pop') {
        var g = GLASS[ev.typeId] || GLASS[0];
        var px = m.originX + (ev.c + 0.5) * m.cellSize;
        var py = m.originY + (ev.r + 0.5) * m.cellSize - (m.risePx || 0);
        var chainBoost = 1 + Math.min(4, Math.max(0, (ev.chain || 1) - 1)) * 0.16;

        if (!reduced) {
          fx.microShake = Math.max(fx.microShake, Math.min(5.5, 1.4 + (ev.chain || 1) * 0.95));
          if ((ev.chain || 1) >= 3) {
            fx.prismFlash = Math.max(fx.prismFlash, 14);
          }
          // Luminous tide orb arcing down to the tide gauge bar
          if (board.tideTimer === 0 && fx.tideOrbs.length < 36) {
            fx.tideOrbs.push({
              x0: px,
              y0: py,
              cx: px + (((ev.c % 2) === 0 ? -1 : 1) * m.cellSize * 1.1),
              cy: py - m.cellSize * 0.9,
              x1: m.originX + m.boardW * 0.5,
              y1: m.originY + m.boardH + m.cellSize * 0.65,
              color: g.light,
              age: 0,
              duration: 24 + (ev.index % 4) * 3
            });
          }
        }

        // 1. Smooth stone swell-and-fade burst (eliminates abrupt 1-frame disappearance!)
        fx.popAnims.push({
          x: px,
          y: py,
          size: m.cellSize,
          typeIdx: ev.typeId || 0,
          color: g.color,
          light: g.light,
          glow: g.glow,
          age: 0,
          duration: reduced ? 10 : 13,
          chainBoost: chainBoost
        });

        // 2. Smooth expanding luminous shockwave ring + star flash
        fx.rings.push({
          x: px,
          y: py,
          startR: m.cellSize * 0.20,
          endR: m.cellSize * 1.26 * chainBoost,
          color: ev.chain >= 2 ? '#FFE993' : g.light,
          glowColor: g.glow,
          age: 0,
          duration: reduced ? 12 : 20,
          showStar: !reduced
        });

        // 3. Multi-layered faceted crystal shards + luminous sparkling motes
        if (!reduced && fx.particles.length < 240) {
          var shardCount = ev.chain >= 2 ? 14 : 11;
          var seedAngle = (ev.r * 1.37 + ev.c * 2.13 + ev.index * 0.91);
          for (var p = 0; p < shardCount; p++) {
            var ang = seedAngle + (p / shardCount) * Math.PI * 2 + ((p % 3) - 1) * 0.16;
            var spd = (2.3 + (p % 4) * 0.92) * (m.cellSize / 38) * chainBoost;
            fx.particles.push({
              kind: 'shard',
              x: px + Math.cos(ang) * m.cellSize * 0.14,
              y: py + Math.sin(ang) * m.cellSize * 0.14,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd - (0.95 + (p % 3) * 0.35),
              drag: 0.92,
              gravity: 0.11,
              size: Math.max(2.6, m.cellSize * (0.14 + (p % 3) * 0.048)),
              aspect: 0.45 + (p % 3) * 0.2,
              color: p % 3 === 0 ? g.light : (p % 3 === 1 ? g.color : g.glow),
              rim: g.glow,
              age: 0,
              duration: 21 + (p % 5) * 3,
              rot: ang,
              vrot: ((p % 2 === 0 ? 1 : -1) * (0.13 + (p % 4) * 0.06))
            });
          }

          // Floating sparkling crystal dust motes (additive glow!)
          var moteCount = ev.chain >= 2 ? 9 : 7;
          for (var d = 0; d < moteCount; d++) {
            var mang = seedAngle * 1.7 + (d / moteCount) * Math.PI * 2;
            var mspd = (0.75 + (d % 3) * 0.58) * (m.cellSize / 38);
            fx.particles.push({
              kind: 'sparkle',
              x: px + Math.cos(mang) * m.cellSize * 0.24,
              y: py + Math.sin(mang) * m.cellSize * 0.24,
              vx: Math.cos(mang) * mspd,
              vy: Math.sin(mang) * mspd - 0.6,
              drag: 0.95,
              gravity: -0.018,
              size: Math.max(2.2, m.cellSize * (0.105 + (d % 2) * 0.05)),
              color: d % 2 === 0 ? '#FFFFFF' : (ev.chain >= 2 ? '#FFE37A' : g.light),
              age: 0,
              duration: 24 + (d % 4) * 4,
              phase: d * 1.1
            });
          }
        }
      } else if (!reduced && ev.type === 'offset') {
        fx.popups.push({
          text: '相殺!!',
          x: m.originX + m.cellSize * COLS * 0.5,
          y: m.originY + m.cellSize * 2.8,
          color: '#7CF7EF',
          life: 36,
          maxLife: 36,
          scaleBoost: 1.1
        });
      } else if (!reduced && ev.type === 'seaweedUnwrap') {
        var sx = m.originX + (ev.c + 0.5) * m.cellSize;
        var sy = m.originY + (ev.r + 0.5) * m.cellSize - (m.risePx || 0);
        fx.rings.push({
          x: sx,
          y: sy,
          startR: m.cellSize * 0.2,
          endR: m.cellSize * 0.95,
          color: '#7CE89D',
          glowColor: '#C4FFD6',
          age: 0,
          duration: 15,
          showStar: false
        });
        for (var k = 0; k < 8; k++) {
          var a2 = (k / 8) * Math.PI * 2 + 0.2;
          var spd2 = (1.6 + (k % 3) * 0.65) * (m.cellSize / 38);
          fx.particles.push({
            kind: 'shard',
            x: sx,
            y: sy,
            vx: Math.cos(a2) * spd2,
            vy: Math.sin(a2) * spd2 - 0.8,
            drag: 0.91,
            gravity: 0.1,
            size: Math.max(2.6, m.cellSize * 0.13),
            aspect: 0.35,
            color: k % 2 === 0 ? '#58C479' : '#256940',
            rim: '#B7FFD0',
            age: 0,
            duration: 20 + (k % 3) * 3,
            rot: a2,
            vrot: (k % 2 === 0 ? 0.18 : -0.18)
          });
        }
      } else if (ev.type === 'match' && (ev.chain >= 2 || ev.count >= 4)) {
        var label = ev.chain >= 2 ? (ev.chain + '連鎖!!') : (ev.count + '個同時!');
        fx.popups.push({
          text: label,
          x: m.originX + m.cellSize * COLS * 0.5,
          y: m.originY + m.cellSize * 3.5,
          color: ev.chain >= 2 ? '#FFE37A' : '#8CF4EC',
          life: 44,
          maxLife: 44
        });
      } else if (ev.type === 'tideFlipStart') {
        fx.popups.push({
          text: '↑ 潮返し!',
          x: m.originX + m.cellSize * COLS * 0.5,
          y: m.originY + m.cellSize * 5.2,
          color: '#6FD3CE',
          life: 48,
          maxLife: 48
        });
      } else if (ev.type === 'stopExtend') {
        var addSec = ((ev.addedTicks || 0) / CONFIG.FPS).toFixed(1);
        fx.popups.push({
          text: 'STOP +' + addSec + 's',
          x: m.originX + m.cellSize * COLS * 0.5,
          y: m.originY + m.cellSize * 1.85,
          color: '#7CF7EF',
          life: 40,
          maxLife: 40,
          scaleBoost: 0.92
        });
      } else if (ev.type === 'garbageLand') {
        var glStart = ev.cStart !== undefined ? ev.cStart : 0;
        var glEnd = ev.cEnd !== undefined ? ev.cEnd : glStart;
        for (var gc = glStart; gc <= glEnd; gc++) {
          fx.landingBounce[ev.r + ',' + gc] = 10;
        }
        if (!reduced) {
          fx.microShake = Math.max(fx.microShake, (ev.width || 4) >= 6 ? 3.2 : 2.0);
          if (fx.particles.length < 220) {
            var glY = m.originY + (ev.r + 0.96) * m.cellSize - (m.risePx || 0);
            for (var gp = glStart; gp <= glEnd; gp += Math.max(1, Math.floor((glEnd - glStart + 1) / 4))) {
              var glX = m.originX + (gp + 0.5) * m.cellSize;
              for (var gd = -1; gd <= 1; gd += 2) {
                fx.particles.push({
                  kind: 'sparkle',
                  x: glX + gd * m.cellSize * 0.25,
                  y: glY,
                  vx: gd * (0.9 * (m.cellSize / 38)),
                  vy: -0.65 * (m.cellSize / 38),
                  drag: 0.90,
                  gravity: 0.05,
                  size: Math.max(2.0, m.cellSize * 0.085),
                  color: '#A7F5DF',
                  age: 0,
                  duration: 14,
                  phase: gp + gd
                });
              }
            }
          }
        }
      } else if (ev.type === 'garbageThawPop') {
        var tx = m.originX + (ev.c + 0.5) * m.cellSize;
        var ty = m.originY + (ev.r + 0.5) * m.cellSize - (m.risePx || 0);
        fx.rings.push({
          x: tx,
          y: ty,
          startR: m.cellSize * 0.18,
          endR: m.cellSize * 1.05,
          color: '#7CF7EF',
          glowColor: '#D8FFF9',
          age: 0,
          duration: reduced ? 10 : 16,
          showStar: !reduced
        });
        if (!reduced && fx.particles.length < 230) {
          for (var tk = 0; tk < 9; tk++) {
            var ta = (tk / 9) * Math.PI * 2 + (ev.index || 0) * 0.4;
            var tspd = (1.9 + (tk % 3) * 0.7) * (m.cellSize / 38);
            fx.particles.push({
              kind: 'shard',
              x: tx,
              y: ty,
              vx: Math.cos(ta) * tspd,
              vy: Math.sin(ta) * tspd - 0.9,
              drag: 0.91,
              gravity: 0.11,
              size: Math.max(2.5, m.cellSize * 0.135),
              aspect: 0.42,
              color: tk % 3 === 0 ? '#7CF7EF' : (tk % 3 === 1 ? '#58C479' : '#235B4D'),
              rim: '#D8FFF9',
              age: 0,
              duration: 19 + (tk % 4) * 3,
              rot: ta,
              vrot: (tk % 2 === 0 ? 0.2 : -0.2)
            });
          }
        }
      } else if (ev.type === 'damage') {
        fx.popups.push({
          text: 'DAMAGE!',
          x: m.originX + m.cellSize * COLS * 0.5,
          y: m.originY + m.cellSize * 2.4,
          color: '#FF7D73',
          life: 36,
          maxLife: 36
        });
      }
    }
  }

  function stepFx(fx, dtScale) {
    var ds = (dtScale > 0 && dtScale < 2.5) ? dtScale : 1;
    fx.glintClock = (fx.glintClock || 0) + ds;

    if (fx.microShake > 0) {
      fx.microShake = Math.max(0, fx.microShake - 0.35 * ds);
    }
    if (fx.prismFlash > 0) {
      fx.prismFlash = Math.max(0, fx.prismFlash - ds);
    }

    // Decay soft landing bounces smoothly across any refresh rate (60Hz / 120Hz)
    for (var bKey in fx.landingBounce) {
      if (Object.prototype.hasOwnProperty.call(fx.landingBounce, bKey)) {
        fx.landingBounce[bKey] -= ds;
        if (fx.landingBounce[bKey] <= 0) {
          delete fx.landingBounce[bKey];
        }
      }
    }

    var nextTrails = [];
    for (var ti = 0; ti < fx.swapTrails.length; ti++) {
      var tr = fx.swapTrails[ti];
      tr.age += ds;
      if (tr.age < tr.duration) nextTrails.push(tr);
    }
    fx.swapTrails = nextTrails;

    var nextOrbs = [];
    for (var oi = 0; oi < fx.tideOrbs.length; oi++) {
      var ob = fx.tideOrbs[oi];
      ob.age += ds;
      if (ob.age < ob.duration) nextOrbs.push(ob);
    }
    fx.tideOrbs = nextOrbs;

    var nextAnims = [];
    for (var ai = 0; ai < fx.popAnims.length; ai++) {
      var pa = fx.popAnims[ai];
      pa.age += ds;
      if (pa.age < pa.duration) nextAnims.push(pa);
    }
    fx.popAnims = nextAnims;

    var nextRings = [];
    for (var ri = 0; ri < fx.rings.length; ri++) {
      var rg = fx.rings[ri];
      rg.age += ds;
      if (rg.age < rg.duration) nextRings.push(rg);
    }
    fx.rings = nextRings;

    var nextP = [];
    for (var pi = 0; pi < fx.particles.length; pi++) {
      var pt = fx.particles[pi];
      pt.x += pt.vx * ds;
      pt.y += pt.vy * ds;
      var dragPow = Math.pow(pt.drag, ds);
      pt.vx *= dragPow;
      pt.vy = pt.vy * dragPow + pt.gravity * ds;
      if (pt.vrot) pt.rot += pt.vrot * ds;
      pt.age += ds;
      if (pt.age < pt.duration) nextP.push(pt);
    }
    fx.particles = nextP;

    var nextPop = [];
    for (var qi = 0; qi < fx.popups.length; qi++) {
      var pop = fx.popups[qi];
      pop.y -= 0.45 * ds;
      pop.life -= ds;
      if (pop.life > 0) nextPop.push(pop);
    }
    fx.popups = nextPop;
  }

  function drawBoard(canvas, board, options) {
    if (!canvas || !board) return;
    options = options || {};
    var showCursor = options.showCursor !== false;
    var isCompact = Boolean(options.compact);
    var reduced = prefersReducedMotion();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    var cssW = canvas.clientWidth || canvas.width;
    var cssH = canvas.clientHeight || canvas.height;
    if (cssW <= 0 || cssH <= 0) return;

    var targetW = Math.round(cssW * dpr);
    var targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    var ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);

    var borderPad = isCompact ? 2 : (cssW < 370 ? 3 : 6);
    var innerW = cssW - borderPad * 2;
    var innerH = cssH - borderPad * 2;
    var cellSize = Math.min(innerW / COLS, innerH / (ROWS + 1));
    var boardW = cellSize * COLS;
    var boardH = cellSize * ROWS;
    var nextRowH = cellSize;
    var originX = (cssW - boardW) * 0.5;
    var originY = (cssH - (boardH + nextRowH)) * 0.5;

    var fx = getFx(canvas);
    var shakeX = 0;
    var shakeY = 0;
    if (!reduced && (board.swellShakeTimer > 0 || board.damageTimer > 28)) {
      var mag = board.swellShakeTimer > 0 ? (isCompact ? 2 : 4.5) : (isCompact ? 1.5 : 3);
      var tShake = board.swellShakeTimer > 0 ? board.swellShakeTimer : board.damageTimer;
      shakeX = Math.sin(tShake * 1.6) * mag;
    }
    if (!reduced && !isCompact && fx.microShake > 0.1) {
      shakeX += Math.sin(fx.glintClock * 2.9) * fx.microShake * 0.55;
      shakeY += Math.cos(fx.glintClock * 3.3) * fx.microShake * 0.4;
    }

    ctx.clearRect(0, 0, cssW, cssH);

    var frameGrad = ctx.createLinearGradient(0, originY - borderPad, 0, originY + boardH + nextRowH + borderPad);
    frameGrad.addColorStop(0, '#6B5846');
    frameGrad.addColorStop(0.5, '#3E3631');
    frameGrad.addColorStop(1, '#272321');
    ctx.fillStyle = frameGrad;
    ctx.beginPath();
    roundedRectPath(
      ctx,
      originX - borderPad + shakeX,
      originY - borderPad,
      boardW + borderPad * 2,
      boardH + nextRowH + borderPad * 2,
      isCompact ? 6 : 10
    );
    ctx.fill();
    ctx.strokeStyle = 'rgba(233, 220, 195, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    var bgGrad = ctx.createLinearGradient(0, originY, 0, originY + boardH);
    if (board.tideTimer > 0) {
      bgGrad.addColorStop(0, '#144B5C');
      bgGrad.addColorStop(1, '#09222C');
    } else {
      bgGrad.addColorStop(0, '#091820');
      bgGrad.addColorStop(1, '#102935');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(originX + shakeX, originY, boardW, boardH + nextRowH);

    if (!isCompact) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.024)';
      for (var sr = 0; sr < ROWS; sr++) {
        for (var sc = 0; sc < COLS; sc++) {
          if ((sr + sc) % 2 === 0) {
            ctx.fillRect(
              originX + shakeX + sc * cellSize + 1,
              originY + sr * cellSize + 1,
              cellSize - 2,
              cellSize - 2
            );
          }
        }
      }
    }

    ctx.strokeStyle = 'rgba(233, 220, 195, 0.075)';
    ctx.lineWidth = 1;
    for (var gc = 1; gc < COLS; gc++) {
      var gx = originX + shakeX + gc * cellSize;
      ctx.beginPath();
      ctx.moveTo(gx, originY);
      ctx.lineTo(gx, originY + boardH);
      ctx.stroke();
    }
    for (var gr = 1; gr < ROWS; gr++) {
      var gy = originY + gr * cellSize;
      ctx.beginPath();
      ctx.moveTo(originX + shakeX, gy);
      ctx.lineTo(originX + shakeX + boardW, gy);
      ctx.stroke();
    }

    if (board.tideTimer === 0 && (board.dangerTimer > 0 || Core.isBoardPinch(board))) {
      var dangerRatio = board.dangerTimer > 0
        ? (0.28 + 0.36 * (board.dangerTimer / CONFIG.DANGER_GRACE_TICKS))
        : 0.14;
      ctx.fillStyle = 'rgba(232, 74, 62, ' + dangerRatio.toFixed(2) + ')';
      ctx.fillRect(originX + shakeX, originY, boardW, cellSize);
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(originX + shakeX, originY, boardW, boardH + nextRowH);
    ctx.clip();

    var risePx = (board.tideTimer === 0 && board.dangerTimer === 0)
      ? board.riseProgress * cellSize
      : 0;
    var ds = (options.dtScale > 0 && options.dtScale < 2.5) ? options.dtScale : 1;

    // Ceiling-near panic detection per column (ignores actively falling/hovering garbage passing row 0)
    var colPanic = new Array(COLS);
    var maxColPanic = 0;
    var riseFrac = (board.tideTimer === 0 && board.dangerTimer === 0) ? (board.riseProgress || 0) : 0;
    for (var pc = 0; pc < COLS; pc++) {
      var topSettled = ROWS;
      if (board.tideTimer === 0 && !board.lost) {
        for (var pr = 0; pr < ROWS; pr++) {
          var pcell = board.grid[pr][pc];
          if (pcell && !pcell.popped && pcell.state !== 'falling' && pcell.state !== 'hover') {
            topSettled = pr;
            break;
          }
        }
      }
      var cpVal = 0;
      if (topSettled < ROWS) {
        var headroom = Math.max(0, topSettled - riseFrac);
        if (headroom <= 0 || (topSettled === 0 && board.dangerTimer > 0)) {
          cpVal = 1.0;
        } else if (headroom <= 1.0) {
          // 1 row or less from ceiling -> strong lively panic bounce
          cpVal = 0.72 + (1.0 - headroom) * 0.28;
        } else if (headroom < 1.45) {
          // Smooth ramp-in as stack rises toward the last open row
          cpVal = ((1.45 - headroom) / 0.45) * 0.72;
        }
      }
      colPanic[pc] = cpVal;
      if (cpVal > maxColPanic) maxColPanic = cpVal;
    }

    var targetPanic = (board.tideTimer === 0 && !board.lost) ? maxColPanic : 0;
    var kPanicLerp = 1 - Math.pow(targetPanic > fx.panicMix ? 0.78 : 0.82, ds);
    fx.panicMix += (targetPanic - fx.panicMix) * kPanicLerp;
    if (fx.panicMix < 0.005 && targetPanic === 0) fx.panicMix = 0;

    var isStopCalmed = board.stopTimer > 0 && !board.lost;
    if (fx.panicMix > 0.005) {
      var baseRate = (board.dangerTimer > 0 && !isStopCalmed)
        ? 0.070
        : (0.034 + 0.026 * fx.panicMix);
      fx.panicPhase = (fx.panicPhase + baseRate * (isStopCalmed ? 0.55 : 1.0) * ds) % 10000;
    }

    // Pulsing danger-column vertical aura behind blocks (also serves as reduced-motion fallback)
    if (fx.panicMix > 0.02 && board.tideTimer === 0 && !board.lost) {
      var auraPulse = 0.65 + 0.35 * Math.sin(fx.panicPhase * Math.PI * 2);
      for (var ac = 0; ac < COLS; ac++) {
        if (colPanic[ac] <= 0.08) continue;
        var aAlpha = colPanic[ac] * fx.panicMix * (isStopCalmed ? 0.14 : 0.24) * auraPulse;
        var colX = originX + shakeX + ac * cellSize;
        var colGrad = ctx.createLinearGradient(colX, originY, colX, originY + boardH);
        if (isStopCalmed) {
          colGrad.addColorStop(0, 'rgba(111, 211, 206, ' + (aAlpha * 1.15).toFixed(3) + ')');
          colGrad.addColorStop(0.55, 'rgba(111, 211, 206, ' + (aAlpha * 0.4).toFixed(3) + ')');
          colGrad.addColorStop(1, 'rgba(111, 211, 206, 0)');
        } else {
          colGrad.addColorStop(0, 'rgba(255, 92, 77, ' + (aAlpha * 1.35).toFixed(3) + ')');
          colGrad.addColorStop(0.5, 'rgba(232, 74, 62, ' + (aAlpha * 0.5).toFixed(3) + ')');
          colGrad.addColorStop(1, 'rgba(232, 74, 62, 0)');
        }
        ctx.fillStyle = colGrad;
        ctx.fillRect(colX, originY, cellSize, boardH);
      }
    }

    // Subtle swap motion-blur glow trail behind actively swapping pair
    if (!reduced && !isCompact && fx.swapTrails.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (var sti = 0; sti < fx.swapTrails.length; sti++) {
        var str = fx.swapTrails[sti];
        var stp = str.age / str.duration;
        ctx.globalAlpha = (1 - stp) * 0.32;
        var stGrad = ctx.createRadialGradient(str.x + shakeX, str.y + shakeY, 1, str.x + shakeX, str.y + shakeY, str.w * 0.52);
        stGrad.addColorStop(0, '#FFF8D6');
        stGrad.addColorStop(0.55, 'rgba(111, 211, 206, 0.5)');
        stGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = stGrad;
        ctx.beginPath();
        ctx.ellipse(str.x + shakeX, str.y + shakeY, str.w * 0.54, str.h * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Periodic ambient gem sparkle index (makes the jewel board feel alive!)
    var glintCycle = Math.floor((fx.glintClock || 0) / 52);
    var glintPhase = ((fx.glintClock || 0) % 52) / 22; // 0..1 active window, >1 resting
    var glintTarget = ((glintCycle * 29 + 11) % (ROWS * COLS));

    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var cell = board.grid[r][c];
        if (!cell || cell.popped) continue;
        // Unopened 1-row garbage bar cells are drawn as one unified slab in the pass right below
        if (cell.garbageId > 0 && !cell.thawOpened) continue;

        var px = originX + shakeX + c * cellSize;
        var py = originY + shakeY + r * cellSize - risePx;
        var scaleX = 1;
        var scaleY = 1;
        var ambientSheen;

        if (cell.garbageId > 0 && cell.thawOpened) {
          // Freshly revealed stone peeking out as the garbage bar peels open!
          scaleX *= reduced ? 1.0 : 1.06;
          scaleY *= reduced ? 1.0 : 1.06;
        }

        if (!reduced && !isCompact && cell.state === 'idle' && !cell.seaweed && glintPhase <= 1) {
          var cellIdx = r * COLS + c;
          if (cellIdx === glintTarget || cellIdx === ((glintTarget + 37) % (ROWS * COLS))) {
            ambientSheen = glintPhase;
          }
        }

        // Smooth cubic-eased pseudo-3D swap motion with tactile front/back arc
        if (cell.state === 'swapping' && cell.swapDir !== 0) {
          var rawP = 1 - (cell.timer / CONFIG.SWAP_TICKS);
          var easedP = easeOutCubic(rawP);
          px += cell.swapDir * easedP * cellSize;
          if (!reduced) {
            var arc = Math.sin(rawP * Math.PI);
            var depthSign = cell.swapDir > 0 ? 1 : -1;
            py -= arc * cellSize * (depthSign > 0 ? 0.08 : -0.02);
            scaleX = 1 + arc * (depthSign > 0 ? 0.08 : -0.04);
            scaleY = 1 + arc * (depthSign > 0 ? 0.06 : -0.04);
          }
        }

        // Subtle falling stretch for crisp kinetic momentum
        if (!reduced && cell.state === 'falling') {
          scaleX *= 0.94;
          scaleY *= 1.07;
        }

        // Soft landing squash-and-stretch right after falling settles
        var bRem = fx.landingBounce[r + ',' + c];
        if (!reduced && bRem && cell.state === 'idle') {
          var bp = 1 - (bRem / 10);
          var damp = Math.sin(bp * Math.PI) * (1 - bp);
          scaleX *= 1 + damp * 0.16;
          scaleY *= 1 - damp * 0.15;
          py += damp * cellSize * 0.07;
        }

        // Ceiling-near anxious bounce across the whole stack (stronger & jittering on endangered columns)
        if (!reduced && cell.state === 'idle' && fx.panicMix > 0.01) {
          var isColHot = colPanic[c] > 0.25;
          var cellUrg = Math.max(fx.panicMix * 0.68, colPanic[c] * fx.panicMix);
          if (isStopCalmed) cellUrg *= 0.42;

          // Subtle wave propagation across columns & up the stack so the whole board bounces organically
          var rawPhase = fx.panicPhase - c * 0.11 - (ROWS - 1 - r) * 0.026;
          var cyc = rawPhase - Math.floor(rawPhase); // [0, 1)
          var pSquash = 0;
          var pHop = 0;
          if (cyc < 0.34) {
            // Anticipation squash (crouch down before springing up)
            var uSq = Math.sin((cyc / 0.34) * Math.PI);
            pSquash = uSq;
            pHop = -0.18 * uSq;
          } else {
            // Elastic upward hop & stretch
            var vHop = Math.sin(((cyc - 0.34) / 0.66) * Math.PI);
            pSquash = -0.68 * vHop;
            pHop = vHop;
          }

          var amp = cellUrg * (isColHot ? 1.0 : 0.74);
          var sqAmt = pSquash * amp * 0.118;
          var pScaleX = 1 + sqAmt;
          var pScaleY = 1 - sqAmt * 1.08;
          scaleX *= pScaleX;
          scaleY *= pScaleY;

          // Anchor squash near bottom edge & cap upward hop on top rows so row-0 blocks squish against ceiling
          var topCap = (r === 0) ? 0.22 : (r === 1 ? Math.max(0.38, 1 - riseFrac * 0.62) : 1.0);
          py -= pHop * amp * cellSize * 0.14 * topCap;
          py += (1 - pScaleY) * cellSize * 0.42;

          // Frantic horizontal micro-shiver when danger is imminent (paused while STOP holds)
          if (!isStopCalmed && (isColHot || board.dangerTimer > 0)) {
            var jitterAmp = cellSize * 0.036 * cellUrg * (isColHot ? 1.0 : 0.45);
            px += Math.sin(fx.panicPhase * Math.PI * 6 + c * 2.1 + r * 1.3) * jitterAmp;
          }
        }

        var flashing = cell.state === 'matching' || cell.state === 'clearing';
        var flashAlpha = 0.42;
        var sheenProgress;

        if (cell.state === 'matching') {
          var mProg = 1 - (cell.timer / CONFIG.FLASH_TICKS); // 0 -> 1 over 36 ticks
          if (mProg < 0.25) {
            // Smooth initial lock-in pulse
            var ip = mProg / 0.25;
            var popS = 1 + Math.sin(ip * Math.PI) * (reduced ? 0.02 : 0.09);
            scaleX *= popS;
            scaleY *= popS;
            flashAlpha = 0.62 * (1 - ip * 0.55);
          } else if (mProg < 0.72) {
            // Smooth luminous diagonal sheen sweep
            sheenProgress = (mProg - 0.25) / 0.47;
            flashAlpha = 0.18 + 0.18 * Math.sin(mProg * Math.PI * 4);
          } else {
            // Final charge swell & subtle buzz right before popping!
            var cp = (mProg - 0.72) / 0.28;
            var swell = 1 + easeOutQuad(cp) * (reduced ? 0.03 : 0.12);
            scaleX *= swell;
            scaleY *= swell;
            if (!reduced) {
              px += Math.sin(cell.timer * 2.5) * 0.9;
            }
            flashAlpha = 0.25 + cp * 0.48;
          }
        } else if (cell.state === 'clearing') {
          // Unpopped stones waiting their sequential turn stay charged & glowing smoothly
          var waitS = reduced ? 1.03 : (1.1 + Math.sin(board.elapsedTicks * 0.8) * 0.025);
          scaleX *= waitS;
          scaleY *= waitS;
          flashAlpha = 0.55;
        }

        if (scaleX !== 1 || scaleY !== 1) {
          var scx = px + cellSize * 0.5;
          var scy = py + cellSize * 0.5;
          ctx.save();
          ctx.translate(scx, scy);
          ctx.scale(scaleX, scaleY);
          drawGlassPiece(ctx, -cellSize * 0.5, -cellSize * 0.5, cellSize, cell.type, {
            seaweed: cell.garbageId > 0 ? false : cell.seaweed,
            flashing: flashing || (cell.garbageId > 0 && cell.thawOpened),
            flashAlpha: (cell.garbageId > 0 && cell.thawOpened) ? 0.32 : flashAlpha,
            sheenProgress: sheenProgress,
            ambientSheen: ambientSheen,
            popped: false
          });
          ctx.restore();
        } else {
          drawGlassPiece(ctx, px, py, cellSize, cell.type, {
            seaweed: cell.garbageId > 0 ? false : cell.seaweed,
            flashing: flashing || (cell.garbageId > 0 && cell.thawOpened),
            flashAlpha: (cell.garbageId > 0 && cell.thawOpened) ? 0.32 : flashAlpha,
            sheenProgress: sheenProgress,
            ambientSheen: ambientSheen,
            popped: false
          });
        }
      }
    }

    // Unified Panel-de-Pon garbage bar & stacked multi-row slab rendering pass
    var garbageChar = (options.garbageCharId && CONFIG.getCharacter)
      ? CONFIG.getCharacter(options.garbageCharId)
      : null;
    var garbagePal = (garbageChar && garbageChar.garbagePalette) || null;

    // 1. Collect per-row horizontal spans first
    var rowSpans = [];
    for (var br = 0; br < ROWS; br++) {
      var bc = 0;
      while (bc < COLS) {
        var bCell = board.grid[br][bc];
        if (!bCell || bCell.popped || !(bCell.garbageId > 0) || bCell.thawOpened) {
          bc++;
          continue;
        }
        var bGid = bCell.garbageId;
        var cStart = bc;
        var peelingEdge = bc > 0 && board.grid[br][bc - 1] &&
          board.grid[br][bc - 1].garbageId === bGid && board.grid[br][bc - 1].thawOpened;
        while (bc < COLS && board.grid[br][bc] && !board.grid[br][bc].popped &&
               board.grid[br][bc].garbageId === bGid && !board.grid[br][bc].thawOpened) {
          bc++;
        }
        rowSpans.push({
          rStart: br,
          rEnd: br,
          cStart: cStart,
          cEnd: bc - 1,
          state: bCell.state,
          timer: bCell.timer || 0,
          peelingEdge: peelingEdge,
          merged: false
        });
      }
    }

    // 2. Visually merge vertically adjacent full-width (or matching-width) non-thawing bars into
    //    thick Panel-de-Pon style multi-row slabs! Thawing bottom rows stay separate grey bands.
    var slabs = [];
    for (var si = 0; si < rowSpans.length; si++) {
      var sp = rowSpans[si];
      if (sp.merged) continue;
      if (sp.state !== 'thawing' && (sp.cEnd - sp.cStart + 1) >= COLS) {
        for (var sj = si + 1; sj < rowSpans.length; sj++) {
          var nextSp = rowSpans[sj];
          if (nextSp.merged) continue;
          if (nextSp.rStart === sp.rEnd + 1 &&
              nextSp.cStart === sp.cStart &&
              nextSp.cEnd === sp.cEnd &&
              nextSp.state === sp.state) {
            sp.rEnd = nextSp.rEnd;
            nextSp.merged = true;
          }
        }
      }
      slabs.push(sp);
    }

    // 3. Draw each unified bar / multi-row slab
    for (var sbI = 0; sbI < slabs.length; sbI++) {
      var slab = slabs[sbI];
      var spanCols = slab.cEnd - slab.cStart + 1;
      var spanRows = slab.rEnd - slab.rStart + 1;
      var bx = originX + shakeX + slab.cStart * cellSize;
      var by = originY + shakeY + slab.rStart * cellSize - risePx;
      var bw = spanCols * cellSize;
      var bh = spanRows * cellSize;
      var bScaleX = 1;
      var bScaleY = 1;
      var isThawingBar = slab.state === 'thawing';
      var bFlashAlpha = 0;

      if (!reduced && slab.state === 'falling') {
        bScaleX *= 0.97;
        bScaleY *= 1.04;
      }

      var bLandRem = fx.landingBounce[slab.rEnd + ',' + slab.cStart];
      if (!reduced && bLandRem && slab.state === 'idle') {
        var blp = 1 - (bLandRem / 10);
        var bDamp = Math.sin(blp * Math.PI) * (1 - blp);
        bScaleX *= 1 + bDamp * 0.05;
        bScaleY *= 1 - bDamp * (0.12 / spanRows);
        by += bDamp * cellSize * 0.07;
      }

      // Keep entire rigid bar / multi-row slab bouncing together in ceiling-near panic animation
      if (!reduced && slab.state === 'idle' && fx.panicMix > 0.01) {
        var midC = (slab.cStart + slab.cEnd) * 0.5;
        var barHot = false;
        var barMaxColP = 0;
        for (var pcCheck = slab.cStart; pcCheck <= slab.cEnd; pcCheck++) {
          if (colPanic[pcCheck] > barMaxColP) barMaxColP = colPanic[pcCheck];
          if (colPanic[pcCheck] > 0.25) barHot = true;
        }
        var bUrg = Math.max(fx.panicMix * 0.68, barMaxColP * fx.panicMix);
        if (isStopCalmed) bUrg *= 0.42;

        var bRawPhase = fx.panicPhase - midC * 0.11 - (ROWS - 1 - slab.rEnd) * 0.026;
        var bCyc = bRawPhase - Math.floor(bRawPhase);
        var bpSq = 0;
        var bpHop = 0;
        if (bCyc < 0.34) {
          var bu = Math.sin((bCyc / 0.34) * Math.PI);
          bpSq = bu;
          bpHop = -0.18 * bu;
        } else {
          var bv = Math.sin(((bCyc - 0.34) / 0.66) * Math.PI);
          bpSq = -0.68 * bv;
          bpHop = bv;
        }
        var bAmp = bUrg * (barHot ? 1.0 : 0.74);
        var bSqAmt = bpSq * bAmp * (0.085 / Math.sqrt(spanRows));
        bScaleX *= 1 + bSqAmt * 0.4;
        bScaleY *= 1 - bSqAmt * 1.02;
        var bTopCap = (slab.rStart === 0) ? 0.22 : (slab.rStart === 1 ? Math.max(0.38, 1 - riseFrac * 0.62) : 1.0);
        by -= bpHop * bAmp * cellSize * 0.13 * bTopCap;
        by += (1 - (1 - bSqAmt * 1.02)) * bh * 0.42;
        if (!isStopCalmed && (barHot || board.dangerTimer > 0)) {
          bx += Math.sin(fx.panicPhase * Math.PI * 6 + midC * 2.1 + slab.rEnd * 1.3) * cellSize * 0.032 * bUrg;
        }
      }

      if (isThawingBar) {
        var thFlashTicks = CONFIG.GARBAGE_THAW_FLASH_TICKS || 14;
        bFlashAlpha = 0.22 + 0.36 * Math.abs(Math.sin((slab.timer / thFlashTicks) * Math.PI * 3));
        if (!reduced) {
          bx += Math.sin((board.elapsedTicks || 0) * 2.4) * 1.1;
        }
      }

      var drawOpts = {
        cols: spanCols,
        rows: spanRows,
        palette: garbagePal,
        thawing: isThawingBar,
        flashAlpha: bFlashAlpha,
        peelingEdge: slab.peelingEdge,
        falling: slab.state === 'falling',
        isCompact: isCompact
      };

      if (bScaleX !== 1 || bScaleY !== 1) {
        var bcx = bx + bw * 0.5;
        var bcy = by + bh * 0.5;
        ctx.save();
        ctx.translate(bcx, bcy);
        ctx.scale(bScaleX, bScaleY);
        drawGarbageBar(ctx, -bw * 0.5, -bh * 0.5, bw, bh, cellSize, drawOpts);
        ctx.restore();
      } else {
        drawGarbageBar(ctx, bx, by, bw, bh, cellSize, drawOpts);
      }
    }

    var dividerY = originY + boardH - risePx;
    ctx.fillStyle = 'rgba(6, 14, 20, 0.62)';
    ctx.fillRect(originX + shakeX, dividerY, boardW, nextRowH + risePx + 2);

    if (board.nextRow) {
      for (var nc = 0; nc < COLS; nc++) {
        var npx = originX + shakeX + nc * cellSize;
        var npy = originY + boardH - risePx;
        drawGlassPiece(ctx, npx, npy, cellSize, board.nextRow[nc], {
          alpha: 0.45
        });
      }
    }

    ctx.strokeStyle = 'rgba(233, 220, 195, 0.48)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(originX + shakeX, originY + boardH);
    ctx.lineTo(originX + shakeX + boardW, originY + boardH);
    ctx.stroke();

    // Brief crimson hit flash tint on board when damaged
    if (board.damageTimer > 30) {
      var dmgAlpha = ((board.damageTimer - 30) / 14) * 0.22;
      ctx.fillStyle = 'rgba(255, 92, 77, ' + dmgAlpha.toFixed(2) + ')';
      ctx.fillRect(originX + shakeX, originY, boardW, boardH);
    }

    if (board.tideWaveTimer > 0 && !reduced) {
      var waveProg = 1 - (board.tideWaveTimer / CONFIG.TIDE_WAVE_TICKS);
      var waveY = board.gravity === -1
        ? originY + boardH * (1 - waveProg)
        : originY + boardH * waveProg;
      var waveGrad = ctx.createLinearGradient(0, waveY - 28, 0, waveY + 28);
      waveGrad.addColorStop(0, 'rgba(111, 211, 206, 0)');
      waveGrad.addColorStop(0.5, 'rgba(111, 211, 206, 0.62)');
      waveGrad.addColorStop(1, 'rgba(111, 211, 206, 0)');
      ctx.fillStyle = waveGrad;
      ctx.fillRect(originX + shakeX, waveY - 28, boardW, 56);
    }

    if (board.tideTimer > 0) {
      var tideSec = (board.tideTimer / CONFIG.FPS).toFixed(1);
      ctx.fillStyle = 'rgba(10, 32, 42, 0.86)';
      ctx.fillRect(originX + shakeX + 4, originY + boardH - (isCompact ? 18 : 26), isCompact ? 56 : 98, isCompact ? 16 : 22);
      ctx.fillStyle = PAL.tide;
      ctx.font = 'bold ' + (isCompact ? 10 : 12) + 'px "Hiragino Sans", "Noto Sans JP", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('↑潮返し ' + tideSec + 's', originX + shakeX + 8, originY + boardH - (isCompact ? 10 : 15));
    }

    stepFx(fx, options.dtScale);

    // 1. Render smooth swelling & fading gem bursts (so popped stones expand & dissolve gracefully)
    for (var paI = 0; paI < fx.popAnims.length; paI++) {
      var pa = fx.popAnims[paI];
      var tPa = pa.age / pa.duration;
      var easedPa = easeOutCubic(tPa);
      var paScale = reduced
        ? (1 + 0.08 * easedPa)
        : (1.08 + 0.34 * easeOutBack(Math.min(1, tPa * 1.35)) * pa.chainBoost);
      var paAlpha = Math.max(0, 1 - easeOutQuad(tPa));

      ctx.save();
      ctx.translate(pa.x + shakeX, pa.y);
      ctx.scale(paScale, paScale);
      ctx.globalAlpha = paAlpha;
      drawGlassPiece(ctx, -pa.size * 0.5, -pa.size * 0.5, pa.size, pa.typeIdx, {
        flashing: true,
        flashAlpha: 0.45 + 0.55 * easedPa,
        popped: false
      });
      ctx.restore();
    }

    // 2. Render luminous expanding shockwave rings & crisp 4-point star flares
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var rgI = 0; rgI < fx.rings.length; rgI++) {
      var rg = fx.rings[rgI];
      var tRg = rg.age / rg.duration;
      var eRg = easeOutCubic(tRg);
      var rad = rg.startR + (rg.endR - rg.startR) * eRg;
      var rAlpha = Math.max(0, (1 - tRg) * (1 - tRg));

      // Soft inner burst glow
      if (tRg < 0.55) {
        var glowA = (1 - tRg / 0.55) * 0.55;
        var radGrad = ctx.createRadialGradient(rg.x + shakeX, rg.y, 0, rg.x + shakeX, rg.y, rad * 0.9);
        radGrad.addColorStop(0, 'rgba(255, 255, 255, ' + glowA.toFixed(2) + ')');
        radGrad.addColorStop(0.45, rg.glowColor);
        radGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.save();
        ctx.globalAlpha = glowA;
        ctx.fillStyle = radGrad;
        ctx.beginPath();
        ctx.arc(rg.x + shakeX, rg.y, rad * 0.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Smooth thinning shockwave ring
      ctx.strokeStyle = rg.color;
      ctx.globalAlpha = rAlpha * 0.88;
      ctx.lineWidth = Math.max(0.8, (1 - eRg) * 4.2);
      ctx.beginPath();
      ctx.arc(rg.x + shakeX, rg.y, rad, 0, Math.PI * 2);
      ctx.stroke();

      // 4-point crisp star burst flare on early pop frames
      if (rg.showStar && tRg < 0.65) {
        var stP = tRg / 0.65;
        var stLen = rg.endR * (0.35 + Math.sin(stP * Math.PI) * 0.65);
        var stThick = Math.max(1.2, (1 - stP) * 4.2);
        ctx.fillStyle = '#FFFFFF';
        ctx.globalAlpha = (1 - stP) * 0.9;
        ctx.beginPath();
        ctx.moveTo(rg.x + shakeX, rg.y - stLen);
        ctx.lineTo(rg.x + shakeX + stThick, rg.y - stThick);
        ctx.lineTo(rg.x + shakeX + stLen, rg.y);
        ctx.lineTo(rg.x + shakeX + stThick, rg.y + stThick);
        ctx.lineTo(rg.x + shakeX, rg.y + stLen);
        ctx.lineTo(rg.x + shakeX - stThick, rg.y + stThick);
        ctx.lineTo(rg.x + shakeX - stLen, rg.y);
        ctx.lineTo(rg.x + shakeX - stThick, rg.y - stThick);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();

    // 3. Render faceted crystal shards & additive twinkling sparkle dust
    for (var fi = 0; fi < fx.particles.length; fi++) {
      var pt = fx.particles[fi];
      var tPt = pt.age / pt.duration;
      var fade = Math.max(0, 1 - tPt * tPt);

      if (pt.kind === 'sparkle') {
        var twinkle = 0.55 + 0.45 * Math.sin(pt.age * 0.75 + pt.phase);
        var spSize = pt.size * (1 - tPt * 0.55) * twinkle;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = fade * 0.95;
        ctx.translate(pt.x + shakeX, pt.y);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.moveTo(0, -spSize * 1.45);
        ctx.lineTo(spSize * 0.35, -spSize * 0.35);
        ctx.lineTo(spSize * 1.45, 0);
        ctx.lineTo(spSize * 0.35, spSize * 0.35);
        ctx.lineTo(0, spSize * 1.45);
        ctx.lineTo(-spSize * 0.35, spSize * 0.35);
        ctx.lineTo(-spSize * 1.45, 0);
        ctx.lineTo(-spSize * 0.35, -spSize * 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else {
        // Faceted angular crystal shard with bright rim highlight
        var shScale = Math.max(0.15, 1 - easeOutQuad(tPt) * 0.72);
        var s = pt.size * shScale;
        var wS = s * (pt.aspect || 0.65);
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(pt.x + shakeX, pt.y);
        ctx.rotate(pt.rot);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(wS, -s * 0.15);
        ctx.lineTo(wS * 0.45, s);
        ctx.lineTo(-wS * 0.85, s * 0.35);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = pt.rim || 'rgba(255, 255, 255, 0.8)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Brief rainbow prism rim glow on 3+ chains
    if (!reduced && !isCompact && fx.prismFlash > 0) {
      var pfA = (fx.prismFlash / 14) * 0.35;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 236, 150, ' + pfA.toFixed(2) + ')';
      ctx.lineWidth = 5;
      ctx.strokeRect(originX + shakeX + 2, originY + 2, boardW - 4, boardH - 4);
      ctx.restore();
    }

    // 4. Luminous tide orbs streaming into the tide gauge
    if (!reduced && !isCompact && fx.tideOrbs.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (var toi = 0; toi < fx.tideOrbs.length; toi++) {
        var ob = fx.tideOrbs[toi];
        var ot = easeOutQuad(ob.age / ob.duration);
        var inv = 1 - ot;
        var ox = inv * inv * ob.x0 + 2 * inv * ot * ob.cx + ot * ot * ob.x1 + shakeX;
        var oy = inv * inv * ob.y0 + 2 * inv * ot * ob.cy + ot * ot * ob.y1;
        var oRad = Math.max(2.2, cellSize * 0.14 * (1 - ot * 0.45));
        ctx.globalAlpha = Math.min(1, (1 - ot) * 1.45);
        ctx.fillStyle = ob.color;
        ctx.beginPath();
        ctx.arc(ox, oy, oRad, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ox, oy, oRad * 0.48, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (showCursor && !board.lost) {
      // Smooth micro-interpolated cursor tracking (eliminates robotic teleport feel)
      if (fx.cursorVisX === null || reduced || Math.abs(fx.cursorVisX - board.cursorX) > 3.5 || Math.abs(fx.cursorVisY - board.cursorY) > 3.5) {
        fx.cursorVisX = board.cursorX;
        fx.cursorVisY = board.cursorY;
      } else {
        var lerpK = Math.min(1, 0.48 * (options.dtScale || 1));
        fx.cursorVisX += (board.cursorX - fx.cursorVisX) * lerpK;
        fx.cursorVisY += (board.cursorY - fx.cursorVisY) * lerpK;
      }
      var curX = originX + shakeX + fx.cursorVisX * cellSize;
      var curY = originY + shakeY + fx.cursorVisY * cellSize - risePx;
      var curW = cellSize * 2;
      var curH = cellSize;

      // Subtle touch halo + column guide when user is actively sliding a stone with their finger
      var tf = options.touchFeedback;
      if (tf) {
        var tx = originX + shakeX + (tf.col + 0.5) * cellSize;
        var ty = originY + (tf.row + 0.5) * cellSize - risePx;
        ctx.save();
        ctx.fillStyle = 'rgba(255, 245, 194, 0.08)';
        ctx.fillRect(originX + shakeX + tf.col * cellSize, originY, cellSize, boardH);
        ctx.fillStyle = 'rgba(255, 245, 194, 0.26)';
        ctx.beginPath();
        ctx.arc(tx, ty, cellSize * 0.64, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      var breathe = reduced ? 0 : Math.sin((fx.glintClock || 0) * 0.14) * 1.1;
      var cx0 = curX + 1.5 - breathe * 0.5;
      var cy0 = curY + 1.5 - breathe * 0.5;
      var cw = curW - 3 + breathe;
      var ch = curH - 3 + breathe;

      // Crisp dark halo + bright corner brackets so stones inside stay 100% legible
      ctx.strokeStyle = 'rgba(8, 16, 24, 0.85)';
      ctx.lineWidth = isCompact ? 3.5 : 5;
      ctx.strokeRect(cx0, cy0, cw, ch);

      ctx.strokeStyle = '#FFF5C2';
      ctx.lineWidth = isCompact ? 2 : 3;
      ctx.strokeRect(cx0, cy0, cw, ch);

      // Center swap indicator notches + subtle left/right drag chevrons on touch viewports
      if (!isCompact) {
        var midX = curX + cellSize;
        ctx.fillStyle = '#FFE37A';
        ctx.fillRect(midX - 2.2, cy0 - 1, 4.4, 5.5);
        ctx.fillRect(midX - 2.2, cy0 + ch - 4.5, 4.4, 5.5);

        if (options.showSwipeHints) {
          var cyMid = curY + curH * 0.5;
          ctx.fillStyle = 'rgba(255, 245, 194, 0.85)';
          ctx.beginPath();
          ctx.moveTo(cx0 - 6, cyMid);
          ctx.lineTo(cx0 - 1, cyMid - 4.2);
          ctx.lineTo(cx0 - 1, cyMid + 4.2);
          ctx.closePath();
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(cx0 + cw + 6, cyMid);
          ctx.lineTo(cx0 + cw + 1, cyMid - 4.2);
          ctx.lineTo(cx0 + cw + 1, cyMid + 4.2);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    if (!isCompact) {
      for (var ci = 0; ci < fx.popups.length; ci++) {
        var pop = fx.popups[ci];
        var popProgress = 1 - (pop.life / pop.maxLife);
        var popScale = reduced
          ? 1
          : (popProgress < 0.22 ? easeOutBack(popProgress / 0.22) : 1.0) * (pop.scaleBoost || 1);
        ctx.save();
        ctx.translate(pop.x, pop.y);
        ctx.scale(popScale, popScale);
        ctx.globalAlpha = Math.min(1, (pop.life / pop.maxLife) * 1.5);
        ctx.font = '900 19px "Hiragino Sans", "Noto Sans JP", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 4.5;
        ctx.strokeStyle = 'rgba(8, 18, 26, 0.92)';
        ctx.strokeText(pop.text, 0, 0);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, 0, 0);
        ctx.restore();
      }
    }

    ctx.restore();

    if (board.incomingAttack > 0 && !isCompact && !board.lost) {
      var warnPulse = reduced ? 0.6 : (0.45 + 0.45 * Math.abs(Math.sin((fx.glintClock || 0) * 0.22)));
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 107, 90, ' + warnPulse.toFixed(2) + ')';
      ctx.lineWidth = 3.5;
      ctx.strokeRect(originX + shakeX - 1.5, originY - 1.5, boardW + 3, boardH + 3);
      ctx.restore();
    }

    if (board.dangerTimer > 0 && !board.lost) {
      var remain = Math.max(0, (CONFIG.DANGER_GRACE_TICKS - board.dangerTimer) / CONFIG.FPS);
      var frac = 1 - (board.dangerTimer / CONFIG.DANGER_GRACE_TICKS);

      ctx.strokeStyle = PAL.danger;
      ctx.lineWidth = isCompact ? 3 : 4;
      ctx.strokeRect(originX + shakeX - 2, originY - 2, boardW + 4, boardH + 4);

      ctx.fillStyle = PAL.danger;
      ctx.fillRect(originX + shakeX, originY - borderPad, boardW * frac, borderPad);

      var pillW = isCompact ? 42 : 68;
      var pillH = isCompact ? 16 : 22;
      var pillX = originX + shakeX + (boardW - pillW) * 0.5;
      var pillY = originY + 2;
      ctx.fillStyle = PAL.danger;
      ctx.beginPath();
      roundedRectPath(ctx, pillX, pillY, pillW, pillH, 6);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold ' + (isCompact ? 10 : 13) + 'px "Hiragino Sans", "Noto Sans JP", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(remain.toFixed(1) + 's', pillX + pillW * 0.5, pillY + pillH * 0.5);
    }

    // STOP freeze indicator (Panel-de-Pon style survival & rise-freeze timer on offensive clears)
    if (board.stopTimer > 0 && !board.lost) {
      var stopSec = (board.stopTimer / CONFIG.FPS).toFixed(1);
      var stopFrac = Math.min(1, board.stopTimer / (CONFIG.STOP_MAX_TICKS || 900));

      ctx.save();
      ctx.strokeStyle = '#6FD3CE';
      ctx.lineWidth = isCompact ? 2 : 3;
      ctx.strokeRect(originX + shakeX - 1, originY - 1, boardW + 2, boardH + 2);

      // Luminous STOP progress bar across top frame edge
      ctx.fillStyle = '#7CF7EF';
      ctx.fillRect(originX + shakeX, originY - borderPad, boardW * stopFrac, borderPad);

      var sPillW = isCompact ? 56 : 94;
      var sPillH = isCompact ? 15 : 22;
      var sPillX = originX + shakeX + (boardW - sPillW) * 0.5;
      var sPillY = originY + (board.dangerTimer > 0 ? (isCompact ? 20 : 27) : (isCompact ? 2 : 3));
      ctx.fillStyle = 'rgba(10, 34, 44, 0.92)';
      ctx.beginPath();
      roundedRectPath(ctx, sPillX, sPillY, sPillW, sPillH, isCompact ? 7 : 11);
      ctx.fill();
      ctx.strokeStyle = '#7CF7EF';
      ctx.lineWidth = isCompact ? 1.2 : 1.6;
      ctx.stroke();

      ctx.fillStyle = '#FFE993';
      ctx.font = '900 ' + (isCompact ? 9 : 12) + 'px "Hiragino Sans", "Noto Sans JP", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('STOP ' + stopSec + 's', sPillX + sPillW * 0.5, sPillY + sPillH * 0.5);
      ctx.restore();
    }

    ctx.restore();

    canvas._boardMetrics = {
      originX: originX,
      originY: originY,
      cellSize: cellSize,
      boardW: boardW,
      boardH: boardH,
      risePx: risePx
    };
  }

  // =========================================================================
  // 2-Head-Tall (二頭身) Chibi Fighters & Live Battle Stage (with Damage Anim!)
  // =========================================================================

  function drawStar(ctx, x, y, r, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var ang = (i * Math.PI) / 4;
      var rad = i % 2 === 0 ? r : r * 0.4;
      var px = x + Math.cos(ang) * rad;
      var py = y + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawImpactBurst(ctx, x, y, u, progress) {
    var scale = 0.7 + Math.sin(Math.min(1, progress * 2.2) * Math.PI) * 0.55;
    var alpha = Math.max(0, 1 - progress * 1.3);
    if (alpha <= 0) return;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    // Outer coral-orange spiky comic burst
    ctx.fillStyle = '#FF6A4D';
    ctx.beginPath();
    for (var i = 0; i < 16; i++) {
      var a = (i / 16) * Math.PI * 2;
      var rad = (i % 2 === 0 ? 18 : 9) * u;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();

    // Inner bright yellow-white flash burst
    ctx.fillStyle = '#FFF3A8';
    ctx.beginPath();
    for (var j = 0; j < 12; j++) {
      var a2 = (j / 12) * Math.PI * 2 + 0.15;
      var rad2 = (j % 2 === 0 ? 11 : 5) * u;
      if (j === 0) ctx.moveTo(Math.cos(a2) * rad2, Math.sin(a2) * rad2);
      else ctx.lineTo(Math.cos(a2) * rad2, Math.sin(a2) * rad2);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Draw one adorable 2-head-tall chibi character anchored at foot baseline (footX, footY)
  // facing: +1 (right) or -1 (left)
  // anim: { state: 'idle'|'attack'|'damage'|'pinch'|'win'|'lose', timeSec, attackTimer, damageTimer, reduced }
  function drawChibiFighter(ctx, charId, footX, footY, scale, facing, anim) {
    anim = anim || {};
    var state = anim.state || 'idle';
    var t = anim.timeSec || 0;
    var reduced = Boolean(anim.reduced);
    var u = scale;

    // Compute dynamic pose transforms per state
    var offX = 0;
    var offY = 0;
    var tilt = 0;
    var sqX = 1;
    var sqY = 1;
    var armRaise = 0;
    var hitFlash = false;
    var dmgProg = 0;

    if (state === 'damage') {
      var dtRem = anim.damageTimer !== undefined ? anim.damageTimer : 24;
      dmgProg = Math.max(0, Math.min(1, 1 - dtRem / 44));
      if (dmgProg < 0.22) {
        // Sharp knockback + pop into air
        var p1 = dmgProg / 0.22;
        offX = -facing * 13 * u * p1;
        offY = -10 * u * Math.sin(p1 * Math.PI * 0.65);
        tilt = -facing * 0.3 * p1;
        sqX = 1.12;
        sqY = 0.88;
        hitFlash = !reduced && (Math.floor(dtRem / 2) % 2 === 0);
      } else if (dmgProg < 0.72) {
        // Reeling & wobbling on impact recovery
        var p2 = (dmgProg - 0.22) / 0.5;
        var shake = reduced ? 0 : Math.sin(dtRem * 2.2) * 3.2 * u * (1 - p2);
        offX = -facing * 13 * u * (1 - p2 * 0.55) + shake;
        offY = -Math.abs(Math.sin(p2 * Math.PI * 2)) * 4 * u * (1 - p2);
        tilt = -facing * (0.28 * (1 - p2));
        sqX = 1 + Math.sin(p2 * Math.PI * 3) * 0.08;
        sqY = 1 - Math.sin(p2 * Math.PI * 3) * 0.08;
        hitFlash = !reduced && dmgProg < 0.38 && (Math.floor(dtRem / 2) % 2 === 0);
      } else {
        // Cute hop back to stance
        var p3 = (dmgProg - 0.72) / 0.28;
        offX = -facing * 5.8 * u * (1 - p3);
        offY = -Math.sin(p3 * Math.PI) * 5 * u;
        tilt = 0;
      }
      armRaise = 1;
    } else if (state === 'attack') {
      var atRem = anim.attackTimer !== undefined ? anim.attackTimer : 18;
      var ap = Math.max(0, Math.min(1, 1 - atRem / 34));
      var lunge = Math.sin(ap * Math.PI);
      offX = facing * 15 * u * lunge;
      offY = -6 * u * lunge;
      tilt = facing * 0.18 * lunge;
      sqX = 1 + 0.08 * lunge;
      sqY = 1 - 0.06 * lunge;
      armRaise = 0.9;
    } else if (state === 'win') {
      var hop = reduced ? 0 : Math.abs(Math.sin(t * 7.5));
      offY = -hop * 10 * u;
      sqX = 1 - hop * 0.07;
      sqY = 1 + hop * 0.09;
      armRaise = 1;
    } else if (state === 'lose') {
      offY = 4 * u;
      tilt = -facing * 0.62;
      sqX = 1.08;
      sqY = 0.9;
    } else if (state === 'pinch') {
      var sh = reduced ? 0 : Math.sin(t * 28) * 1.6 * u;
      var bounceP = reduced ? 0 : Math.abs(Math.sin(t * 9.5));
      offX = sh;
      offY = -bounceP * 3.5 * u;
      armRaise = 0.85;
    } else {
      // Cute bouncy 2-head-tall idle
      var b = reduced ? 0 : Math.sin(t * 5.4);
      offY = -Math.max(0, b) * 3.2 * u;
      sqX = 1 - b * 0.045;
      sqY = 1 + b * 0.045;
    }

    // Ground shadow
    ctx.save();
    ctx.fillStyle = 'rgba(4, 12, 18, 0.36)';
    var shadowScale = Math.max(0.55, 1 + offY / (35 * u));
    ctx.beginPath();
    ctx.ellipse(footX + offX, footY + 1 * u, 16 * u * shadowScale, 4.5 * u * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(footX + offX, footY + offY);
    ctx.rotate(tilt);
    ctx.scale(facing * sqX, sqY);

    if (charId === 'nagi') {
      drawChibiPandaBody(ctx, u, state, armRaise, t, reduced);
    } else if (charId === 'easy' || charId === 'moro') {
      drawChibiMoroBody(ctx, u, state, armRaise, t, reduced);
    } else if (charId === 'goro') {
      drawChibiGoroBody(ctx, u, state, armRaise, t, reduced);
    } else if (charId === 'normal' || charId === 'hakuto') {
      drawChibiHakutoBody(ctx, u, state, armRaise, t, reduced);
    } else if (charId === 'lulu') {
      drawChibiLuluBody(ctx, u, state, armRaise, t, reduced);
    } else {
      drawChibiGaranBody(ctx, u, state, armRaise, t, reduced);
    }

    // Brief white/red damage flash sheen over chibi sprite
    if (hitFlash) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = 'rgba(255, 225, 210, 0.55)';
      ctx.fillRect(-35 * u, -65 * u, 70 * u, 72 * u);
    }

    ctx.restore();

    // Post-transform FX overlays (world coordinates, unflipped)
    if (state === 'damage') {
      // Comic impact starburst on initial hit
      if (dmgProg < 0.45) {
        drawImpactBurst(ctx, footX + offX + facing * 12 * u, footY + offY - 30 * u, u, dmgProg / 0.45);
      }
      // Orbiting dizzy stars above head
      var starA = t * 8;
      drawStar(ctx, footX + offX + Math.cos(starA) * 14 * u, footY + offY - 56 * u + Math.sin(starA) * 3 * u, 4.8 * u, '#FFE37A');
      drawStar(ctx, footX + offX + Math.cos(starA + Math.PI) * 14 * u, footY + offY - 56 * u + Math.sin(starA + Math.PI) * 3 * u, 4 * u, '#FFF8D6');
      // Sweat drop flying off
      ctx.fillStyle = '#7CE5DF';
      ctx.beginPath();
      ctx.arc(footX + offX - facing * 18 * u, footY + offY - 46 * u, 2.8 * u, 0, Math.PI * 2);
      ctx.fill();
    } else if (state === 'attack') {
      // Forward punch/energy crescent aura
      ctx.save();
      ctx.strokeStyle = '#FFE37A';
      ctx.lineWidth = Math.max(1.8, 2.6 * u);
      ctx.beginPath();
      ctx.arc(footX + offX + facing * 14 * u, footY + offY - 22 * u, 11 * u,
        facing > 0 ? -0.4 * Math.PI : 0.6 * Math.PI,
        facing > 0 ? 0.4 * Math.PI : 1.4 * Math.PI);
      ctx.stroke();
      ctx.restore();
    } else if (state === 'pinch') {
      // Nervous sweat droplet
      var dropY = reduced ? 0 : (Math.sin(t * 9) * 2 * u);
      ctx.fillStyle = '#6FD3CE';
      ctx.beginPath();
      ctx.moveTo(footX + offX - facing * 18 * u, footY + offY - 49 * u + dropY);
      ctx.quadraticCurveTo(footX + offX - facing * 22 * u, footY + offY - 42 * u + dropY,
        footX + offX - facing * 18 * u, footY + offY - 40 * u + dropY);
      ctx.quadraticCurveTo(footX + offX - facing * 14 * u, footY + offY - 42 * u + dropY,
        footX + offX - facing * 18 * u, footY + offY - 49 * u + dropY);
      ctx.fill();
    } else if (state === 'win') {
      drawStar(ctx, footX - 18 * u, footY - 52 * u, 4.5 * u, '#FFE37A');
      drawStar(ctx, footX + 19 * u, footY - 46 * u, 3.8 * u, '#8CF4EC');
    } else if (state === 'lose') {
      var dizzyA = t * 5;
      drawStar(ctx, footX + Math.cos(dizzyA) * 12 * u, footY - 38 * u + Math.sin(dizzyA) * 3 * u, 4 * u, '#FFE37A');
      drawStar(ctx, footX + Math.cos(dizzyA + Math.PI) * 12 * u, footY - 38 * u + Math.sin(dizzyA + Math.PI) * 3 * u, 3.5 * u, '#E9DCC3');
    }
  }

  // =========================================================================
  // Shared High-Craft Chibi Eye, Mouth & Shading Helpers (Arcade Toon Quality)
  // =========================================================================
  function drawGemChibiEyes(ctx, lx, rx, ey, u, state, opts) {
    opts = opts || {};
    var irisTop = opts.irisTop || '#243B55';
    var irisBot = opts.irisBot || '#6FD3CE';
    var outline = opts.outline || '#1C222B';
    var onDark = Boolean(opts.onDark);
    var style = opts.style || 'round'; // 'round' | 'droopy' | 'fierce' | 'gentle' | 'lash' | 'sharp'
    var browColor = opts.browColor || outline;
    var eyeR = (opts.radius || 3.3) * u;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (state === 'damage') {
      ctx.strokeStyle = onDark ? '#FFFFFF' : outline;
      ctx.lineWidth = Math.max(1.5, 2.2 * u);
      ctx.beginPath();
      ctx.moveTo(lx - 2.8 * u, ey - 2.4 * u);
      ctx.lineTo(lx + 2.4 * u, ey);
      ctx.lineTo(lx - 2.8 * u, ey + 2.4 * u);
      ctx.moveTo(rx + 2.8 * u, ey - 2.4 * u);
      ctx.lineTo(rx - 2.4 * u, ey);
      ctx.lineTo(rx + 2.8 * u, ey + 2.4 * u);
      ctx.stroke();
      // Cute glistening tear drops at outer corners
      ctx.fillStyle = '#8CF4FF';
      ctx.beginPath();
      ctx.arc(lx - 3.6 * u, ey + 2.1 * u, 1.5 * u, 0, Math.PI * 2);
      ctx.arc(rx + 3.6 * u, ey + 2.1 * u, 1.5 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (state === 'win') {
      ctx.strokeStyle = onDark ? '#FFFFFF' : outline;
      ctx.lineWidth = Math.max(1.6, 2.3 * u);
      ctx.beginPath();
      ctx.arc(lx, ey + 1.2 * u, eyeR * 0.92, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(rx, ey + 1.2 * u, eyeR * 0.92, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
      if (style === 'lash') {
        ctx.lineWidth = Math.max(1.1, 1.5 * u);
        ctx.beginPath();
        ctx.moveTo(lx - 3.2 * u, ey - 0.6 * u);
        ctx.lineTo(lx - 4.6 * u, ey - 1.8 * u);
        ctx.moveTo(rx + 3.2 * u, ey - 0.6 * u);
        ctx.lineTo(rx + 4.6 * u, ey - 1.8 * u);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    if (state === 'lose') {
      // Spiral dizzy eyes
      ctx.strokeStyle = onDark ? '#FFFFFF' : outline;
      ctx.lineWidth = Math.max(1.2, 1.6 * u);
      var xs = [lx, rx];
      for (var si = 0; si < 2; si++) {
        ctx.beginPath();
        for (var a = 0; a < 18; a++) {
          var th = a * 0.55;
          var rr = (a / 17) * eyeR * 0.95;
          var px = xs[si] + Math.cos(th) * rr;
          var py = ey + Math.sin(th) * rr;
          if (a === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    if (state === 'pinch') {
      var pxs = [lx, rx];
      for (var pi = 0; pi < 2; pi++) {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.ellipse(pxs[pi], ey, eyeR * 1.08, eyeR * 1.18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = outline;
        ctx.lineWidth = Math.max(1.1, 1.5 * u);
        ctx.stroke();
        ctx.fillStyle = irisTop;
        ctx.beginPath();
        ctx.arc(pxs[pi] + 0.5 * u, ey, eyeR * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(pxs[pi] - 0.5 * u, ey - 0.8 * u, eyeR * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    // Standard / Attack: Rich vertical-gradient gemstone iris + dual glossy catchlights!
    var centers = [lx, rx];
    for (var ei = 0; ei < 2; ei++) {
      var ex = centers[ei];
      var isRight = ei === 1;
      var rxEye = eyeR * (style === 'sharp' ? 1.05 : 0.95);
      var ryEye = eyeR * (style === 'sharp' ? 0.82 : (style === 'lash' ? 1.15 : 1.08));

      // Sclera base
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(ex, ey, rxEye + 0.7 * u, ryEye + 0.6 * u, 0, 0, Math.PI * 2);
      ctx.fill();

      // Jewel-gradient iris
      var iGrad = ctx.createLinearGradient(ex, ey - ryEye, ex, ey + ryEye);
      iGrad.addColorStop(0, irisTop);
      iGrad.addColorStop(0.58, irisTop);
      iGrad.addColorStop(1, irisBot);
      ctx.fillStyle = iGrad;
      ctx.beginPath();
      ctx.ellipse(ex + 0.35 * u, ey + 0.1 * u, rxEye * 0.88, ryEye * 0.92, 0, 0, Math.PI * 2);
      ctx.fill();

      // Deep pupil core
      ctx.fillStyle = '#111622';
      ctx.beginPath();
      ctx.ellipse(ex + 0.45 * u, ey + 0.05 * u, rxEye * 0.44, ryEye * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();

      // Lower translucent color crescent reflection
      ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
      ctx.beginPath();
      ctx.ellipse(ex + 0.35 * u, ey + ryEye * 0.48, rxEye * 0.45, ryEye * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Big crisp upper-left glossy catchlight + tiny lower-right sparkle
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ex - rxEye * 0.28, ey - ryEye * 0.32, Math.max(0.9, eyeR * 0.34), 0, Math.PI * 2);
      ctx.arc(ex + rxEye * 0.34, ey + ryEye * 0.32, Math.max(0.55, eyeR * 0.16), 0, Math.PI * 2);
      ctx.fill();

      // Upper eyelid contour / lashes
      ctx.strokeStyle = onDark ? 'rgba(255,255,255,0.22)' : outline;
      ctx.lineWidth = Math.max(1.3, 1.9 * u);
      ctx.beginPath();
      if (style === 'sharp' || state === 'attack') {
        var slant = isRight ? -1 : 1;
        ctx.moveTo(ex - rxEye * 1.15, ey - ryEye * (0.85 + slant * 0.22));
        ctx.lineTo(ex + rxEye * 1.15, ey - ryEye * (0.85 - slant * 0.22));
      } else if (style === 'droopy') {
        ctx.arc(ex, ey + 0.4 * u, rxEye * 1.05, Math.PI * 1.12, Math.PI * 1.88);
      } else {
        ctx.arc(ex, ey, rxEye * 1.06, Math.PI * 1.05, Math.PI * 1.95);
      }
      ctx.stroke();

      // Cute outer eyelashes for Lulu
      if (style === 'lash') {
        ctx.strokeStyle = outline;
        ctx.lineWidth = Math.max(1.1, 1.5 * u);
        var lDir = isRight ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(ex + lDir * rxEye * 0.95, ey - ryEye * 0.45);
        ctx.lineTo(ex + lDir * (rxEye + 2.1 * u), ey - ryEye * 0.85);
        ctx.moveTo(ex + lDir * rxEye * 1.02, ey - ryEye * 0.05);
        ctx.lineTo(ex + lDir * (rxEye + 1.8 * u), ey - ryEye * 0.25);
        ctx.stroke();
      }
    }

    // Determined eyebrows on attack or fierce/gentle characters
    if (state === 'attack' || style === 'fierce' || style === 'sharp') {
      ctx.strokeStyle = browColor;
      ctx.lineWidth = Math.max(1.5, 2.3 * u);
      var browY = ey - eyeR * 1.65;
      ctx.beginPath();
      ctx.moveTo(lx - 3.6 * u, browY - 1.2 * u);
      ctx.lineTo(lx + 2.8 * u, browY + 0.9 * u);
      ctx.moveTo(rx + 3.6 * u, browY - 1.2 * u);
      ctx.lineTo(rx - 2.8 * u, browY + 0.9 * u);
      ctx.stroke();
    } else if (style === 'gentle' && opts.whiteBrows) {
      ctx.strokeStyle = '#F5F3EC';
      ctx.lineWidth = Math.max(2.2, 3.2 * u);
      ctx.beginPath();
      ctx.moveTo(lx - 3.8 * u, ey - eyeR * 1.35);
      ctx.quadraticCurveTo(lx, ey - eyeR * 1.85, lx + 3.2 * u, ey - eyeR * 1.35);
      ctx.moveTo(rx - 3.2 * u, ey - eyeR * 1.35);
      ctx.quadraticCurveTo(rx, ey - eyeR * 1.85, rx + 3.8 * u, ey - eyeR * 1.35);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawChibiCheeks(ctx, lx, rx, cy, u, color, intensity) {
    ctx.save();
    ctx.fillStyle = color || 'rgba(255, 128, 148, 0.56)';
    ctx.globalAlpha = intensity !== undefined ? intensity : 1;
    ctx.beginPath();
    ctx.ellipse(lx, cy, 3.7 * u, 2.1 * u, 0, 0, Math.PI * 2);
    ctx.ellipse(rx, cy, 3.7 * u, 2.1 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tiny specular blush highlights
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.beginPath();
    ctx.arc(lx - 1 * u, cy - 0.5 * u, 0.85 * u, 0, Math.PI * 2);
    ctx.arc(rx - 1 * u, cy - 0.5 * u, 0.85 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawChibiMouth(ctx, cx, my, u, state, outline, style) {
    ctx.save();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.2, 1.7 * u);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (state === 'damage') {
      ctx.beginPath();
      ctx.moveTo(cx - 3.8 * u, my + 0.8 * u);
      ctx.quadraticCurveTo(cx - 1.3 * u, my - 2.0 * u, cx, my + 0.8 * u);
      ctx.quadraticCurveTo(cx + 1.6 * u, my + 2.8 * u, cx + 3.8 * u, my + 0.2 * u);
      ctx.stroke();
    } else if (state === 'attack') {
      ctx.fillStyle = '#D94B57';
      ctx.beginPath();
      ctx.ellipse(cx, my + 0.8 * u, 3.5 * u, 3.1 * u, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFA8B2';
      ctx.beginPath();
      ctx.ellipse(cx, my + 2.2 * u, 2.0 * u, 1.1 * u, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (state === 'win') {
      ctx.fillStyle = '#F26878';
      ctx.beginPath();
      ctx.arc(cx, my - 0.8 * u, 4.4 * u, 0.06 * Math.PI, 0.94 * Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFB5BE';
      ctx.beginPath();
      ctx.ellipse(cx, my + 2.0 * u, 2.3 * u, 1.1 * u, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (state === 'pinch') {
      ctx.fillStyle = '#D95D69';
      ctx.beginPath();
      ctx.ellipse(cx, my + 0.8 * u, 2.2 * u, 2.7 * u, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (state === 'lose') {
      ctx.beginPath();
      ctx.arc(cx, my + 2.8 * u, 3.1 * u, 1.18 * Math.PI, 1.82 * Math.PI);
      ctx.stroke();
    } else if (style === 'cat') {
      ctx.beginPath();
      ctx.arc(cx - 2.1 * u, my - 0.5 * u, 2.2 * u, 0.1 * Math.PI, 0.92 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + 2.1 * u, my - 0.5 * u, 2.2 * u, 0.08 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
    } else if (style === 'grin') {
      // Energetic toothy grin for Goro!
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(cx, my - 1.2 * u, 4.5 * u, 0.08 * Math.PI, 0.92 * Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(cx, my - 1.2 * u, 3.1 * u, 0.14 * Math.PI, 0.86 * Math.PI);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---- Protagonist: Polished 2-Head-Tall Chibi Panda (パンダ職人ナギ) ----
  function drawChibiPandaBody(ctx, u, state, armRaise, t, reduced) {
    var dark = '#242936';
    var darkHi = '#3E465C';
    var scarfFlutter = reduced ? 0 : Math.sin(t * 7.2) * 2.8 * u;

    // Stubby little panda feet with soft highlight & cute pink paw pads
    var footGrad = ctx.createRadialGradient(-8 * u, -5 * u, 1 * u, -7 * u, -3.5 * u, 7 * u);
    footGrad.addColorStop(0, darkHi);
    footGrad.addColorStop(1, dark);
    ctx.fillStyle = footGrad;
    ctx.beginPath();
    ctx.ellipse(-7 * u, -3.5 * u, 6.4 * u, 4.3 * u, -0.15, 0, Math.PI * 2);
    ctx.ellipse(7 * u, -3.5 * u, 6.4 * u, 4.3 * u, 0.15, 0, Math.PI * 2);
    ctx.fill();
    if (state === 'damage' || state === 'win') {
      ctx.fillStyle = '#FA9EAA';
      ctx.beginPath();
      ctx.arc(8 * u, -3.2 * u, 2.2 * u, 0, Math.PI * 2);
      ctx.fill();
    }

    // Back arm
    ctx.save();
    ctx.translate(-11 * u, -17 * u);
    ctx.rotate(armRaise > 0 ? -1.0 : 0.28);
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(0, 4.2 * u, 4.8 * u, 7.4 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Chubby round panda torso with warm cream-white shading
    var bodyGrad = ctx.createRadialGradient(-4 * u, -17 * u, 2 * u, 0, -13 * u, 15 * u);
    bodyGrad.addColorStop(0, '#FFFFFF');
    bodyGrad.addColorStop(0.72, '#FAF6EC');
    bodyGrad.addColorStop(1, '#DDD7CA');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(0, -14 * u, 13.6 * u, 11.4 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = dark;
    ctx.lineWidth = Math.max(1.3, 1.85 * u);
    ctx.stroke();

    // Black panda shoulder band
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(0, -21.2 * u, 12.2 * u, 4.4 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    // Coral-red workshop bandana around neck with fluttering ribbon tail
    var scarfGrad = ctx.createLinearGradient(-10 * u, -25 * u, 10 * u, -21 * u);
    scarfGrad.addColorStop(0, '#FF7A63');
    scarfGrad.addColorStop(1, '#C93A2B');
    ctx.fillStyle = scarfGrad;
    ctx.beginPath();
    ctx.ellipse(0, -23.4 * u, 10.8 * u, 3.4 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6E1E16';
    ctx.lineWidth = Math.max(0.9, 1.2 * u);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-9 * u, -23.4 * u);
    ctx.quadraticCurveTo(-15 * u, -22 * u + scarfFlutter * 0.5, -18.5 * u, -19.5 * u + scarfFlutter);
    ctx.lineTo(-14.5 * u, -15.2 * u + scarfFlutter);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Faceted emerald sea-glass charm necklace on belly
    ctx.fillStyle = '#38E0A0';
    ctx.beginPath();
    ctx.moveTo(2 * u, -22 * u);
    ctx.lineTo(5.6 * u, -18.4 * u);
    ctx.lineTo(2 * u, -14.8 * u);
    ctx.lineTo(-1.6 * u, -18.4 * u);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#125A3E';
    ctx.lineWidth = Math.max(0.8, 1.1 * u);
    ctx.stroke();
    ctx.fillStyle = '#D6FFF0';
    ctx.beginPath();
    ctx.moveTo(2 * u, -20.8 * u);
    ctx.lineTo(3.8 * u, -18.6 * u);
    ctx.lineTo(2 * u, -17.4 * u);
    ctx.lineTo(0.4 * u, -18.6 * u);
    ctx.closePath();
    ctx.fill();

    // Soft cast shadow beneath head
    ctx.fillStyle = 'rgba(20, 26, 38, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, -23.2 * u, 11.5 * u, 2.8 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    // Front arm
    ctx.save();
    ctx.translate(10.5 * u, -17 * u);
    var frontRot = state === 'attack' ? -1.48 : (armRaise > 0 ? -2.22 : -0.35);
    ctx.rotate(frontRot);
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(0, 4.5 * u, 4.9 * u, 7.6 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    if (state === 'attack' || state === 'win') {
      ctx.fillStyle = '#FA9EAA';
      ctx.beginPath();
      ctx.arc(0, 8.2 * u, 2.1 * u, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // ---- BIG ADORABLE 2-HEAD-TALL PANDA HEAD ----
    var headY = -38.8 * u;
    var earBob = reduced ? 0 : Math.sin(t * 5.4) * 0.85 * u;

    // Fluffy panda ears with soft glossy rim
    var earXs = [-13.6 * u, 13.6 * u];
    for (var ei = 0; ei < 2; ei++) {
      var eg = ctx.createRadialGradient(earXs[ei] - 2 * u, headY - 14.5 * u + earBob, 1 * u, earXs[ei], headY - 12.5 * u + earBob, 7.5 * u);
      eg.addColorStop(0, darkHi);
      eg.addColorStop(1, dark);
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(earXs[ei], headY - 12.5 * u + earBob, 6.9 * u, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mochi-round plush panda head gradient
    var headGrad = ctx.createRadialGradient(-6 * u, headY - 6 * u, 3 * u, 0, headY + 2 * u, 21 * u);
    headGrad.addColorStop(0, '#FFFFFF');
    headGrad.addColorStop(0.75, '#FCF9F2');
    headGrad.addColorStop(1, '#E2DCD0');
    ctx.fillStyle = headGrad;
    ctx.beginPath();
    ctx.ellipse(0, headY, 19.2 * u, 17.0 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    // Artisan crimson headband tied across top forehead + bamboo sprout!
    ctx.fillStyle = '#E85D4A';
    ctx.beginPath();
    ctx.ellipse(0, headY - 13.5 * u, 14.5 * u, 3.0 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cute golden buckle stud on headband
    ctx.fillStyle = '#FFE078';
    ctx.beginPath();
    ctx.arc(1.2 * u, headY - 13.5 * u, 2.2 * u, 0, Math.PI * 2);
    ctx.fill();
    // Sprouting twin emerald leaves on crown
    ctx.fillStyle = '#27C485';
    ctx.beginPath();
    ctx.ellipse(-3.5 * u, headY - 18.2 * u, 5.2 * u, 2.4 * u, -0.42, 0, Math.PI * 2);
    ctx.ellipse(4.0 * u, headY - 17.8 * u, 4.7 * u, 2.2 * u, 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#11583A';
    ctx.lineWidth = Math.max(0.8, 1.1 * u);
    ctx.stroke();

    // Crisp head outline
    ctx.strokeStyle = dark;
    ctx.lineWidth = Math.max(1.3, 1.9 * u);
    ctx.beginPath();
    ctx.ellipse(0, headY, 19.2 * u, 17.0 * u, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Iconic slanted panda eye-patches with subtle depth
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(-6.2 * u, headY - 0.5 * u, 5.8 * u, 6.7 * u, 0.22, 0, Math.PI * 2);
    ctx.ellipse(7.8 * u, headY - 0.5 * u, 5.8 * u, 6.7 * u, -0.22, 0, Math.PI * 2);
    ctx.fill();

    drawChibiCheeks(ctx, -12.0 * u, 12.6 * u, headY + 5.8 * u, u, 'rgba(255, 134, 152, 0.65)');

    // Sparkling gemstone emerald-amber eyes inside patches!
    drawGemChibiEyes(ctx, -5.9 * u, 7.6 * u, headY - 0.7 * u, u, state, {
      irisTop: '#163D38',
      irisBot: '#4BF2B5',
      outline: dark,
      onDark: true,
      radius: 3.1,
      style: 'round',
      browColor: dark
    });

    // Glossy button nose
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(1 * u, headY + 4.4 * u, 2.7 * u, 1.9 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath();
    ctx.arc(0.3 * u, headY + 3.8 * u, 0.75 * u, 0, Math.PI * 2);
    ctx.fill();

    drawChibiMouth(ctx, 1 * u, headY + 8.3 * u, u, state, dark, 'cat');
  }

  // ---- Stage 1 (Easy): Polished Chibi Sea-Slug Moro (ウミウシのモロ) ----
  function drawChibiMoroBody(ctx, u, state, armRaise, t, reduced) {
    var outline = '#17424A';
    var bob = reduced ? 0 : Math.sin(t * 5.8) * 1.8 * u;

    // Back ruffled coral mantle cape
    ctx.fillStyle = '#F27C66';
    ctx.beginPath();
    ctx.ellipse(-2 * u, -13 * u, 16.5 * u, 11.2 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.2, 1.7 * u);
    ctx.stroke();

    // Translucent mint-jelly squishy chibi body
    var bodyGrad = ctx.createRadialGradient(-4 * u, -18 * u, 2 * u, 0, -13 * u, 16 * u);
    bodyGrad.addColorStop(0, '#B5FAF0');
    bodyGrad.addColorStop(0.55, '#68CEBF');
    bodyGrad.addColorStop(1, '#3BA196');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(0, -13 * u, 14.8 * u, 12.2 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.2, 1.8 * u);
    ctx.stroke();

    // Warm cream belly + cute coral polka dots
    ctx.fillStyle = '#FAF0DC';
    ctx.beginPath();
    ctx.ellipse(2 * u, -11 * u, 9.6 * u, 8.2 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F7927D';
    ctx.beginPath();
    ctx.arc(-9.5 * u, -12 * u, 2.2 * u, 0, Math.PI * 2);
    ctx.arc(-7 * u, -7 * u, 1.7 * u, 0, Math.PI * 2);
    ctx.fill();

    // Cute waving coral fins
    ctx.fillStyle = '#F27A63';
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.1, 1.5 * u);
    ctx.beginPath();
    ctx.ellipse(12 * u, -15 * u - armRaise * 5 * u, 5.4 * u, 3.3 * u, -0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-11.5 * u, -14 * u - armRaise * 4 * u, 4.8 * u, 3.0 * u, 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Soft cast shadow under head
    ctx.fillStyle = 'rgba(20, 62, 68, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, -23 * u, 11 * u, 2.6 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    // ---- Big Cute Sea-Slug Head + Glowing Coral Antennae + Scallop Cap ----
    var headY = -36.5 * u;

    // Bunny-like bouncing coral antennae with glowing tips!
    ctx.strokeStyle = '#E85D4A';
    ctx.lineWidth = Math.max(2.6, 4.4 * u);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-7 * u, headY - 12 * u);
    ctx.quadraticCurveTo(-13 * u, headY - 22 * u + bob, -8.5 * u, headY - 26.5 * u + bob);
    ctx.moveTo(7 * u, headY - 12 * u);
    ctx.quadraticCurveTo(13 * u, headY - 22 * u - bob, 8.5 * u, headY - 26.5 * u - bob);
    ctx.stroke();
    ctx.fillStyle = '#FFD3B8';
    ctx.beginPath();
    ctx.arc(-8.5 * u, headY - 26.5 * u + bob, 2.6 * u, 0, Math.PI * 2);
    ctx.arc(8.5 * u, headY - 26.5 * u - bob, 2.6 * u, 0, Math.PI * 2);
    ctx.fill();

    // Glossy jelly head gradient
    var headGrad = ctx.createRadialGradient(-5 * u, headY - 6 * u, 2 * u, 0, headY + 2 * u, 20 * u);
    headGrad.addColorStop(0, '#C7FFF7');
    headGrad.addColorStop(0.55, '#72D9C9');
    headGrad.addColorStop(1, '#41A89B');
    ctx.fillStyle = headGrad;
    ctx.beginPath();
    ctx.ellipse(0, headY, 18.0 * u, 15.8 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.3, 1.85 * u);
    ctx.stroke();

    // Jelly rim specular highlight on forehead
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.beginPath();
    ctx.ellipse(-6 * u, headY - 10 * u, 5.2 * u, 2.1 * u, -0.35, 0, Math.PI * 2);
    ctx.fill();

    // Cute tiny pastel pink scallop shell hat perched on top!
    ctx.fillStyle = '#FFB5B0';
    ctx.beginPath();
    ctx.arc(1 * u, headY - 14.5 * u, 6.2 * u, Math.PI * 1.05, Math.PI * 1.95);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#994748';
    ctx.lineWidth = Math.max(1, 1.35 * u);
    ctx.stroke();

    // Soft cream face mask
    ctx.fillStyle = '#FCF4E3';
    ctx.beginPath();
    ctx.ellipse(1.5 * u, headY + 2.2 * u, 13.8 * u, 11.2 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    drawChibiCheeks(ctx, -7.8 * u, 10.8 * u, headY + 5.2 * u, u, 'rgba(255, 130, 140, 0.58)');

    // Gentle droopy amber-gold sparkly eyes!
    drawGemChibiEyes(ctx, -4.3 * u, 7.3 * u, headY + 0.6 * u, u, state, {
      irisTop: '#5E3818',
      irisBot: '#F7C459',
      outline: outline,
      radius: 3.1,
      style: 'droopy'
    });

    drawChibiMouth(ctx, 1.5 * u, headY + 7.2 * u, u, state, outline, 'cat');
  }

  // ---- Stage 2: Polished Chibi Hermit-Crab Smith Goro (ヤドカリ鍛冶のゴロ) ----
  function drawChibiGoroBody(ctx, u, state, armRaise, t, reduced) {
    var outline = '#3A1810';
    var hammerSwing = state === 'attack' ? -1.42 : (armRaise > 0 ? -0.95 : (reduced ? 0 : Math.sin(t * 5.2) * 0.14));

    // Sturdy crab feet
    ctx.fillStyle = '#BA3B22';
    ctx.beginPath();
    ctx.ellipse(-7 * u, -3 * u, 5.5 * u, 3.3 * u, -0.2, 0, Math.PI * 2);
    ctx.ellipse(7 * u, -3 * u, 5.5 * u, 3.3 * u, 0.2, 0, Math.PI * 2);
    ctx.fill();

    // Richly shaded spiral conch shell backpack
    var shellGrad = ctx.createRadialGradient(-12 * u, -20 * u, 2 * u, -9 * u, -15 * u, 15 * u);
    shellGrad.addColorStop(0, '#F0BD86');
    shellGrad.addColorStop(0.55, '#BD7A44');
    shellGrad.addColorStop(1, '#75411D');
    ctx.fillStyle = shellGrad;
    ctx.beginPath();
    ctx.ellipse(-9.5 * u, -16 * u, 13.4 * u, 11.4 * u, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.2, 1.7 * u);
    ctx.stroke();
    ctx.strokeStyle = '#5E3012';
    ctx.lineWidth = Math.max(1.1, 1.7 * u);
    ctx.beginPath();
    ctx.arc(-11 * u, -16 * u, 6.8 * u, 0, Math.PI * 1.55);
    ctx.stroke();

    // Left crab pincer claw waving for balance
    ctx.fillStyle = '#EB6242';
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.1, 1.5 * u);
    ctx.beginPath();
    ctx.arc(-12 * u, -15 * u - armRaise * 4 * u, 4.8 * u, 0.35 * Math.PI, 1.95 * Math.PI);
    ctx.lineTo(-12 * u, -15 * u - armRaise * 4 * u);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Red crab body + leather smith apron + golden buckle
    var bodyGrad = ctx.createRadialGradient(-2 * u, -18 * u, 2 * u, 1 * u, -14 * u, 14 * u);
    bodyGrad.addColorStop(0, '#FF8A68');
    bodyGrad.addColorStop(0.6, '#E25536');
    bodyGrad.addColorStop(1, '#A63119');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(1 * u, -14 * u, 12.6 * u, 11.2 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.2, 1.8 * u);
    ctx.stroke();

    // Leather smith apron
    ctx.fillStyle = '#4B3225';
    ctx.beginPath();
    roundedRectPath(ctx, -6.5 * u, -19.5 * u, 14.5 * u, 11.5 * u, 2.5 * u);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(0.9, 1.3 * u);
    ctx.stroke();
    ctx.fillStyle = '#F2BD39';
    ctx.fillRect(-6.5 * u, -14.2 * u, 14.5 * u, 2.6 * u);
    ctx.fillStyle = '#FFF2A6';
    ctx.fillRect(-1 * u, -14.8 * u, 3.8 * u, 3.8 * u);

    // Front crab claw wielding gleaming steel forge hammer!
    ctx.save();
    ctx.translate(11 * u, -17 * u);
    ctx.rotate(hammerSwing);
    ctx.strokeStyle = '#7D5438';
    ctx.lineWidth = Math.max(2.0, 2.9 * u);
    ctx.beginPath();
    ctx.moveTo(0, 2.5 * u);
    ctx.lineTo(10.5 * u, -12.5 * u);
    ctx.stroke();
    // Metallic gradient hammer head
    var hamGrad = ctx.createLinearGradient(5 * u, -19 * u, 16 * u, -11 * u);
    hamGrad.addColorStop(0, '#EDF5FA');
    hamGrad.addColorStop(0.5, '#95AAB8');
    hamGrad.addColorStop(1, '#526573');
    ctx.fillStyle = hamGrad;
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1, 1.5 * u);
    ctx.beginPath();
    roundedRectPath(ctx, 4.5 * u, -19 * u, 12 * u, 7.6 * u, 2.2 * u);
    ctx.fill();
    ctx.stroke();
    // Red claw grip
    ctx.fillStyle = '#E85A3B';
    ctx.beginPath();
    ctx.arc(2 * u, 0, 5.2 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // ---- Big Hermit Crab Head + Striped Glossy Conch Helmet ----
    var headY = -36.8 * u;
    var faceBase = ctx.createRadialGradient(-4 * u, headY - 4 * u, 2 * u, 0, headY, 18 * u);
    faceBase.addColorStop(0, '#FF9675');
    faceBase.addColorStop(1, '#D85336');
    ctx.fillStyle = faceBase;
    ctx.beginPath();
    ctx.ellipse(0, headY, 17.5 * u, 15.2 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.3, 1.85 * u);
    ctx.stroke();

    // Warm peach face oval
    ctx.fillStyle = '#FDE5CE';
    ctx.beginPath();
    ctx.ellipse(2 * u, headY + 2.2 * u, 13.2 * u, 10.6 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    // Multi-layered glossy conch helmet with golden rim & rivets!
    var helmGrad = ctx.createLinearGradient(-15 * u, headY - 26 * u, 15 * u, headY - 8 * u);
    helmGrad.addColorStop(0, '#F5CA93');
    helmGrad.addColorStop(0.5, '#D28E52');
    helmGrad.addColorStop(1, '#8F5226');
    ctx.fillStyle = helmGrad;
    ctx.beginPath();
    ctx.arc(0, headY - 8 * u, 17.8 * u, Math.PI, 2 * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.2, 1.8 * u);
    ctx.stroke();
    // Conch spire tip
    ctx.fillStyle = '#F7D29E';
    ctx.beginPath();
    ctx.moveTo(-6.2 * u, headY - 21.5 * u);
    ctx.lineTo(1 * u, headY - 31 * u);
    ctx.lineTo(8.2 * u, headY - 21.5 * u);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Helmet stripe ridges
    ctx.strokeStyle = 'rgba(94, 48, 18, 0.45)';
    ctx.lineWidth = Math.max(1, 1.5 * u);
    ctx.beginPath();
    ctx.moveTo(-11 * u, headY - 12 * u);
    ctx.quadraticCurveTo(0, headY - 17 * u, 11 * u, headY - 12 * u);
    ctx.stroke();
    // Gold headband with rivets
    ctx.fillStyle = '#F2BD39';
    ctx.fillRect(-17.4 * u, headY - 10.4 * u, 34.8 * u, 3.8 * u);
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(0.9, 1.2 * u);
    ctx.strokeRect(-17.4 * u, headY - 10.4 * u, 34.8 * u, 3.8 * u);
    ctx.fillStyle = '#FFF6C4';
    ctx.beginPath();
    ctx.arc(-9 * u, headY - 8.5 * u, 1.2 * u, 0, Math.PI * 2);
    ctx.arc(1 * u, headY - 8.5 * u, 1.3 * u, 0, Math.PI * 2);
    ctx.arc(11 * u, headY - 8.5 * u, 1.2 * u, 0, Math.PI * 2);
    ctx.fill();

    drawChibiCheeks(ctx, -7.2 * u, 11.4 * u, headY + 5.6 * u, u, 'rgba(248, 112, 92, 0.52)');

    // Fiery passionate amber-orange eyes + bold smith brows!
    drawGemChibiEyes(ctx, -3.5 * u, 7.7 * u, headY + 1.0 * u, u, state, {
      irisTop: '#5E200E',
      irisBot: '#FF9A3C',
      outline: outline,
      radius: 3.1,
      style: 'fierce',
      browColor: '#4A1F12'
    });

    drawChibiMouth(ctx, 2.1 * u, headY + 7.4 * u, u, state, outline, 'grin');
  }

  // ---- Stage 3 (Normal): Polished Chibi Lighthouse Keeper Hakuto (灯台守のハクト) ----
  function drawChibiHakutoBody(ctx, u, state, armRaise, t, reduced) {
    var outline = '#162533';
    var scarfWave = reduced ? 0 : Math.sin(t * 5.2) * 2.2 * u;

    // Polished sea boots
    ctx.fillStyle = '#1E2833';
    ctx.beginPath();
    ctx.ellipse(-6.2 * u, -3.2 * u, 5.8 * u, 3.8 * u, 0, 0, Math.PI * 2);
    ctx.ellipse(6.2 * u, -3.2 * u, 5.8 * u, 3.8 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tailored navy pea-coat body with gold buttons
    var coatGrad = ctx.createRadialGradient(-4 * u, -18 * u, 2 * u, 0, -14 * u, 15 * u);
    coatGrad.addColorStop(0, '#3D6E8F');
    coatGrad.addColorStop(0.65, '#254B66');
    coatGrad.addColorStop(1, '#142D40');
    ctx.fillStyle = coatGrad;
    ctx.beginPath();
    ctx.ellipse(0, -14 * u, 13.8 * u, 11.6 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.2, 1.8 * u);
    ctx.stroke();

    // Brass coat buttons & belt
    ctx.fillStyle = '#F2C144';
    ctx.fillRect(-10.5 * u, -13.5 * u, 21 * u, 2.6 * u);
    ctx.beginPath();
    ctx.arc(-3 * u, -17.5 * u, 1.4 * u, 0, Math.PI * 2);
    ctx.arc(4 * u, -17.5 * u, 1.4 * u, 0, Math.PI * 2);
    ctx.fill();

    // Cozy fluttering ivory knit scarf
    ctx.fillStyle = '#F5EDE0';
    ctx.beginPath();
    ctx.ellipse(0, -22.5 * u, 11 * u, 3.2 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-8 * u, -22.5 * u);
    ctx.lineTo(-16.5 * u, -18.5 * u + scarfWave);
    ctx.lineTo(-13 * u, -14.5 * u + scarfWave);
    ctx.closePath();
    ctx.fill();

    // Glowing brass lighthouse lantern in front hand (casts real warm aura!)
    var lx = 14.5 * u;
    var ly = -16 * u - armRaise * 6 * u;
    var lanGlow = ctx.createRadialGradient(lx, ly, 1 * u, lx, ly, 11 * u);
    lanGlow.addColorStop(0, 'rgba(255, 240, 150, 0.85)');
    lanGlow.addColorStop(0.5, 'rgba(240, 184, 41, 0.28)');
    lanGlow.addColorStop(1, 'rgba(240, 184, 41, 0)');
    ctx.fillStyle = lanGlow;
    ctx.beginPath();
    ctx.arc(lx, ly, 11 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFF5B8';
    ctx.beginPath();
    ctx.arc(lx, ly, 4.1 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6E4C1B';
    ctx.lineWidth = Math.max(1.2, 1.6 * u);
    ctx.stroke();
    ctx.fillStyle = '#B8842E';
    ctx.fillRect(lx - 3.5 * u, ly - 5.2 * u, 7 * u, 2 * u);

    // ---- Big Chibi Head + Fluffy Cloud Beard + Admiral Cap ----
    var headY = -37.2 * u;
    var skinGrad = ctx.createRadialGradient(-4 * u, headY - 4 * u, 2 * u, 0, headY, 17 * u);
    skinGrad.addColorStop(0, '#FBE0C6');
    skinGrad.addColorStop(0.75, '#EBC09D');
    skinGrad.addColorStop(1, '#CC9B78');
    ctx.fillStyle = skinGrad;
    ctx.beginPath();
    ctx.arc(0, headY, 17.0 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.3, 1.85 * u);
    ctx.stroke();

    // Fluffy cloud-like silver-white beard with soft shadow
    var beardGrad = ctx.createLinearGradient(0, headY + 4 * u, 0, headY + 20 * u);
    beardGrad.addColorStop(0, '#FFFFFF');
    beardGrad.addColorStop(1, '#CFD7DE');
    ctx.fillStyle = beardGrad;
    ctx.beginPath();
    ctx.arc(1 * u, headY + 6.5 * u, 14.8 * u, 0.06 * Math.PI, 0.94 * Math.PI);
    ctx.quadraticCurveTo(1 * u, headY + 13 * u, 15.5 * u, headY + 8 * u);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1, 1.4 * u);
    ctx.beginPath();
    ctx.arc(1 * u, headY + 6.5 * u, 14.8 * u, 0.08 * Math.PI, 0.92 * Math.PI);
    ctx.stroke();

    // Distinguished sailor captain cap with glossy visor & golden anchor emblem!
    var capGrad = ctx.createLinearGradient(0, headY - 24 * u, 0, headY - 7 * u);
    capGrad.addColorStop(0, '#2F5C7A');
    capGrad.addColorStop(1, '#18364A');
    ctx.fillStyle = capGrad;
    ctx.beginPath();
    ctx.arc(0, headY - 7.5 * u, 17.8 * u, Math.PI, 2 * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.2, 1.8 * u);
    ctx.stroke();
    // Gold braid band
    ctx.fillStyle = '#F2C144';
    ctx.fillRect(-16.5 * u, headY - 10.2 * u, 33 * u, 2.4 * u);
    // Glossy visor
    ctx.fillStyle = '#102230';
    ctx.beginPath();
    roundedRectPath(ctx, -18.5 * u, headY - 8.6 * u, 39 * u, 4.4 * u, 2 * u);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(-10 * u, headY - 7.8 * u, 18 * u, 1.1 * u);
    // Golden emblem medallion
    ctx.fillStyle = '#FFE078';
    ctx.beginPath();
    ctx.arc(2 * u, headY - 15.8 * u, 3.8 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#805A16';
    ctx.lineWidth = Math.max(0.8, 1.2 * u);
    ctx.stroke();

    drawChibiCheeks(ctx, -8.0 * u, 11.2 * u, headY + 3.6 * u, u, 'rgba(242, 128, 122, 0.45)');

    // Calm dependable sapphire eyes + fluffy white eyebrows!
    drawGemChibiEyes(ctx, -3.8 * u, 7.2 * u, headY + 0.4 * u, u, state, {
      irisTop: '#16385E',
      irisBot: '#68B8F7',
      outline: outline,
      radius: 2.9,
      style: 'gentle',
      whiteBrows: true
    });

    drawChibiMouth(ctx, 1.6 * u, headY + 6.8 * u, u, state, '#5D4B43', 'smile');
  }

  // ---- Stage 4: Polished Chibi Jellyfish Diva Lulu (クラゲ歌姫のルル) ----
  function drawChibiLuluBody(ctx, u, state, armRaise, t, reduced) {
    var outline = '#321E59';
    var sway = reduced ? 0 : Math.sin(t * 5.0) * 3.4 * u;

    // Flowing translucent aurora tentacle ribbons
    var ribColors = ['#9A74F5', '#6FE6F0', '#E08AF5'];
    ctx.lineCap = 'round';
    for (var ri = -1; ri <= 1; ri++) {
      ctx.strokeStyle = ribColors[ri + 1];
      ctx.lineWidth = Math.max(2.2, 3.8 * u);
      ctx.beginPath();
      ctx.moveTo(ri * 6.2 * u, -10 * u);
      ctx.quadraticCurveTo(ri * 8.5 * u + sway * 0.85, -4.5 * u, ri * 6.5 * u - sway, -0.5 * u);
      ctx.stroke();
    }

    // Layered pastel aurora chiffon dress
    var dressGrad = ctx.createLinearGradient(0, -24 * u, 0, -5 * u);
    dressGrad.addColorStop(0, '#D4B0FF');
    dressGrad.addColorStop(0.55, '#9F7EF7');
    dressGrad.addColorStop(1, '#7AF2EC');
    ctx.fillStyle = dressGrad;
    ctx.beginPath();
    ctx.moveTo(-9.5 * u, -22.5 * u);
    ctx.quadraticCurveTo(-15 * u, -10 * u, -12 * u, -5.5 * u);
    ctx.quadraticCurveTo(-6 * u, -3 * u, 0, -5.5 * u);
    ctx.quadraticCurveTo(6 * u, -3 * u, 12 * u, -5.5 * u);
    ctx.quadraticCurveTo(15 * u, -10 * u, 9.5 * u, -22.5 * u);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.1, 1.65 * u);
    ctx.stroke();

    // Glowing pearl collar & gem brooch
    ctx.fillStyle = '#FFF9E0';
    ctx.beginPath();
    ctx.arc(1 * u, -18.5 * u, 3.3 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#9E78F0';
    ctx.lineWidth = Math.max(0.8, 1.1 * u);
    ctx.stroke();

    // Delicate arms + glowing pearl music wand!
    ctx.fillStyle = '#F7F0FF';
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1, 1.4 * u);
    ctx.beginPath();
    ctx.ellipse(-11.2 * u, -16 * u - armRaise * 5 * u, 4.1 * u, 2.8 * u, 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(11.4 * u, -16 * u - armRaise * 6 * u, 4.3 * u, 2.8 * u, -0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Mini pearl chime wand in front hand
    var wx = 15.5 * u;
    var wy = -21 * u - armRaise * 6 * u;
    ctx.strokeStyle = '#F0C869';
    ctx.lineWidth = Math.max(1.2, 1.8 * u);
    ctx.beginPath();
    ctx.moveTo(12 * u, -15 * u - armRaise * 5 * u);
    ctx.lineTo(wx, wy);
    ctx.stroke();
    ctx.fillStyle = '#B4FFF9';
    ctx.beginPath();
    ctx.arc(wx, wy, 3.1 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(wx - 0.8 * u, wy - 0.8 * u, 1.1 * u, 0, Math.PI * 2);
    ctx.fill();

    // ---- Big Porcelain Head + Aurora Translucent Jellyfish Bell Veil ----
    var headY = -36.5 * u;
    var faceGrad = ctx.createRadialGradient(-3 * u, headY - 3 * u, 2 * u, 0, headY + 2 * u, 16 * u);
    faceGrad.addColorStop(0, '#FFFFFF');
    faceGrad.addColorStop(1, '#EFE5FA');
    ctx.fillStyle = faceGrad;
    ctx.beginPath();
    ctx.ellipse(0, headY + 1.2 * u, 16.0 * u, 14.6 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.2, 1.7 * u);
    ctx.stroke();

    // Aurora translucent jellyfish bell umbrella cap
    var bellGrad = ctx.createRadialGradient(-5 * u, headY - 18 * u, 2 * u, 0, headY - 10 * u, 23 * u);
    bellGrad.addColorStop(0, '#F0FFFF');
    bellGrad.addColorStop(0.42, '#C8A2FF');
    bellGrad.addColorStop(0.82, '#8F62E6');
    bellGrad.addColorStop(1, '#6845B8');
    ctx.fillStyle = bellGrad;
    ctx.beginPath();
    ctx.arc(0, headY - 7 * u, 20.6 * u, Math.PI, 2 * Math.PI);
    ctx.quadraticCurveTo(15.5 * u, headY - 1.5 * u, 10.2 * u, headY - 6 * u);
    ctx.quadraticCurveTo(5.1 * u, headY - 0.8 * u, 0, headY - 6 * u);
    ctx.quadraticCurveTo(-5.1 * u, headY - 0.8 * u, -10.2 * u, headY - 6 * u);
    ctx.quadraticCurveTo(-15.5 * u, headY - 1.5 * u, -20.6 * u, headY - 7 * u);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.2, 1.8 * u);
    ctx.stroke();

    // Glossy translucent highlight crescent & floating starlight inside umbrella
    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.beginPath();
    ctx.ellipse(-7 * u, headY - 17 * u, 6.8 * u, 2.8 * u, -0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.beginPath();
    ctx.arc(6.5 * u, headY - 19 * u, 1.9 * u, 0, Math.PI * 2);
    ctx.arc(1.5 * u, headY - 13 * u, 1.4 * u, 0, Math.PI * 2);
    ctx.arc(-11 * u, headY - 12 * u, 1.3 * u, 0, Math.PI * 2);
    ctx.fill();

    // Tiny pearl trim dots along frilled brim
    ctx.fillStyle = '#FFFCE8';
    for (var pi = -2; pi <= 2; pi++) {
      ctx.beginPath();
      ctx.arc(pi * 7.2 * u, headY - 5.2 * u, 1.45 * u, 0, Math.PI * 2);
      ctx.fill();
    }

    // Aqua-pearl ribbon bow on right brim
    ctx.fillStyle = '#7CECE8';
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(0.9, 1.2 * u);
    ctx.beginPath();
    ctx.ellipse(15.5 * u, headY - 12 * u, 4.8 * u, 2.6 * u, 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(12 * u, headY - 15.5 * u, 4.4 * u, 2.5 * u, -0.52, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFF9DC';
    ctx.beginPath();
    ctx.arc(13.6 * u, headY - 13.6 * u, 2.3 * u, 0, Math.PI * 2);
    ctx.fill();

    drawChibiCheeks(ctx, -8.2 * u, 10.2 * u, headY + 6.0 * u, u, 'rgba(255, 134, 178, 0.56)');

    // Idol-sparkle violet-to-cyan gradient eyes with cute lashes!
    drawGemChibiEyes(ctx, -4.4 * u, 6.4 * u, headY + 1.8 * u, u, state, {
      irisTop: '#56299E',
      irisBot: '#7CF7F0',
      outline: outline,
      radius: 3.3,
      style: 'lash'
    });

    drawChibiMouth(ctx, 1.0 * u, headY + 8.0 * u, u, state, outline, 'smile');

    if (state === 'attack' || state === 'win') {
      ctx.fillStyle = '#FFE885';
      ctx.font = 'bold ' + Math.round(12 * u) + 'px sans-serif';
      ctx.fillText('♪', 18 * u, headY - 21 * u - Math.abs(sway));
    }
  }

  // ---- Stage 5 (Hard / Boss): Polished Chibi Storm Bird Garan (嵐鳥のガラン) ----
  function drawChibiGaranBody(ctx, u, state, armRaise, t, reduced) {
    var outline = '#12222E';
    var flap = reduced ? 0 : Math.sin(t * 9.2) * 0.28;
    var scarfWave = reduced ? 0 : Math.sin(t * 8.5) * 3.2 * u;

    // Flowing royal-purple storm scarf tail behind body
    var scarfTail = ctx.createLinearGradient(-8 * u, -24 * u, -24 * u, -14 * u);
    scarfTail.addColorStop(0, '#A862E8');
    scarfTail.addColorStop(1, '#58258F');
    ctx.fillStyle = scarfTail;
    ctx.beginPath();
    ctx.moveTo(-8 * u, -23 * u);
    ctx.quadraticCurveTo(-17 * u, -24 * u + scarfWave * 0.6, -24 * u, -17 * u + scarfWave);
    ctx.lineTo(-19 * u, -11.5 * u + scarfWave);
    ctx.quadraticCurveTo(-13 * u, -17 * u, -7 * u, -19 * u);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1, 1.4 * u);
    ctx.stroke();

    // Golden bird feet
    ctx.fillStyle = '#F2BD39';
    ctx.beginPath();
    ctx.ellipse(-6 * u, -2.8 * u, 5.4 * u, 3.1 * u, 0, 0, Math.PI * 2);
    ctx.ellipse(6 * u, -2.8 * u, 5.4 * u, 3.1 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    // Layered storm-blue feathered torso with white chest tuft
    var bodyGrad = ctx.createRadialGradient(-3 * u, -18 * u, 2 * u, 0, -14 * u, 15 * u);
    bodyGrad.addColorStop(0, '#46748F');
    bodyGrad.addColorStop(0.65, '#2A4D63');
    bodyGrad.addColorStop(1, '#162C3B');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(0, -14 * u, 13.2 * u, 11.2 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.2, 1.8 * u);
    ctx.stroke();

    // Crisp silver-white chest feather chevron
    ctx.fillStyle = '#E8F3F7';
    ctx.beginPath();
    ctx.moveTo(-5.5 * u, -20 * u);
    ctx.lineTo(1.5 * u, -9.5 * u);
    ctx.lineTo(8.5 * u, -20 * u);
    ctx.closePath();
    ctx.fill();

    // Expressive layered wing flapping dynamically
    ctx.save();
    ctx.translate(10 * u, -17 * u);
    ctx.rotate(-0.42 - armRaise * 1.15 + flap);
    var wingGrad = ctx.createLinearGradient(0, -3 * u, 12 * u, 6 * u);
    wingGrad.addColorStop(0, '#5A8FA8');
    wingGrad.addColorStop(1, '#223E52');
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(-2 * u, -2 * u);
    ctx.quadraticCurveTo(10 * u, -4 * u, 13.5 * u, 2 * u);
    ctx.quadraticCurveTo(8 * u, 7 * u, -1 * u, 4 * u);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.1, 1.5 * u);
    ctx.stroke();
    ctx.restore();

    // Purple collar scarf around neck
    ctx.fillStyle = '#9D5AE0';
    ctx.beginPath();
    ctx.ellipse(0, -23 * u, 11.8 * u, 3.8 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1, 1.4 * u);
    ctx.stroke();

    // ---- Big Cool Chibi Storm Bird Head + Swept Silver-Blue Crest ----
    var headY = -37.8 * u;

    // Multi-layered spiky storm crest feathers
    var crestGrad = ctx.createLinearGradient(0, headY - 29 * u, 0, headY - 6 * u);
    crestGrad.addColorStop(0, '#8AD4EC');
    crestGrad.addColorStop(0.5, '#3E6E87');
    crestGrad.addColorStop(1, '#1E3A4D');
    ctx.fillStyle = crestGrad;
    ctx.beginPath();
    ctx.moveTo(-12.5 * u, headY - 7 * u);
    ctx.lineTo(-22 * u, headY - 25 * u);
    ctx.lineTo(-5 * u, headY - 16 * u);
    ctx.lineTo(2 * u, headY - 29 * u);
    ctx.lineTo(10 * u, headY - 15 * u);
    ctx.lineTo(20.5 * u, headY - 22 * u);
    ctx.lineTo(14.5 * u, headY - 5 * u);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.1, 1.6 * u);
    ctx.stroke();

    // Pearl-white shaded owl/falcon head
    var headGrad = ctx.createRadialGradient(-4 * u, headY - 4 * u, 2 * u, 0, headY + 2 * u, 18 * u);
    headGrad.addColorStop(0, '#FFFFFF');
    headGrad.addColorStop(0.72, '#E4EFF5');
    headGrad.addColorStop(1, '#BCCDD6');
    ctx.fillStyle = headGrad;
    ctx.beginPath();
    ctx.arc(0, headY, 16.8 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.3, 1.85 * u);
    ctx.stroke();

    // Cool swept dark storm eye-mask band
    ctx.fillStyle = '#183244';
    ctx.beginPath();
    ctx.moveTo(-16.2 * u, headY - 7.5 * u);
    ctx.lineTo(16.2 * u, headY - 7.5 * u);
    ctx.lineTo(15.5 * u, headY + 1.5 * u);
    ctx.lineTo(0, headY + 3.2 * u);
    ctx.lineTo(-15.5 * u, headY + 1.5 * u);
    ctx.closePath();
    ctx.fill();

    // Sharp golden-amber glowing rival eyes!
    drawGemChibiEyes(ctx, -4.4 * u, 7.6 * u, headY - 2.6 * u, u * 0.94, state, {
      irisTop: '#B55B0A',
      irisBot: '#FFE96B',
      outline: outline,
      onDark: true,
      radius: 3.1,
      style: 'sharp',
      browColor: '#9EDBF2'
    });

    // Glossy golden falcon beak
    var beakGrad = ctx.createLinearGradient(-3 * u, headY + 2 * u, 10 * u, headY + 10 * u);
    beakGrad.addColorStop(0, '#FFE478');
    beakGrad.addColorStop(1, '#D98E16');
    ctx.fillStyle = beakGrad;
    ctx.beginPath();
    ctx.moveTo(-3.2 * u, headY + 2.2 * u);
    ctx.lineTo(11.5 * u, headY + 4.4 * u);
    ctx.lineTo(1.2 * u, headY + 10.8 * u);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.1, 1.5 * u);
    ctx.stroke();

    // Crackling lightning aura on attack!
    if (state === 'attack' && !reduced) {
      ctx.strokeStyle = '#9EFAFF';
      ctx.lineWidth = Math.max(1.4, 2.0 * u);
      ctx.beginPath();
      ctx.moveTo(14 * u, headY - 12 * u);
      ctx.lineTo(19 * u, headY - 6 * u);
      ctx.lineTo(15 * u, headY - 4 * u);
      ctx.lineTo(22 * u, headY + 4 * u);
      ctx.stroke();
    }
  }

  // Draw the live center Puzzle-Fighter-style chibi arena (Supports all 6 characters + stage themes!)
  // optionsOrDiff can be a legacy difficulty string or { p1CharId, p2CharId, theme }
  function drawBattleStage(canvas, match, optionsOrDiff, timeSec) {
    if (!canvas || !match) return;
    var opts = (typeof optionsOrDiff === 'string')
      ? { p1CharId: 'nagi', p2CharId: optionsOrDiff, theme: 'dawn' }
      : (optionsOrDiff || {});
    var p1CharId = opts.p1CharId || 'nagi';
    var p2CharId = opts.p2CharId || 'easy';
    var theme = opts.theme || 'dawn';

    var reduced = prefersReducedMotion();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cssW = canvas.clientWidth || canvas.width || 210;
    var cssH = canvas.clientHeight || canvas.height || 112;
    if (cssW <= 0 || cssH <= 0) return;

    var targetW = Math.round(cssW * dpr);
    var targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    var ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);

    var b0 = match.boards[0];
    var b1 = match.boards[1];
    var anyPinch = Core.isBoardPinch(b0) || Core.isBoardPinch(b1);

    // Theme-specific sky & horizon palette
    var skyGrad = ctx.createLinearGradient(0, 0, 0, cssH);
    if (anyPinch) {
      skyGrad.addColorStop(0, '#4A1826');
      skyGrad.addColorStop(0.68, '#28233C');
      skyGrad.addColorStop(1, '#3D2920');
    } else if (theme === 'forge') {
      skyGrad.addColorStop(0, '#4A2422');
      skyGrad.addColorStop(0.65, '#854534');
      skyGrad.addColorStop(1, '#4C3022');
    } else if (theme === 'lighthouse') {
      skyGrad.addColorStop(0, '#13476A');
      skyGrad.addColorStop(0.68, '#2C7A94');
      skyGrad.addColorStop(1, '#483D32');
    } else if (theme === 'moonlight') {
      skyGrad.addColorStop(0, '#121536');
      skyGrad.addColorStop(0.68, '#2B2B64');
      skyGrad.addColorStop(1, '#2D3048');
    } else if (theme === 'storm') {
      skyGrad.addColorStop(0, '#162331');
      skyGrad.addColorStop(0.65, '#2C3D52');
      skyGrad.addColorStop(1, '#2A2B33');
    } else if (theme === 'online') {
      skyGrad.addColorStop(0, '#102C49');
      skyGrad.addColorStop(0.65, '#1D5C6E');
      skyGrad.addColorStop(1, '#3D372C');
    } else {
      skyGrad.addColorStop(0, '#133C4D');
      skyGrad.addColorStop(0.68, '#1E5462');
      skyGrad.addColorStop(1, '#4C3D2E');
    }
    ctx.fillStyle = skyGrad;
    ctx.beginPath();
    roundedRectPath(ctx, 0, 0, cssW, cssH, 12);
    ctx.fill();

    // Subtle atmospheric accent (moon / embers / lightning / dawn sun)
    var floorY = cssH * 0.78;
    if (!anyPinch) {
      if (theme === 'moonlight') {
        ctx.fillStyle = 'rgba(255, 246, 198, 0.85)';
        ctx.beginPath();
        ctx.arc(cssW * 0.5, cssH * 0.25, Math.min(cssW, cssH) * 0.11, 0, Math.PI * 2);
        ctx.fill();
      } else if (theme === 'dawn' || theme === 'forge') {
        var sunGrad = ctx.createRadialGradient(cssW * 0.5, floorY - 6, 2, cssW * 0.5, floorY - 6, cssW * 0.34);
        sunGrad.addColorStop(0, theme === 'forge' ? 'rgba(255, 160, 82, 0.42)' : 'rgba(255, 226, 148, 0.36)');
        sunGrad.addColorStop(1, 'rgba(255, 180, 90, 0)');
        ctx.fillStyle = sunGrad;
        ctx.fillRect(0, 0, cssW, floorY);
      } else if (theme === 'storm' && !reduced && Math.sin(timeSec * 3.7) > 0.94) {
        ctx.fillStyle = 'rgba(215, 240, 255, 0.24)';
        ctx.fillRect(0, 0, cssW, floorY);
      }
    }

    // Subtle sea horizon shimmer & sandy beach deck floor
    ctx.fillStyle = anyPinch ? 'rgba(232, 90, 79, 0.18)' : 'rgba(111, 211, 206, 0.16)';
    ctx.fillRect(0, floorY - 10, cssW, 10);

    var floorGrad = ctx.createLinearGradient(0, floorY, 0, cssH);
    floorGrad.addColorStop(0, theme === 'moonlight' ? '#7D8AA8' : '#CBB794');
    floorGrad.addColorStop(1, theme === 'moonlight' ? '#49526C' : '#8C7454');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, floorY, cssW, cssH - floorY);

    ctx.strokeStyle = 'rgba(255, 244, 216, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, floorY);
    ctx.lineTo(cssW, floorY);
    ctx.stroke();

    function resolveAnimState(board, isWin, isLose) {
      if (isWin) return 'win';
      if (isLose) return 'lose';
      if (board.damageTimer > 0) return 'damage';
      if (board.attackAnimTimer > 0) return 'attack';
      if (Core.isBoardPinch(board)) return 'pinch';
      return 'idle';
    }

    var p1Win = (match.phase === 'matchOver' && match.matchWinner === 0) ||
                (match.phase === 'roundOver' && match.roundWinner === 0);
    var p1Lose = (match.phase === 'matchOver' && match.matchWinner === 1) ||
                 (match.phase === 'roundOver' && match.roundWinner === 1);

    var s0 = resolveAnimState(b0, p1Win, p1Lose);
    var s1 = resolveAnimState(b1, p1Lose, p1Win);

    var isWideStrip = (cssW / Math.max(1, cssH)) >= 4.0;
    var unit = isWideStrip
      ? Math.min(cssW / 240, cssH / 64)
      : Math.min(cssW / 185, cssH / 84);
    var footY = isWideStrip ? (floorY + 6 * unit) : (floorY + 7 * unit);
    var edgeInset = Math.max(26, cssH * 0.50);
    var p1X = isWideStrip ? edgeInset : (cssW * 0.25);
    var p2X = isWideStrip ? (cssW - edgeInset) : (cssW * 0.75);

    if (b1.incomingAttack > 0) {
      var p12 = 1 - (b1.incomingTimer / CONFIG.ATTACK_WARNING_TICKS);
      drawAttackOrb(ctx, p1X, p2X, footY - 26 * unit, p12, '#6FD3CE', '#FFF5B8', unit);
    }
    if (b0.incomingAttack > 0) {
      var p21 = 1 - (b0.incomingTimer / CONFIG.ATTACK_WARNING_TICKS);
      drawAttackOrb(ctx, p2X, p1X, footY - 26 * unit, p21, '#FF6B5A', '#FFE37A', unit);
    }

    drawChibiFighter(ctx, p1CharId, p1X, footY, unit, 1, {
      state: s0,
      timeSec: timeSec,
      attackTimer: b0.attackAnimTimer,
      damageTimer: b0.damageTimer,
      reduced: reduced
    });

    drawChibiFighter(ctx, p2CharId, p2X, footY, unit, -1, {
      state: s1,
      timeSec: timeSec + 0.4,
      attackTimer: b1.attackAnimTimer,
      damageTimer: b1.damageTimer,
      reduced: reduced
    });

    ctx.strokeStyle = anyPinch ? 'rgba(232, 90, 79, 0.75)' : 'rgba(233, 220, 195, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    roundedRectPath(ctx, 0.75, 0.75, cssW - 1.5, cssH - 1.5, 11);
    ctx.stroke();

    ctx.restore();
  }

  // Grand Story Ending Stage: Dawn Beach Finale with all 6 Chibi Characters celebrating!
  function drawEndingStage(canvas, timeSec) {
    if (!canvas) return;
    var reduced = prefersReducedMotion();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cssW = canvas.clientWidth || canvas.width || 480;
    var cssH = canvas.clientHeight || canvas.height || 220;
    if (cssW <= 0 || cssH <= 0) return;

    var targetW = Math.round(cssW * dpr);
    var targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    var ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);

    // Golden sunrise sky
    var sky = ctx.createLinearGradient(0, 0, 0, cssH);
    sky.addColorStop(0, '#1B3A5C');
    sky.addColorStop(0.45, '#E38458');
    sky.addColorStop(0.76, '#FAD58A');
    sky.addColorStop(1, '#D8BC8E');
    ctx.fillStyle = sky;
    ctx.beginPath();
    roundedRectPath(ctx, 0, 0, cssW, cssH, 16);
    ctx.fill();

    var horizonY = cssH * 0.66;
    // Radiant legendary Shiodama sunrise orb hovering over the horizon
    var orbY = horizonY - cssH * 0.24 + (reduced ? 0 : Math.sin(timeSec * 2.2) * 5);
    var orbGrad = ctx.createRadialGradient(cssW * 0.5, orbY, 4, cssW * 0.5, orbY, cssH * 0.34);
    orbGrad.addColorStop(0, 'rgba(255, 255, 240, 0.96)');
    orbGrad.addColorStop(0.32, 'rgba(130, 245, 236, 0.65)');
    orbGrad.addColorStop(0.65, 'rgba(255, 224, 128, 0.25)');
    orbGrad.addColorStop(1, 'rgba(255, 200, 120, 0)');
    ctx.fillStyle = orbGrad;
    ctx.beginPath();
    ctx.arc(cssW * 0.5, orbY, cssH * 0.34, 0, Math.PI * 2);
    ctx.fill();

    // Sparkling ocean strip
    var sea = ctx.createLinearGradient(0, horizonY, 0, horizonY + cssH * 0.14);
    sea.addColorStop(0, '#3D9EB3');
    sea.addColorStop(1, '#6FD3CE');
    ctx.fillStyle = sea;
    ctx.fillRect(0, horizonY, cssW, cssH * 0.14);

    // Warm sandy beach
    var beachY = horizonY + cssH * 0.11;
    var sand = ctx.createLinearGradient(0, beachY, 0, cssH);
    sand.addColorStop(0, '#F0DEC0');
    sand.addColorStop(1, '#C4A272');
    ctx.fillStyle = sand;
    ctx.fillRect(0, beachY, cssW, cssH - beachY);

    // Floating celebratory gem confetti sparkles
    if (!reduced) {
      var confettiColors = ['#FF8F7D', '#7CECE8', '#FFE47A', '#C89BFF', '#7FF2BA', '#FFFFFF'];
      for (var ci = 0; ci < 26; ci++) {
        var cx = ((ci * 53.7 + Math.sin(timeSec * 1.4 + ci) * 18) % cssW + cssW) % cssW;
        var cy = (((timeSec * (22 + (ci % 4) * 9) + ci * 27) % (cssH * 0.85)));
        var sz = 2.5 + (ci % 3) * 1.3;
        ctx.fillStyle = confettiColors[ci % confettiColors.length];
        ctx.globalAlpha = 0.82;
        drawStar(ctx, cx, cy, sz, confettiColors[ci % confettiColors.length]);
      }
      ctx.globalAlpha = 1;
    }

    // All 6 Chibi Characters lined up celebrating together!
    var cast = ['easy', 'goro', 'nagi', 'normal', 'lulu', 'hard'];
    var unit = Math.min(cssW / 320, cssH / 118);
    var footY = cssH * 0.90;
    for (var i = 0; i < cast.length; i++) {
      var fx = cssW * (0.11 + i * 0.156);
      var isNagi = cast[i] === 'nagi';
      var facing = i < 3 ? 1 : -1;
      drawChibiFighter(ctx, cast[i], fx, isNagi ? footY + 4 * unit : footY, isNagi ? unit * 1.12 : unit * 0.95, facing, {
        state: 'win',
        timeSec: timeSec + i * 0.42,
        reduced: reduced
      });
    }

    ctx.strokeStyle = 'rgba(255, 244, 216, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    roundedRectPath(ctx, 1, 1, cssW - 2, cssH - 2, 15);
    ctx.stroke();
    ctx.restore();
  }

  // Online Lobby waiting showcase (calms wait time per UX Law: Doherty/Peak-End)
  function drawLobbyStage(canvas, charId, timeSec, matched) {
    if (!canvas) return;
    var reduced = prefersReducedMotion();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cssW = canvas.clientWidth || canvas.width || 300;
    var cssH = canvas.clientHeight || canvas.height || 120;
    if (cssW <= 0 || cssH <= 0) return;

    var targetW = Math.round(cssW * dpr);
    var targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    var ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);

    var sky = ctx.createLinearGradient(0, 0, 0, cssH);
    sky.addColorStop(0, '#102D44');
    sky.addColorStop(0.7, '#1B5A6B');
    sky.addColorStop(1, '#4C3D2E');
    ctx.fillStyle = sky;
    ctx.beginPath();
    roundedRectPath(ctx, 0, 0, cssW, cssH, 14);
    ctx.fill();

    // Animated radar wave ripples searching for opponent
    var floorY = cssH * 0.78;
    if (!reduced) {
      for (var w = 0; w < 3; w++) {
        var wp = ((timeSec * 0.55 + w / 3) % 1);
        ctx.strokeStyle = 'rgba(111, 211, 206, ' + ((1 - wp) * 0.45).toFixed(2) + ')';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cssW * 0.5, cssH * 0.46, 14 + wp * cssW * 0.36, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.fillStyle = '#C9B38C';
    ctx.fillRect(0, floorY, cssW, cssH - floorY);

    var unit = Math.min(cssW / 210, cssH / 86);
    drawChibiFighter(ctx, charId || 'nagi', cssW * 0.5, floorY + 7 * unit, unit, 1, {
      state: matched ? 'win' : 'idle',
      timeSec: timeSec,
      reduced: reduced
    });

    ctx.strokeStyle = 'rgba(111, 211, 206, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    roundedRectPath(ctx, 0.75, 0.75, cssW - 1.5, cssH - 1.5, 13);
    ctx.stroke();
    ctx.restore();
  }

  function drawAttackOrb(ctx, fromX, toX, baseY, progress, color, coreColor, u) {
    var clamped = Math.max(0.05, Math.min(0.95, progress));
    var x = fromX + (toX - fromX) * clamped;
    var arcY = baseY - Math.sin(clamped * Math.PI) * 18 * u;

    ctx.save();
    var grad = ctx.createRadialGradient(x, arcY, 1 * u, x, arcY, 11 * u);
    grad.addColorStop(0, coreColor);
    grad.addColorStop(0.45, color);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, arcY, 11 * u, 0, Math.PI * 2);
    ctx.fill();

    // Crisp diamond core
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(x, arcY - 4.5 * u);
    ctx.lineTo(x + 4.5 * u, arcY);
    ctx.lineTo(x, arcY + 4.5 * u);
    ctx.lineTo(x - 4.5 * u, arcY);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Draw standalone chibi character showcase portrait (Title, Select, Result screens)
  function drawCharacterBust(canvas, charId, expression, timeSec) {
    if (!canvas) return;
    expression = expression || 'normal';
    var state = expression === 'normal' ? 'idle' : expression;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cssW = canvas.clientWidth || canvas.width || 84;
    var cssH = canvas.clientHeight || canvas.height || 84;
    var targetW = Math.round(cssW * dpr);
    var targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    var ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssW, cssH);

    // Circular medallion background
    var bgColor = '#163B48';
    if (state === 'win') bgColor = '#1D5246';
    if (state === 'lose') bgColor = '#1B252E';
    if (state === 'damage') bgColor = '#4B2228';

    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.arc(cssW * 0.5, cssH * 0.5, Math.min(cssW, cssH) * 0.47, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = state === 'win' ? '#F0B829' : PAL.sand;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cssW * 0.5, cssH * 0.5, Math.min(cssW, cssH) * 0.45, 0, Math.PI * 2);
    ctx.clip();

    var unit = Math.min(cssW, cssH) / 76;
    drawChibiFighter(ctx, charId, cssW * 0.5, cssH * 0.87, unit, 1, {
      state: state,
      timeSec: timeSec || 0,
      reduced: prefersReducedMotion()
    });

    ctx.restore();
    ctx.restore();
  }

  function drawGlassSwatch(canvas, typeIdx) {
    if (!canvas) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = canvas.clientWidth || 36;
    var h = canvas.clientHeight || 36;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    var ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    drawGlassPiece(ctx, 0, 0, Math.min(w, h), typeIdx, {});
    ctx.restore();
  }

  root.SHIO = root.SHIO || {};
  root.SHIO.Render = {
    drawBoard: drawBoard,
    ingestBoardEvents: ingestBoardEvents,
    drawGlassPiece: drawGlassPiece,
    drawBattleStage: drawBattleStage,
    drawEndingStage: drawEndingStage,
    drawLobbyStage: drawLobbyStage,
    drawCharacterBust: drawCharacterBust,
    drawGlassSwatch: drawGlassSwatch
  };
})(window);
