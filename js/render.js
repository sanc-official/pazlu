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
        prevFalling: {},
        landingBounce: {}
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

    if (opts.flashing) {
      // Smooth glossy diagonal sheen sweep across the gem during anticipation charge
      if (opts.sheenProgress !== undefined && opts.sheenProgress >= 0 && opts.sheenProgress <= 1) {
        ctx.save();
        tracePoly(ctx, outer);
        ctx.clip();
        var sweepX = x + (opts.sheenProgress * 1.8 - 0.4) * size;
        var sheenGrad = ctx.createLinearGradient(sweepX - size * 0.28, y, sweepX + size * 0.28, y + size);
        sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
        sheenGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.72)');
        sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = sheenGrad;
        ctx.fillRect(x, y, size, size);
        ctx.restore();
      }
      tracePoly(ctx, outer);
      ctx.fillStyle = 'rgba(255, 255, 245, ' + (opts.flashAlpha !== undefined ? opts.flashAlpha : 0.42) + ')';
      ctx.fill();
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
      if (ev.type === 'pop') {
        var g = GLASS[ev.typeId] || GLASS[0];
        var px = m.originX + (ev.c + 0.5) * m.cellSize;
        var py = m.originY + (ev.r + 0.5) * m.cellSize - (m.risePx || 0);
        var chainBoost = 1 + Math.min(4, Math.max(0, (ev.chain || 1) - 1)) * 0.14;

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
          duration: reduced ? 10 : 12,
          chainBoost: chainBoost
        });

        // 2. Smooth expanding luminous shockwave ring + star flash
        fx.rings.push({
          x: px,
          y: py,
          startR: m.cellSize * 0.22,
          endR: m.cellSize * 1.18 * chainBoost,
          color: ev.chain >= 2 ? '#FFE993' : g.light,
          glowColor: g.glow,
          age: 0,
          duration: reduced ? 12 : 18,
          showStar: !reduced
        });

        // 3. Multi-layered faceted crystal shards + luminous sparkling motes
        if (!reduced && fx.particles.length < 220) {
          var shardCount = ev.chain >= 2 ? 12 : 10;
          var seedAngle = (ev.r * 1.37 + ev.c * 2.13 + ev.index * 0.91);
          for (var p = 0; p < shardCount; p++) {
            var ang = seedAngle + (p / shardCount) * Math.PI * 2 + ((p % 3) - 1) * 0.16;
            var spd = (2.1 + (p % 4) * 0.85) * (m.cellSize / 38) * chainBoost;
            fx.particles.push({
              kind: 'shard',
              x: px + Math.cos(ang) * m.cellSize * 0.14,
              y: py + Math.sin(ang) * m.cellSize * 0.14,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd - (0.85 + (p % 3) * 0.35),
              drag: 0.92,
              gravity: 0.11,
              size: Math.max(2.6, m.cellSize * (0.14 + (p % 3) * 0.045)),
              aspect: 0.45 + (p % 3) * 0.2,
              color: p % 3 === 0 ? g.light : (p % 3 === 1 ? g.color : g.glow),
              rim: g.glow,
              age: 0,
              duration: 20 + (p % 5) * 3,
              rot: ang,
              vrot: ((p % 2 === 0 ? 1 : -1) * (0.12 + (p % 4) * 0.055))
            });
          }

          // Floating sparkling crystal dust motes (additive glow!)
          var moteCount = ev.chain >= 2 ? 8 : 6;
          for (var d = 0; d < moteCount; d++) {
            var mang = seedAngle * 1.7 + (d / moteCount) * Math.PI * 2;
            var mspd = (0.7 + (d % 3) * 0.55) * (m.cellSize / 38);
            fx.particles.push({
              kind: 'sparkle',
              x: px + Math.cos(mang) * m.cellSize * 0.24,
              y: py + Math.sin(mang) * m.cellSize * 0.24,
              vx: Math.cos(mang) * mspd,
              vy: Math.sin(mang) * mspd - 0.55,
              drag: 0.95,
              gravity: -0.015,
              size: Math.max(2.2, m.cellSize * (0.1 + (d % 2) * 0.05)),
              color: d % 2 === 0 ? '#FFFFFF' : (ev.chain >= 2 ? '#FFE37A' : g.light),
              age: 0,
              duration: 22 + (d % 4) * 4,
              phase: d * 1.1
            });
          }
        }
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

    // Decay soft landing bounces smoothly across any refresh rate (60Hz / 120Hz)
    for (var bKey in fx.landingBounce) {
      if (Object.prototype.hasOwnProperty.call(fx.landingBounce, bKey)) {
        fx.landingBounce[bKey] -= ds;
        if (fx.landingBounce[bKey] <= 0) {
          delete fx.landingBounce[bKey];
        }
      }
    }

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
    if (!reduced && (board.swellShakeTimer > 0 || board.damageTimer > 28)) {
      var mag = board.swellShakeTimer > 0 ? (isCompact ? 2 : 4.5) : (isCompact ? 1.5 : 3);
      var tShake = board.swellShakeTimer > 0 ? board.swellShakeTimer : board.damageTimer;
      shakeX = Math.sin(tShake * 1.6) * mag;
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

    var fx = getFx(canvas);

    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var cell = board.grid[r][c];
        if (!cell || cell.popped) continue;

        var px = originX + shakeX + c * cellSize;
        var py = originY + r * cellSize - risePx;
        var scaleX = 1;
        var scaleY = 1;

        // Smooth cubic-eased swap motion with subtle lift arc
        if (cell.state === 'swapping' && cell.swapDir !== 0) {
          var rawP = 1 - (cell.timer / CONFIG.SWAP_TICKS);
          var easedP = easeOutCubic(rawP);
          px += cell.swapDir * easedP * cellSize;
          if (!reduced) {
            var arc = Math.sin(rawP * Math.PI);
            py -= arc * cellSize * 0.05;
            scaleX = 1 + arc * 0.04;
            scaleY = 1 + arc * 0.04;
          }
        }

        // Soft landing squash-and-stretch right after falling settles
        var bRem = fx.landingBounce[r + ',' + c];
        if (!reduced && bRem && cell.state === 'idle') {
          var bp = 1 - (bRem / 9);
          var damp = Math.sin(bp * Math.PI) * (1 - bp);
          scaleX *= 1 + damp * 0.14;
          scaleY *= 1 - damp * 0.13;
          py += damp * cellSize * 0.06;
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
            seaweed: cell.seaweed,
            flashing: flashing,
            flashAlpha: flashAlpha,
            sheenProgress: sheenProgress,
            popped: false
          });
          ctx.restore();
        } else {
          drawGlassPiece(ctx, px, py, cellSize, cell.type, {
            seaweed: cell.seaweed,
            flashing: flashing,
            flashAlpha: flashAlpha,
            sheenProgress: sheenProgress,
            popped: false
          });
        }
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

    if (showCursor && !board.lost) {
      var curX = originX + shakeX + board.cursorX * cellSize;
      var curY = originY + board.cursorY * cellSize - risePx;
      var curW = cellSize * 2;
      var curH = cellSize;

      // Subtle touch halo when user is actively sliding a stone with their finger
      var tf = options.touchFeedback;
      if (tf) {
        var tx = originX + shakeX + (tf.col + 0.5) * cellSize;
        var ty = originY + (tf.row + 0.5) * cellSize - risePx;
        ctx.save();
        ctx.fillStyle = 'rgba(255, 245, 194, 0.22)';
        ctx.beginPath();
        ctx.arc(tx, ty, cellSize * 0.62, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Dark halo for contrast on white Diamond stones
      ctx.strokeStyle = 'rgba(8, 16, 24, 0.85)';
      ctx.lineWidth = isCompact ? 3.5 : 5;
      ctx.strokeRect(curX + 1.5, curY + 1.5, curW - 3, curH - 3);

      // Bright arcade gold-ivory cursor frame
      ctx.strokeStyle = '#FFF5C2';
      ctx.lineWidth = isCompact ? 2 : 3;
      ctx.strokeRect(curX + 1.5, curY + 1.5, curW - 3, curH - 3);

      // Center swap indicator notches + subtle left/right drag chevrons on touch viewports
      if (!isCompact) {
        var midX = curX + cellSize;
        ctx.fillStyle = '#FFE37A';
        ctx.fillRect(midX - 2, curY - 1, 4, 5);
        ctx.fillRect(midX - 2, curY + curH - 4, 4, 5);

        if (options.showSwipeHints) {
          var cyMid = curY + curH * 0.5;
          ctx.fillStyle = 'rgba(255, 245, 194, 0.82)';
          // Tiny swap arrows on outer cursor edges
          ctx.beginPath();
          ctx.moveTo(curX - 6, cyMid);
          ctx.lineTo(curX - 1, cyMid - 4);
          ctx.lineTo(curX - 1, cyMid + 4);
          ctx.closePath();
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(curX + curW + 6, cyMid);
          ctx.lineTo(curX + curW + 1, cyMid - 4);
          ctx.lineTo(curX + curW + 1, cyMid + 4);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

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

    ctx.restore();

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
    } else if (charId === 'easy') {
      drawChibiMoroBody(ctx, u, state, armRaise, t, reduced);
    } else if (charId === 'normal') {
      drawChibiHakutoBody(ctx, u, state, armRaise, t, reduced);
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

  // ---- Protagonist: Adorable 2-Head-Tall Chibi Panda (パンダ職人ナギ) ----
  function drawChibiPandaBody(ctx, u, state, armRaise, t, reduced) {
    var dark = '#222730';
    var white = '#FFFDF7';
    var shade = '#E7E4DC';

    // Stubby little panda feet
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(-7 * u, -3.5 * u, 6.2 * u, 4.2 * u, -0.15, 0, Math.PI * 2);
    ctx.ellipse(7 * u, -3.5 * u, 6.2 * u, 4.2 * u, 0.15, 0, Math.PI * 2);
    ctx.fill();
    // Tiny pink paw pads when jumping/damaged
    if (state === 'damage' || state === 'win') {
      ctx.fillStyle = '#F7A1AC';
      ctx.beginPath();
      ctx.arc(8 * u, -3 * u, 2.1 * u, 0, Math.PI * 2);
      ctx.fill();
    }

    // Back arm
    ctx.save();
    ctx.translate(-11 * u, -17 * u);
    ctx.rotate(armRaise > 0 ? -0.9 : 0.3);
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(0, 4 * u, 4.6 * u, 7.2 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Chubby round panda torso (compact chibi body!)
    ctx.fillStyle = white;
    ctx.beginPath();
    ctx.ellipse(0, -14 * u, 13.5 * u, 11.5 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = dark;
    ctx.lineWidth = Math.max(1.2, 1.8 * u);
    ctx.stroke();

    // Black panda shoulder harness band + coastal workshop scarf
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(0, -21.5 * u, 12.2 * u, 4.4 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    // Coral-red workshop bandana around neck with fluttering tail
    ctx.fillStyle = '#E85D4A';
    ctx.beginPath();
    ctx.ellipse(0, -23.5 * u, 10.5 * u, 3.2 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    var scarfFlutter = reduced ? 0 : Math.sin(t * 7) * 2.5 * u;
    ctx.beginPath();
    ctx.moveTo(-9 * u, -23.5 * u);
    ctx.lineTo(-17 * u, -20 * u + scarfFlutter);
    ctx.lineTo(-14 * u, -15.5 * u + scarfFlutter);
    ctx.closePath();
    ctx.fill();

    // Tiny emerald sea-glass charm on belly
    ctx.fillStyle = '#22B37D';
    ctx.beginPath();
    ctx.moveTo(2 * u, -21.5 * u);
    ctx.lineTo(5 * u, -18.5 * u);
    ctx.lineTo(2 * u, -15.5 * u);
    ctx.lineTo(-1 * u, -18.5 * u);
    ctx.closePath();
    ctx.fill();

    // Front arm (punches forward on attack, waves up on damage/win/pinch)
    ctx.save();
    ctx.translate(10.5 * u, -17 * u);
    var frontRot = state === 'attack' ? -1.45 : (armRaise > 0 ? -2.2 : -0.35);
    ctx.rotate(frontRot);
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(0, 4.5 * u, 4.8 * u, 7.6 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // ---- BIG ADORABLE 2-HEAD-TALL PANDA HEAD ----
    var headY = -38.5 * u;
    var earBob = reduced ? 0 : Math.sin(t * 5.4) * 0.8 * u;

    // Round fluffy black panda ears
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.arc(-13.5 * u, headY - 12.5 * u + earBob, 6.8 * u, 0, Math.PI * 2);
    ctx.arc(13.5 * u, headY - 12.5 * u + earBob, 6.8 * u, 0, Math.PI * 2);
    ctx.fill();

    // Plump round white panda head
    ctx.fillStyle = white;
    ctx.beginPath();
    ctx.ellipse(0, headY, 18.8 * u, 16.8 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft cheek shading
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(0, headY + 2 * u, 16.5 * u, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.fill();
    ctx.fillStyle = white;
    ctx.beginPath();
    ctx.ellipse(0, headY - 1 * u, 17.5 * u, 15.2 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp head outline
    ctx.strokeStyle = dark;
    ctx.lineWidth = Math.max(1.3, 1.9 * u);
    ctx.beginPath();
    ctx.ellipse(0, headY, 18.8 * u, 16.8 * u, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Cute tiny bamboo-leaf headband accent on forehead
    ctx.fillStyle = '#22B37D';
    ctx.beginPath();
    ctx.ellipse(-3 * u, headY - 15.5 * u, 5 * u, 2.3 * u, -0.35, 0, Math.PI * 2);
    ctx.ellipse(3.5 * u, headY - 15.2 * u, 4.5 * u, 2.1 * u, 0.4, 0, Math.PI * 2);
    ctx.fill();

    // Iconic dark slanted panda eye-patches
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(-6.2 * u, headY - 0.5 * u, 5.5 * u, 6.4 * u, 0.22, 0, Math.PI * 2);
    ctx.ellipse(7.8 * u, headY - 0.5 * u, 5.5 * u, 6.4 * u, -0.22, 0, Math.PI * 2);
    ctx.fill();

    // Rosy chibi cheeks
    ctx.fillStyle = 'rgba(255, 134, 150, 0.62)';
    ctx.beginPath();
    ctx.ellipse(-11.5 * u, headY + 5.5 * u, 3.6 * u, 2.2 * u, 0, 0, Math.PI * 2);
    ctx.ellipse(12.2 * u, headY + 5.5 * u, 3.6 * u, 2.2 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    // Panda expressive eyes inside eye-patches
    drawPandaEyes(ctx, -6.0 * u, 7.6 * u, headY - 0.8 * u, u, state);

    // Cute tiny button nose
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(1 * u, headY + 4.4 * u, 2.6 * u, 1.8 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cute expressive panda mouth
    ctx.strokeStyle = dark;
    ctx.lineWidth = Math.max(1.2, 1.6 * u);
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (state === 'damage') {
      // Wincing wavy grimace mouth!
      ctx.moveTo(-3.5 * u, headY + 9.2 * u);
      ctx.quadraticCurveTo(-1 * u, headY + 6.5 * u, 1 * u, headY + 9.2 * u);
      ctx.quadraticCurveTo(3.2 * u, headY + 11.4 * u, 5.5 * u, headY + 8.5 * u);
      ctx.stroke();
    } else if (state === 'attack') {
      // Fierce cute shout mouth
      ctx.fillStyle = '#D94B4B';
      ctx.arc(1 * u, headY + 9.2 * u, 3.4 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (state === 'win') {
      // Big happy open smile
      ctx.fillStyle = '#F26B7A';
      ctx.arc(1 * u, headY + 7.5 * u, 4.2 * u, 0.05 * Math.PI, 0.95 * Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (state === 'pinch') {
      // Worried tiny 'o' mouth
      ctx.arc(1 * u, headY + 9 * u, 2.4 * u, 0, Math.PI * 2);
      ctx.stroke();
    } else if (state === 'lose') {
      ctx.arc(1 * u, headY + 10.5 * u, 3.2 * u, 1.15 * Math.PI, 1.85 * Math.PI);
      ctx.stroke();
    } else {
      // Adorable ':3' cat/panda smile
      ctx.arc(-1.4 * u, headY + 7.6 * u, 2.4 * u, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(3.4 * u, headY + 7.6 * u, 2.4 * u, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
    }
  }

  function drawPandaEyes(ctx, lx, rx, ey, u, state) {
    ctx.strokeStyle = '#FFFFFF';
    ctx.fillStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(1.3, 1.9 * u);
    ctx.lineCap = 'round';

    if (state === 'damage') {
      // Super clear wincing '> <' hurt eyes!
      ctx.beginPath();
      ctx.moveTo(lx - 2.6 * u, ey - 2.2 * u);
      ctx.lineTo(lx + 2.2 * u, ey);
      ctx.lineTo(lx - 2.6 * u, ey + 2.2 * u);
      ctx.moveTo(rx + 2.6 * u, ey - 2.2 * u);
      ctx.lineTo(rx - 2.2 * u, ey);
      ctx.lineTo(rx + 2.6 * u, ey + 2.2 * u);
      ctx.stroke();
    } else if (state === 'win') {
      // Joyful '^ ^' happy curved eyes
      ctx.beginPath();
      ctx.arc(lx, ey + 1 * u, 2.8 * u, Math.PI, 2 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(rx, ey + 1 * u, 2.8 * u, Math.PI, 2 * Math.PI);
      ctx.stroke();
    } else if (state === 'lose') {
      // Dizzy 'X X' eyes
      ctx.beginPath();
      ctx.moveTo(lx - 2.2 * u, ey - 2.2 * u);
      ctx.lineTo(lx + 2.2 * u, ey + 2.2 * u);
      ctx.moveTo(lx + 2.2 * u, ey - 2.2 * u);
      ctx.lineTo(lx - 2.2 * u, ey + 2.2 * u);
      ctx.moveTo(rx - 2.2 * u, ey - 2.2 * u);
      ctx.lineTo(rx + 2.2 * u, ey + 2.2 * u);
      ctx.moveTo(rx + 2.2 * u, ey - 2.2 * u);
      ctx.lineTo(rx - 2.2 * u, ey + 2.2 * u);
      ctx.stroke();
    } else if (state === 'pinch') {
      // Wide startled white ring eyes
      ctx.beginPath();
      ctx.arc(lx, ey, 3.2 * u, 0, Math.PI * 2);
      ctx.arc(rx, ey, 3.2 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#182028';
      ctx.beginPath();
      ctx.arc(lx + 0.4 * u, ey, 1.3 * u, 0, Math.PI * 2);
      ctx.arc(rx + 0.4 * u, ey, 1.3 * u, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Big sparkly glossy anime/chibi eyes!
      ctx.beginPath();
      ctx.arc(lx + 0.4 * u, ey - 0.5 * u, 2.5 * u, 0, Math.PI * 2);
      ctx.arc(rx + 0.4 * u, ey - 0.5 * u, 2.5 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#182028';
      ctx.beginPath();
      ctx.arc(lx + 0.9 * u, ey - 0.2 * u, 1.2 * u, 0, Math.PI * 2);
      ctx.arc(rx + 0.9 * u, ey - 0.2 * u, 1.2 * u, 0, Math.PI * 2);
      ctx.fill();
      // Tiny eye highlight sparkle
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(lx - 0.5 * u, ey - 1.5 * u, 1.0 * u, 0, Math.PI * 2);
      ctx.arc(rx - 0.5 * u, ey - 1.5 * u, 1.0 * u, 0, Math.PI * 2);
      ctx.fill();

      if (state === 'attack') {
        // Determined eyebrows above eye patches
        ctx.strokeStyle = '#222730';
        ctx.lineWidth = Math.max(1.5, 2.1 * u);
        ctx.beginPath();
        ctx.moveTo(lx - 4.5 * u, ey - 8 * u);
        ctx.lineTo(lx + 3.5 * u, ey - 5.5 * u);
        ctx.moveTo(rx + 4.5 * u, ey - 8 * u);
        ctx.lineTo(rx - 3.5 * u, ey - 5.5 * u);
        ctx.stroke();
      }
    }
  }

  // ---- Opponent 1 (Easy): Chibi Sea-Slug Moro (ウミウシのモロ) ----
  function drawChibiMoroBody(ctx, u, state, armRaise, t, reduced) {
    var outline = '#183C42';
    var bob = reduced ? 0 : Math.sin(t * 6) * 1.5 * u;

    // Squishy rounded chibi body
    ctx.fillStyle = '#6AC8B9';
    ctx.beginPath();
    ctx.ellipse(0, -13 * u, 15 * u, 12.5 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.2, 1.8 * u);
    ctx.stroke();

    // Cream belly
    ctx.fillStyle = '#EFE3CA';
    ctx.beginPath();
    ctx.ellipse(2 * u, -11 * u, 9.5 * u, 8.2 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    // Little coral fins
    ctx.fillStyle = '#E86E58';
    ctx.beginPath();
    ctx.ellipse(11 * u, -15 * u - armRaise * 5 * u, 5 * u, 3.2 * u, -0.4, 0, Math.PI * 2);
    ctx.ellipse(-11 * u, -14 * u - armRaise * 4 * u, 4.5 * u, 3 * u, 0.4, 0, Math.PI * 2);
    ctx.fill();

    // Big cute head
    var headY = -36 * u;
    // Coral antennae
    ctx.strokeStyle = '#E85D4A';
    ctx.lineWidth = Math.max(2.2, 3.8 * u);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6 * u, headY - 12 * u);
    ctx.quadraticCurveTo(-11 * u, headY - 22 * u + bob, -7 * u, headY - 25 * u + bob);
    ctx.moveTo(6 * u, headY - 12 * u);
    ctx.quadraticCurveTo(11 * u, headY - 22 * u - bob, 7 * u, headY - 25 * u - bob);
    ctx.stroke();

    ctx.fillStyle = '#78D4C5';
    ctx.beginPath();
    ctx.ellipse(0, headY, 17.5 * u, 15.5 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.2, 1.8 * u);
    ctx.stroke();

    // Cream face spot
    ctx.fillStyle = '#F6ECDA';
    ctx.beginPath();
    ctx.ellipse(1.5 * u, headY + 2 * u, 13.5 * u, 11.2 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    drawGenericChibiFace(ctx, 1.5 * u, headY + 1 * u, u, state, outline);
  }

  // ---- Opponent 2 (Normal): Chibi Lighthouse Keeper Hakuto (灯台守のハクト) ----
  function drawChibiHakutoBody(ctx, u, state, armRaise) {
    var outline = '#182833';

    // Boots
    ctx.fillStyle = '#222A32';
    ctx.beginPath();
    ctx.ellipse(-6 * u, -3 * u, 5.5 * u, 3.6 * u, 0, 0, Math.PI * 2);
    ctx.ellipse(6 * u, -3 * u, 5.5 * u, 3.6 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    // Chibi coat body
    ctx.fillStyle = '#2A4E66';
    ctx.beginPath();
    ctx.ellipse(0, -14 * u, 13.5 * u, 11.5 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.2, 1.8 * u);
    ctx.stroke();
    ctx.fillStyle = '#E9DCC3';
    ctx.fillRect(-10 * u, -15 * u, 20 * u, 3.2 * u);

    // Mini glowing lantern in front hand
    ctx.fillStyle = '#F0B829';
    ctx.beginPath();
    ctx.arc(14 * u, -15 * u - armRaise * 6 * u, 4.2 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1, 1.4 * u);
    ctx.stroke();

    // Big chibi head
    var headY = -37 * u;
    ctx.fillStyle = '#EFCAA9';
    ctx.beginPath();
    ctx.arc(0, headY, 16.8 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.2, 1.8 * u);
    ctx.stroke();

    // Fluffy silver beard
    ctx.fillStyle = '#E2E0D8';
    ctx.beginPath();
    ctx.arc(1 * u, headY + 6 * u, 14.2 * u, 0.08 * Math.PI, 0.92 * Math.PI);
    ctx.fill();

    // Sailor cap + golden emblem
    ctx.fillStyle = '#1D3C4E';
    ctx.beginPath();
    ctx.arc(0, headY - 7 * u, 17.2 * u, Math.PI, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = '#122633';
    ctx.fillRect(-18 * u, headY - 9.5 * u, 37 * u, 4.2 * u);
    ctx.fillStyle = '#F0B829';
    ctx.beginPath();
    ctx.arc(2 * u, headY - 15 * u, 3.4 * u, 0, Math.PI * 2);
    ctx.fill();

    drawGenericChibiFace(ctx, 1.5 * u, headY + 1 * u, u, state, outline);
  }

  // ---- Opponent 3 (Hard): Chibi Storm Bird Garan (嵐鳥のガラン) ----
  function drawChibiGaranBody(ctx, u, state, armRaise, t, reduced) {
    var outline = '#162834';
    var flap = reduced ? 0 : Math.sin(t * 9) * 0.25;

    // Bird feet
    ctx.fillStyle = '#F0B829';
    ctx.beginPath();
    ctx.ellipse(-6 * u, -2.8 * u, 5.2 * u, 3 * u, 0, 0, Math.PI * 2);
    ctx.ellipse(6 * u, -2.8 * u, 5.2 * u, 3 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    // Chibi feathered body
    ctx.fillStyle = '#2B495B';
    ctx.beginPath();
    ctx.ellipse(0, -14 * u, 13 * u, 11 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.2, 1.8 * u);
    ctx.stroke();

    // Flapping wing
    ctx.save();
    ctx.translate(10 * u, -17 * u);
    ctx.rotate(-0.4 - armRaise * 1.1 + flap);
    ctx.fillStyle = '#3B647A';
    ctx.beginPath();
    ctx.ellipse(4 * u, 2 * u, 7.5 * u, 4.2 * u, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Fluttering purple scarf
    ctx.fillStyle = '#9352CA';
    ctx.beginPath();
    ctx.ellipse(0, -23 * u, 11.5 * u, 3.6 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    // Big chibi bird head
    var headY = -37.5 * u;
    // Spiky crest feathers
    ctx.fillStyle = '#3B647A';
    ctx.beginPath();
    ctx.moveTo(-12 * u, headY - 8 * u);
    ctx.lineTo(-20 * u, headY - 25 * u);
    ctx.lineTo(-3 * u, headY - 15 * u);
    ctx.lineTo(3 * u, headY - 27 * u);
    ctx.lineTo(11 * u, headY - 14 * u);
    ctx.lineTo(19 * u, headY - 21 * u);
    ctx.lineTo(14 * u, headY - 5 * u);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#E4EFF2';
    ctx.beginPath();
    ctx.arc(0, headY, 16.5 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.2, 1.8 * u);
    ctx.stroke();

    // Dark storm eye mask
    ctx.fillStyle = '#1E3949';
    ctx.fillRect(-15.5 * u, headY - 6.5 * u, 31 * u, 7.8 * u);

    // Expressive eyes on dark mask
    drawPandaEyes(ctx, -4.5 * u, 7.5 * u, headY - 2.6 * u, u * 0.92, state);

    // Sharp amber beak
    ctx.fillStyle = '#F0B829';
    ctx.beginPath();
    ctx.moveTo(-3 * u, headY + 2 * u);
    ctx.lineTo(10.5 * u, headY + 4 * u);
    ctx.lineTo(1 * u, headY + 10.5 * u);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1, 1.4 * u);
    ctx.stroke();
  }

  function drawGenericChibiFace(ctx, cx, cy, u, state, color) {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(1.3, 2 * u);
    ctx.lineCap = 'round';

    var lx = cx - 5.5 * u;
    var rx = cx + 5.5 * u;
    var ey = cy - 1 * u;

    // Rosy cheeks
    ctx.save();
    ctx.fillStyle = 'rgba(248, 126, 136, 0.45)';
    ctx.beginPath();
    ctx.ellipse(lx - 4 * u, ey + 4.5 * u, 3 * u, 1.8 * u, 0, 0, Math.PI * 2);
    ctx.ellipse(rx + 4 * u, ey + 4.5 * u, 3 * u, 1.8 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (state === 'damage') {
      ctx.beginPath();
      ctx.moveTo(lx - 2.6 * u, ey - 2 * u);
      ctx.lineTo(lx + 2.2 * u, ey);
      ctx.lineTo(lx - 2.6 * u, ey + 2 * u);
      ctx.moveTo(rx + 2.6 * u, ey - 2 * u);
      ctx.lineTo(rx - 2.2 * u, ey);
      ctx.lineTo(rx + 2.6 * u, ey + 2 * u);
      ctx.stroke();
    } else if (state === 'win') {
      ctx.beginPath();
      ctx.arc(lx, ey + 1 * u, 2.8 * u, Math.PI, 2 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(rx, ey + 1 * u, 2.8 * u, Math.PI, 2 * Math.PI);
      ctx.stroke();
    } else if (state === 'lose') {
      ctx.beginPath();
      ctx.moveTo(lx - 2.2 * u, ey - 2 * u);
      ctx.lineTo(lx + 2.2 * u, ey + 2 * u);
      ctx.moveTo(lx + 2.2 * u, ey - 2 * u);
      ctx.lineTo(lx - 2.2 * u, ey + 2 * u);
      ctx.moveTo(rx - 2.2 * u, ey - 2 * u);
      ctx.lineTo(rx + 2.2 * u, ey + 2 * u);
      ctx.moveTo(rx + 2.2 * u, ey - 2 * u);
      ctx.lineTo(rx - 2.2 * u, ey + 2 * u);
      ctx.stroke();
    } else if (state === 'pinch') {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(lx, ey, 3.2 * u, 0, Math.PI * 2);
      ctx.arc(rx, ey, 3.2 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(lx, ey, 1.3 * u, 0, Math.PI * 2);
      ctx.arc(rx, ey, 1.3 * u, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(lx, ey, 2.4 * u, 0, Math.PI * 2);
      ctx.arc(rx, ey, 2.4 * u, 0, Math.PI * 2);
      ctx.fill();
      if (state === 'attack') {
        ctx.beginPath();
        ctx.moveTo(lx - 3.5 * u, ey - 5.5 * u);
        ctx.lineTo(lx + 3 * u, ey - 3.5 * u);
        ctx.moveTo(rx + 3.5 * u, ey - 5.5 * u);
        ctx.lineTo(rx - 3 * u, ey - 3.5 * u);
        ctx.stroke();
      }
    }

    // Mouth
    var my = cy + 6.5 * u;
    ctx.beginPath();
    if (state === 'damage') {
      ctx.moveTo(cx - 3.5 * u, my + 1 * u);
      ctx.quadraticCurveTo(cx, my - 2.2 * u, cx + 3.5 * u, my + 1 * u);
    } else if (state === 'win') {
      ctx.arc(cx, my - 1 * u, 3.8 * u, 0.1 * Math.PI, 0.9 * Math.PI);
    } else if (state === 'pinch') {
      ctx.arc(cx, my + 0.5 * u, 2.3 * u, 0, Math.PI * 2);
    } else if (state === 'lose') {
      ctx.arc(cx, my + 3 * u, 3.2 * u, 1.15 * Math.PI, 1.85 * Math.PI);
    } else {
      ctx.arc(cx, my - 1 * u, 3 * u, 0.15 * Math.PI, 0.85 * Math.PI);
    }
    ctx.stroke();
  }

  // Draw the live center Puzzle-Fighter-style chibi arena (Panda vs Opponent + flying attack orbs!)
  function drawBattleStage(canvas, match, difficulty, timeSec) {
    if (!canvas || !match) return;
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

    // Stage sky backdrop (shifts warmer/urgent during pinch!)
    var skyGrad = ctx.createLinearGradient(0, 0, 0, cssH);
    if (anyPinch) {
      skyGrad.addColorStop(0, '#441C28');
      skyGrad.addColorStop(0.68, '#23283B');
      skyGrad.addColorStop(1, '#3B2C22');
    } else {
      skyGrad.addColorStop(0, '#133C4D');
      skyGrad.addColorStop(0.68, '#1E5462');
      skyGrad.addColorStop(1, '#4C3D2E');
    }
    ctx.fillStyle = skyGrad;
    ctx.beginPath();
    roundedRectPath(ctx, 0, 0, cssW, cssH, 12);
    ctx.fill();

    // Subtle sea horizon shimmer & sandy beach deck floor
    var floorY = cssH * 0.78;
    ctx.fillStyle = anyPinch ? 'rgba(232, 90, 79, 0.16)' : 'rgba(111, 211, 206, 0.14)';
    ctx.fillRect(0, floorY - 10, cssW, 10);

    var floorGrad = ctx.createLinearGradient(0, floorY, 0, cssH);
    floorGrad.addColorStop(0, '#CBB794');
    floorGrad.addColorStop(1, '#8C7454');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, floorY, cssW, cssH - floorY);

    ctx.strokeStyle = 'rgba(255, 244, 216, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, floorY);
    ctx.lineTo(cssW, floorY);
    ctx.stroke();

    // Determine live animation state for P1 (Panda) and P2 (Opponent)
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

    var unit = Math.min(cssW / 185, cssH / 84);
    var footY = floorY + 7 * unit;
    var p1X = cssW * 0.25;
    var p2X = cssW * 0.75;

    // Draw flying attack energy orb arcing across the center stage during the 2s warning!
    if (b1.incomingAttack > 0) {
      // P1 attacking P2 (left -> right)
      var p12 = 1 - (b1.incomingTimer / CONFIG.ATTACK_WARNING_TICKS);
      drawAttackOrb(ctx, p1X, p2X, footY - 28 * unit, p12, '#6FD3CE', '#FFF5B8', unit);
    }
    if (b0.incomingAttack > 0) {
      // P2 attacking P1 (right -> left)
      var p21 = 1 - (b0.incomingTimer / CONFIG.ATTACK_WARNING_TICKS);
      drawAttackOrb(ctx, p2X, p1X, footY - 28 * unit, p21, '#FF6B5A', '#FFE37A', unit);
    }

    // Draw P1 (2-head-tall Panda!) and P2 (Chibi Opponent)
    drawChibiFighter(ctx, 'nagi', p1X, footY, unit, 1, {
      state: s0,
      timeSec: timeSec,
      attackTimer: b0.attackAnimTimer,
      damageTimer: b0.damageTimer,
      reduced: reduced
    });

    drawChibiFighter(ctx, difficulty, p2X, footY, unit, -1, {
      state: s1,
      timeSec: timeSec + 0.4,
      attackTimer: b1.attackAnimTimer,
      damageTimer: b1.damageTimer,
      reduced: reduced
    });

    // Subtle crisp frame outline
    ctx.strokeStyle = anyPinch ? 'rgba(232, 90, 79, 0.75)' : 'rgba(233, 220, 195, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    roundedRectPath(ctx, 0.75, 0.75, cssW - 1.5, cssH - 1.5, 11);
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
    drawCharacterBust: drawCharacterBust,
    drawGlassSwatch: drawGlassSwatch
  };
})(window);
