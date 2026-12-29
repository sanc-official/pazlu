(function (root) {
  'use strict';

  var CONFIG = root.SHIO.CONFIG;
  var Core = root.SHIO.Core;

  var ROWS = CONFIG.ROWS;
  var COLS = CONFIG.COLS;
  var PAL = CONFIG.PALETTE;
  var GLASS = CONFIG.GLASS_TYPES;

  // Lightweight per-canvas visual FX state (shatter crystal shards + chain callouts)
  var fxMap = new WeakMap();

  function getFx(canvas) {
    var fx = fxMap.get(canvas);
    if (!fx) {
      fx = { particles: [], popups: [], tickSeen: -1 };
      fxMap.set(canvas, fx);
    }
    return fx;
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

  // Build outer + inner facet polygon points for each distinct jewel-stone cut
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
      // 貝: Octagonal Ruby Cut (wide corner chamfers)
      var ch = w * 0.24;
      return [
        [x0 + ch, y0], [x1 - ch, y0],
        [x1, y0 + ch], [x1, y1 - ch],
        [x1 - ch, y1], [x0 + ch, y1],
        [x0, y1 - ch], [x0, y0 + ch]
      ];
    }
    if (typeIdx === 1) {
      // 錨: Heavy Square Sapphire Prism Cut (sharp compact corners)
      var ch1 = w * 0.1;
      return [
        [x0 + ch1, y0], [x1 - ch1, y0],
        [x1, y0 + ch1], [x1, y1 - ch1],
        [x1 - ch1, y1], [x0 + ch1, y1],
        [x0, y1 - ch1], [x0, y0 + ch1]
      ];
    }
    if (typeIdx === 2) {
      // 魚: Emerald Marquise-Hex Cut (pointed left/right sides)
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
      // 月: Cushion Round Topaz Cut (12-gon rounded jewel)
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
      // 鈴: Amethyst Bell-Shield Cut (narrow crown, wide faceted base)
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
    // 波 (typeIdx === 5): Diamond Prism Cut (4-point chamfered star-diamond)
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

  // Draw one faceted arcade gemstone block with beveled facets, specular shine,
  // and distinct carved emblem (unmistakable in both color and grayscale).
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

    // Drop shadow inside recessed well socket
    ctx.fillStyle = 'rgba(4, 10, 16, 0.45)';
    ctx.save();
    ctx.translate(0, Math.max(1, size * 0.04));
    tracePoly(ctx, outer);
    ctx.fill();
    ctx.restore();

    // Base mineral fill
    tracePoly(ctx, outer);
    ctx.fillStyle = opts.seaweed ? '#2B3B38' : g.mid;
    ctx.fill();

    // Draw individual beveled trapezoid facets around the stone perimeter
    var n = outer.length;
    for (var i = 0; i < n; i++) {
      var j = (i + 1) % n;
      var mx = (outer[i][0] + outer[j][0]) * 0.5 - cx;
      var my = (outer[i][1] + outer[j][1]) * 0.5 - cy;
      // Dot with top-left light vector (-0.65, -0.76)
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

      // Thin crisp facet edge highlight
      ctx.strokeStyle = opts.seaweed
        ? 'rgba(12, 22, 20, 0.45)'
        : (lightDot > 0.2 ? 'rgba(255, 255, 255, 0.35)' : 'rgba(8, 16, 26, 0.28)');
      ctx.lineWidth = Math.max(0.6, size * 0.02);
      ctx.stroke();
    }

    // Center crystal crown (table) with deep-top / luminous-bottom jewel refraction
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

    // Inner table crisp rim
    ctx.strokeStyle = opts.seaweed ? 'rgba(90, 193, 123, 0.35)' : 'rgba(255, 255, 255, 0.52)';
    ctx.lineWidth = Math.max(0.8, size * 0.025);
    ctx.stroke();

    // Crisp outer stone bezel outline
    tracePoly(ctx, outer);
    ctx.lineWidth = Math.max(1.2, size * 0.048);
    ctx.strokeStyle = opts.flashing
      ? '#FFFFFF'
      : (opts.seaweed ? '#11211B' : 'rgba(10, 18, 28, 0.85)');
    ctx.stroke();

    // Top-left glossy gem specular highlight slash (arcade stone sparkle!)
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

    // Bold high-contrast carved emblem inside stone table (ensures 6-way grayscale clarity)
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
      // 貝: 3 radiant fan ribs + curved top arc
      strokeCrest(function () {
        ctx.moveTo(cx, cy + mr * 0.72);
        ctx.lineTo(cx, cy - mr * 0.72);
        ctx.moveTo(cx - mr * 0.12, cy + mr * 0.66);
        ctx.lineTo(cx - mr * 0.65, cy - mr * 0.42);
        ctx.moveTo(cx + mr * 0.12, cy + mr * 0.66);
        ctx.lineTo(cx + mr * 0.65, cy - mr * 0.42);
      });
    } else if (typeIdx === 1) {
      // 錨: anchor shaft, crossbar, bottom fluke
      strokeCrest(function () {
        ctx.moveTo(cx, cy - mr * 0.66);
        ctx.lineTo(cx, cy + mr * 0.66);
        ctx.moveTo(cx - mr * 0.48, cy - mr * 0.25);
        ctx.lineTo(cx + mr * 0.48, cy - mr * 0.25);
        ctx.moveTo(cx - mr * 0.58, cy + mr * 0.26);
        ctx.quadraticCurveTo(cx, cy + mr * 0.92, cx + mr * 0.58, cy + mr * 0.26);
      });
    } else if (typeIdx === 2) {
      // 魚: double fish-scale arcs + eye dot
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
      // 月: bold crescent moon silhouette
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
      // 鈴: bell dome arc + double horizontal stripes + clapper dot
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
      // 波: crisp dark-indigo double wave crest
      strokeCrest(function () {
        ctx.moveTo(cx - mr * 0.74, cy - mr * 0.14);
        ctx.bezierCurveTo(cx - mr * 0.25, cy - mr * 0.68, cx + mr * 0.22, cy + mr * 0.34, cx + mr * 0.74, cy - mr * 0.22);
        ctx.moveTo(cx - mr * 0.74, cy + mr * 0.32);
        ctx.bezierCurveTo(cx - mr * 0.25, cy - mr * 0.22, cx + mr * 0.22, cy + mr * 0.8, cx + mr * 0.74, cy + mr * 0.24);
      });
    }

    // Bright corner twinkle glint on clean stones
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

    // Matching/clearing brilliant pulse flash
    if (opts.flashing) {
      tracePoly(ctx, outer);
      ctx.fillStyle = 'rgba(255, 255, 245, ' + (opts.flashAlpha !== undefined ? opts.flashAlpha : 0.52) + ')';
      ctx.fill();
    }

    // Seaweed-bound sealed stone straps (海藻)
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

      // Diagonal lock band
      ctx.strokeStyle = '#256940';
      ctx.lineWidth = Math.max(1.8, size * 0.085);
      ctx.beginPath();
      ctx.moveTo(x + size * 0.22, y + pad + 1);
      ctx.lineTo(x + size * 0.78, y + size - pad - 1);
      ctx.stroke();
    }

    ctx.restore();
  }

  function updateFxFromBoard(fx, board, originX, originY, cellSize, risePx, reduced) {
    if (fx.tickSeen !== board.elapsedTicks) {
      fx.tickSeen = board.elapsedTicks;
      var events = board.lastEvents || [];
      for (var i = 0; i < events.length; i++) {
        var ev = events[i];
        if (!reduced && ev.type === 'pop') {
          var g = GLASS[ev.typeId] || GLASS[0];
          var px = originX + (ev.c + 0.5) * cellSize;
          var py = originY + (ev.r + 0.5) * cellSize - risePx;
          // Spawn 7 faceted crystal shards
          for (var p = 0; p < 7; p++) {
            var ang = (p / 7) * Math.PI * 2 + (ev.index * 0.6);
            var spd = (1.4 + (p % 3) * 0.9) * (cellSize / 36);
            fx.particles.push({
              x: px,
              y: py,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd - 1.2,
              size: Math.max(2.5, cellSize * (0.12 + (p % 2) * 0.05)),
              color: p % 2 === 0 ? g.light : g.color,
              life: 22,
              maxLife: 22,
              rot: ang
            });
          }
        } else if (!reduced && ev.type === 'seaweedUnwrap') {
          var sx = originX + (ev.c + 0.5) * cellSize;
          var sy = originY + (ev.r + 0.5) * cellSize - risePx;
          for (var k = 0; k < 5; k++) {
            var a2 = (k / 5) * Math.PI * 2;
            fx.particles.push({
              x: sx,
              y: sy,
              vx: Math.cos(a2) * 1.6,
              vy: Math.sin(a2) * 1.4 - 0.8,
              size: Math.max(2.5, cellSize * 0.11),
              color: '#58C479',
              life: 18,
              maxLife: 18,
              rot: a2
            });
          }
        } else if (ev.type === 'match' && (ev.chain >= 2 || ev.count >= 4)) {
          var label = ev.chain >= 2 ? (ev.chain + '連鎖!!') : (ev.count + '個同時!');
          fx.popups.push({
            text: label,
            x: originX + cellSize * COLS * 0.5,
            y: originY + cellSize * 3.5,
            color: ev.chain >= 2 ? '#FFE37A' : '#8CF4EC',
            life: 44,
            maxLife: 44
          });
        } else if (ev.type === 'tideFlipStart') {
          fx.popups.push({
            text: '↑ 潮返し!',
            x: originX + cellSize * COLS * 0.5,
            y: originY + cellSize * 5.2,
            color: '#6FD3CE',
            life: 48,
            maxLife: 48
          });
        }
      }
    }

    // Step particles & popups
    var nextP = [];
    for (var pi = 0; pi < fx.particles.length; pi++) {
      var pt = fx.particles[pi];
      pt.x += pt.vx;
      pt.y += pt.vy;
      pt.vy += 0.16;
      pt.rot += 0.15;
      pt.life--;
      if (pt.life > 0) nextP.push(pt);
    }
    fx.particles = nextP;

    var nextPop = [];
    for (var qi = 0; qi < fx.popups.length; qi++) {
      var pop = fx.popups[qi];
      pop.y -= 0.45;
      pop.life--;
      if (pop.life > 0) nextPop.push(pop);
    }
    fx.popups = nextPop;
  }

  // Draw full arcade stone board onto a canvas element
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

    var borderPad = isCompact ? 4 : 7;
    var innerW = cssW - borderPad * 2;
    var innerH = cssH - borderPad * 2;
    var cellSize = Math.min(innerW / COLS, innerH / (ROWS + 1));
    var boardW = cellSize * COLS;
    var boardH = cellSize * ROWS;
    var nextRowH = cellSize;
    var originX = (cssW - boardW) * 0.5;
    var originY = (cssH - (boardH + nextRowH)) * 0.5;

    var shakeX = 0;
    if (!reduced && board.swellShakeTimer > 0) {
      shakeX = Math.sin(board.swellShakeTimer * 1.5) * (isCompact ? 2 : 4.5);
    }

    ctx.clearRect(0, 0, cssW, cssH);

    // Chiseled stone + bronze arcade outer frame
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

    // Recessed stone well background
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

    // Subtle carved stone cell sockets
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

    // Subtle stone grid lines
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

    // Danger ceiling row glow
    if (board.tideTimer === 0 && (board.dangerTimer > 0 || Core.isBoardPinch(board))) {
      var dangerRatio = board.dangerTimer > 0
        ? (0.28 + 0.36 * (board.dangerTimer / CONFIG.DANGER_GRACE_TICKS))
        : 0.14;
      ctx.fillStyle = 'rgba(232, 74, 62, ' + dangerRatio.toFixed(2) + ')';
      ctx.fillRect(originX + shakeX, originY, boardW, cellSize);
    }

    // Clip to playfield + nextRow
    ctx.save();
    ctx.beginPath();
    ctx.rect(originX + shakeX, originY, boardW, boardH + nextRowH);
    ctx.clip();

    var risePx = (board.tideTimer === 0 && board.dangerTimer === 0)
      ? board.riseProgress * cellSize
      : 0;

    // Draw stones on 7x12 grid
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var cell = board.grid[r][c];
        if (!cell) continue;

        var px = originX + shakeX + c * cellSize;
        var py = originY + r * cellSize - risePx;

        if (cell.state === 'swapping' && cell.swapDir !== 0) {
          var progress = 1 - (cell.timer / CONFIG.SWAP_TICKS);
          px += cell.swapDir * progress * cellSize;
        }

        var flashing = cell.state === 'matching' || cell.state === 'clearing';
        var flashAlpha = 0.5;
        if (cell.state === 'matching') {
          flashAlpha = 0.25 + 0.5 * Math.abs(Math.sin(cell.timer * 0.5));
        }

        drawGlassPiece(ctx, px, py, cellSize, cell.type, {
          seaweed: cell.seaweed,
          flashing: flashing,
          flashAlpha: flashAlpha,
          popped: cell.popped
        });
      }
    }

    // Dimmed nextRow stone bed at bottom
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

    // Chiseled stone threshold bar above nextRow
    ctx.strokeStyle = 'rgba(233, 220, 195, 0.48)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(originX + shakeX, originY + boardH);
    ctx.lineTo(originX + shakeX + boardW, originY + boardH);
    ctx.stroke();

    // Tide-flip water surface sweep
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

    // Active tide-flip timer badge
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

    // Update & render crystal shard particles & floating callouts
    var fx = getFx(canvas);
    updateFxFromBoard(fx, board, originX + shakeX, originY, cellSize, risePx, reduced);
    for (var fi = 0; fi < fx.particles.length; fi++) {
      var pt = fx.particles[fi];
      ctx.save();
      ctx.globalAlpha = pt.life / pt.maxLife;
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.rot);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.moveTo(0, -pt.size);
      ctx.lineTo(pt.size * 0.65, 0);
      ctx.lineTo(0, pt.size);
      ctx.lineTo(-pt.size * 0.65, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Crisp arcade golden-white 2-cell cursor
    if (showCursor && !board.lost) {
      var curX = originX + shakeX + board.cursorX * cellSize;
      var curY = originY + board.cursorY * cellSize - risePx;
      var curW = cellSize * 2;
      var curH = cellSize;

      // Dark halo for contrast on white Diamond stones
      ctx.strokeStyle = 'rgba(8, 16, 24, 0.85)';
      ctx.lineWidth = isCompact ? 3.5 : 5;
      ctx.strokeRect(curX + 1.5, curY + 1.5, curW - 3, curH - 3);

      // Bright arcade gold-ivory cursor frame
      ctx.strokeStyle = '#FFF5C2';
      ctx.lineWidth = isCompact ? 2 : 3;
      ctx.strokeRect(curX + 1.5, curY + 1.5, curW - 3, curH - 3);

      // Center swap indicator notch
      if (!isCompact) {
        var midX = curX + cellSize;
        ctx.fillStyle = '#FFE37A';
        ctx.fillRect(midX - 2, curY - 1, 4, 5);
        ctx.fillRect(midX - 2, curY + curH - 4, 4, 5);
      }
    }

    // Floating chain / combo callouts
    if (!isCompact) {
      for (var ci = 0; ci < fx.popups.length; ci++) {
        var pop = fx.popups[ci];
        ctx.save();
        ctx.globalAlpha = Math.min(1, (pop.life / pop.maxLife) * 1.4);
        ctx.font = '900 18px "Hiragino Sans", "Noto Sans JP", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(8, 18, 26, 0.9)';
        ctx.strokeText(pop.text, pop.x, pop.y);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
      }
    }

    ctx.restore(); // end clip

    // Danger grace countdown along top rim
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

  // Draw character bust portrait in Canvas 2D with 5 expressions
  function drawCharacterBust(canvas, charId, expression) {
    if (!canvas) return;
    expression = expression || 'normal';
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cssW = canvas.clientWidth || canvas.width || 80;
    var cssH = canvas.clientHeight || canvas.height || 80;
    var targetW = Math.round(cssW * dpr);
    var targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    var ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);

    var w = cssW;
    var h = cssH;
    var cx = w * 0.5;
    var cy = h * 0.54;
    var u = Math.min(w, h) * 0.01;

    ctx.clearRect(0, 0, w, h);
    var bgColor = '#183C47';
    if (expression === 'attack') bgColor = '#464126';
    if (expression === 'pinch') bgColor = '#542428';
    if (expression === 'win') bgColor = '#1F5447';
    if (expression === 'lose') bgColor = '#1C262E';

    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.arc(cx, h * 0.5, Math.min(w, h) * 0.47, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = expression === 'pinch' ? PAL.danger
      : (expression === 'attack' ? '#F0B829' : PAL.sand);
    ctx.lineWidth = Math.max(1.8, 2.6 * u);
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, h * 0.5, Math.min(w, h) * 0.45, 0, Math.PI * 2);
    ctx.clip();

    if (charId === 'nagi') {
      ctx.fillStyle = '#294E61';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 34 * u, 28 * u, 22 * u, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22B37D';
      ctx.beginPath();
      ctx.arc(cx, cy + 24 * u, 4.8 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#26323B';
      ctx.beginPath();
      ctx.arc(cx, cy - 5 * u, 22 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F2D6BE';
      ctx.beginPath();
      ctx.arc(cx, cy - 2 * u, 18 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PAL.sand;
      ctx.beginPath();
      ctx.arc(cx, cy - 9 * u, 19 * u, Math.PI, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = '#E85D4A';
      ctx.fillRect(cx - 19 * u, cy - 11 * u, 38 * u, 3.5 * u);
      drawFaceFeatures(ctx, cx, cy - 1 * u, u, expression, '#1E2C33');
    } else if (charId === 'easy') {
      ctx.strokeStyle = '#E85D4A';
      ctx.lineWidth = 4.5 * u;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 10 * u, cy - 14 * u);
      ctx.quadraticCurveTo(cx - 16 * u, cy - 28 * u, cx - 12 * u, cy - 32 * u);
      ctx.moveTo(cx + 10 * u, cy - 14 * u);
      ctx.quadraticCurveTo(cx + 16 * u, cy - 28 * u, cx + 12 * u, cy - 32 * u);
      ctx.stroke();
      ctx.fillStyle = '#6BC4B5';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 12 * u, 28 * u, 28 * u, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#E9DCC3';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 6 * u, 20 * u, 17 * u, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#E85D4A';
      ctx.beginPath();
      ctx.arc(cx - 18 * u, cy + 18 * u, 3.5 * u, 0, Math.PI * 2);
      ctx.arc(cx + 18 * u, cy + 18 * u, 3.5 * u, 0, Math.PI * 2);
      ctx.fill();
      drawFaceFeatures(ctx, cx, cy + 3 * u, u, expression, '#1A3B40');
    } else if (charId === 'normal') {
      ctx.fillStyle = '#2B4A5E';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 34 * u, 30 * u, 22 * u, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#E9DCC3';
      ctx.fillRect(cx - 14 * u, cy + 22 * u, 28 * u, 4 * u);
      ctx.fillStyle = '#EAC7A9';
      ctx.beginPath();
      ctx.arc(cx, cy - 1 * u, 18 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#D7D5CE';
      ctx.beginPath();
      ctx.arc(cx, cy + 6 * u, 17 * u, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.fill();
      ctx.fillStyle = '#1E3C4C';
      ctx.beginPath();
      ctx.arc(cx, cy - 10 * u, 19 * u, Math.PI, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = '#132833';
      ctx.fillRect(cx - 22 * u, cy - 12 * u, 44 * u, 4.5 * u);
      ctx.fillStyle = '#F0B829';
      ctx.beginPath();
      ctx.arc(cx, cy - 19 * u, 3.5 * u, 0, Math.PI * 2);
      ctx.fill();
      drawFaceFeatures(ctx, cx, cy - 2 * u, u, expression, '#1A2730');
    } else {
      ctx.fillStyle = '#2D4858';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 34 * u, 30 * u, 23 * u, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9352CA';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 20 * u, 22 * u, 7 * u, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#385C70';
      ctx.beginPath();
      ctx.moveTo(cx - 14 * u, cy - 12 * u);
      ctx.lineTo(cx - 24 * u, cy - 32 * u);
      ctx.lineTo(cx - 4 * u, cy - 19 * u);
      ctx.lineTo(cx + 2 * u, cy - 34 * u);
      ctx.lineTo(cx + 12 * u, cy - 17 * u);
      ctx.lineTo(cx + 24 * u, cy - 26 * u);
      ctx.lineTo(cx + 16 * u, cy - 8 * u);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#DCE9EE';
      ctx.beginPath();
      ctx.arc(cx, cy - 1 * u, 18 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#233F4F';
      ctx.fillRect(cx - 18 * u, cy - 9 * u, 36 * u, 9 * u);
      drawFaceFeatures(ctx, cx, cy - 4 * u, u, expression, '#F6F0E2', true);
      ctx.fillStyle = '#F0B829';
      ctx.beginPath();
      ctx.moveTo(cx - 7 * u, cy + 3 * u);
      ctx.lineTo(cx + 7 * u, cy + 3 * u);
      ctx.lineTo(cx, cy + 14 * u);
      ctx.closePath();
      ctx.fill();
    }

    if (expression === 'pinch') {
      ctx.fillStyle = '#6FD3CE';
      ctx.beginPath();
      ctx.moveTo(cx + 22 * u, cy - 16 * u);
      ctx.quadraticCurveTo(cx + 26 * u, cy - 8 * u, cx + 22 * u, cy - 6 * u);
      ctx.quadraticCurveTo(cx + 18 * u, cy - 8 * u, cx + 22 * u, cy - 16 * u);
      ctx.fill();
    } else if (expression === 'win') {
      ctx.strokeStyle = '#F0B829';
      ctx.lineWidth = 2 * u;
      ctx.beginPath();
      ctx.moveTo(cx - 24 * u, cy - 22 * u);
      ctx.lineTo(cx - 18 * u, cy - 22 * u);
      ctx.moveTo(cx - 21 * u, cy - 25 * u);
      ctx.lineTo(cx - 21 * u, cy - 19 * u);
      ctx.stroke();
    }

    ctx.restore();
    ctx.restore();
  }

  function drawFaceFeatures(ctx, cx, cy, u, expression, color, skipMouth) {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(1.4, 2.2 * u);
    ctx.lineCap = 'round';

    var ex = 7 * u;
    var ey = cy - 1 * u;

    if (expression === 'win') {
      ctx.beginPath();
      ctx.arc(cx - ex, ey + 1 * u, 3.2 * u, Math.PI, 2 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + ex, ey + 1 * u, 3.2 * u, Math.PI, 2 * Math.PI);
      ctx.stroke();
    } else if (expression === 'lose') {
      ctx.beginPath();
      ctx.moveTo(cx - ex - 3 * u, ey - 1 * u);
      ctx.lineTo(cx - ex + 3 * u, ey + 2 * u);
      ctx.moveTo(cx + ex + 3 * u, ey - 1 * u);
      ctx.lineTo(cx + ex - 3 * u, ey + 2 * u);
      ctx.stroke();
    } else if (expression === 'pinch') {
      ctx.beginPath();
      ctx.arc(cx - ex, ey, 3.4 * u, 0, Math.PI * 2);
      ctx.arc(cx + ex, ey, 3.4 * u, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx - ex, ey, 1.3 * u, 0, Math.PI * 2);
      ctx.arc(cx + ex, ey, 1.3 * u, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(cx - ex, ey, 2.5 * u, 0, Math.PI * 2);
      ctx.arc(cx + ex, ey, 2.5 * u, 0, Math.PI * 2);
      ctx.fill();
      if (expression === 'attack') {
        ctx.beginPath();
        ctx.moveTo(cx - ex - 4 * u, ey - 6 * u);
        ctx.lineTo(cx - ex + 3 * u, ey - 3.5 * u);
        ctx.moveTo(cx + ex + 4 * u, ey - 6 * u);
        ctx.lineTo(cx + ex - 3 * u, ey - 3.5 * u);
        ctx.stroke();
      }
    }

    if (skipMouth) return;

    var my = cy + 8 * u;
    ctx.beginPath();
    if (expression === 'win') {
      ctx.arc(cx, my - 1 * u, 4.5 * u, 0.1 * Math.PI, 0.9 * Math.PI);
    } else if (expression === 'attack') {
      ctx.moveTo(cx - 4.5 * u, my + 1 * u);
      ctx.quadraticCurveTo(cx, my - 3 * u, cx + 4.5 * u, my + 1 * u);
    } else if (expression === 'pinch') {
      ctx.arc(cx, my + 2 * u, 3 * u, 0, Math.PI * 2);
    } else if (expression === 'lose') {
      ctx.arc(cx, my + 4 * u, 4 * u, 1.15 * Math.PI, 1.85 * Math.PI);
    } else {
      ctx.arc(cx, my - 1 * u, 3.5 * u, 0.2 * Math.PI, 0.8 * Math.PI);
    }
    ctx.stroke();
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
    drawGlassPiece: drawGlassPiece,
    drawCharacterBust: drawCharacterBust,
    drawGlassSwatch: drawGlassSwatch
  };
})(window);
