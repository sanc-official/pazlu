(function (root) {
  'use strict';

  var CONFIG = (typeof module !== 'undefined' && module.exports)
    ? require('./config.js')
    : root.SHIO.CONFIG;
  var Core = (typeof module !== 'undefined' && module.exports)
    ? require('./core.js')
    : root.SHIO.Core;

  var ROWS = CONFIG.ROWS;
  var COLS = CONFIG.COLS;
  var SIZE = ROWS * COLS;

  function nowMs() {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }

  // Compact board snapshot built ONLY from visible 7x12 grid (no nextRow, no rng!)
  // types[i]: -1 empty, 0..5 glass type
  // flags[i]: bit 0 = seaweed/garbage, bit 1 = locked (matching/clearing/falling/hover/swapping/thawing), bit 2 = chainFlag
  // gids[i]: 0 = normal/single seaweed, >0 = rigid 1-row garbage bar ID
  function extractVisibleState(board) {
    var types = new Int8Array(SIZE);
    var flags = new Uint8Array(SIZE);
    var gids = new Uint16Array(SIZE);
    for (var r = 0; r < ROWS; r++) {
      var row = board.grid[r];
      var base = r * COLS;
      for (var c = 0; c < COLS; c++) {
        var cell = row[c];
        if (!cell) {
          types[base + c] = -1;
        } else {
          types[base + c] = cell.type;
          var f = 0;
          if (cell.seaweed || cell.garbageId > 0) f |= 1;
          if (cell.state !== 'idle') f |= 2;
          if (cell.chainFlag) f |= 4;
          flags[base + c] = f;
          gids[base + c] = cell.garbageId || 0;
        }
      }
    }
    return {
      types: types,
      flags: flags,
      gids: gids,
      gravity: board.gravity,
      chainCount: board.chainCount
    };
  }

  // Settle gravity on compact grid (exact same column-order preservation as Core, keeping rigid garbage bars intact)
  function settleCompact(types, flags, gravity, markMovedAsChain, gids) {
    var movedAny = false;
    var hasBars = false;
    if (gids) {
      for (var gi = 0; gi < SIZE; gi++) {
        if (gids[gi] > 0) { hasBars = true; break; }
      }
    }

    if (!hasBars) {
      for (var c = 0; c < COLS; c++) {
        if (gravity === 1) {
          var writeR = ROWS - 1;
          for (var r = ROWS - 1; r >= 0; r--) {
            var idx = r * COLS + c;
            if (types[idx] === -1) continue;
            if (flags[idx] & 2) {
              writeR = r - 1;
              continue;
            }
            if (r !== writeR) {
              var dst = writeR * COLS + c;
              types[dst] = types[idx];
              flags[dst] = flags[idx] | (markMovedAsChain ? 4 : 0);
              types[idx] = -1;
              flags[idx] = 0;
              movedAny = true;
            }
            writeR--;
          }
        } else {
          var writeUp = 0;
          for (var ru = 0; ru < ROWS; ru++) {
            var idxU = ru * COLS + c;
            if (types[idxU] === -1) continue;
            if (flags[idxU] & 2) {
              writeUp = ru + 1;
              continue;
            }
            if (ru !== writeUp) {
              var dstU = writeUp * COLS + c;
              types[dstU] = types[idxU];
              flags[dstU] = flags[idxU] | (markMovedAsChain ? 4 : 0);
              types[idxU] = -1;
              flags[idxU] = 0;
              movedAny = true;
            }
            writeUp++;
          }
        }
      }
      return movedAny;
    }

    // Row-by-row rigid settling when 1-row garbage bars are present
    var rStart = gravity === 1 ? ROWS - 1 : 0;
    var rEnd = gravity === 1 ? -1 : ROWS;
    var rStep = gravity === 1 ? -1 : 1;
    var changed = true;
    var passes = 0;
    while (changed && passes < ROWS) {
      changed = false;
      passes++;
      for (var rr = rStart; rr !== rEnd; rr += rStep) {
        var nextR = rr + gravity;
        if (nextR < 0 || nextR >= ROWS) continue;
        var rowBase = rr * COLS;
        var nextBase = nextR * COLS;
        var seenBar = 0;
        for (var cc = 0; cc < COLS; cc++) {
          var id0 = rowBase + cc;
          if (types[id0] === -1 || (flags[id0] & 2)) continue;
          var bg = gids[id0];
          if (bg > 0) {
            if (bg === seenBar) continue;
            seenBar = bg;
            var canDrop = true;
            for (var bc = cc; bc < COLS; bc++) {
              if (gids[rowBase + bc] === bg) {
                if (types[nextBase + bc] !== -1) {
                  canDrop = false;
                  break;
                }
              }
            }
            if (canDrop) {
              for (var bc2 = cc; bc2 < COLS; bc2++) {
                if (gids[rowBase + bc2] === bg) {
                  types[nextBase + bc2] = types[rowBase + bc2];
                  flags[nextBase + bc2] = flags[rowBase + bc2];
                  gids[nextBase + bc2] = bg;
                  types[rowBase + bc2] = -1;
                  flags[rowBase + bc2] = 0;
                  gids[rowBase + bc2] = 0;
                }
              }
              changed = true;
              movedAny = true;
            }
          } else if (types[nextBase + cc] === -1) {
            types[nextBase + cc] = types[id0];
            flags[nextBase + cc] = flags[id0] | (markMovedAsChain ? 4 : 0);
            gids[nextBase + cc] = 0;
            types[id0] = -1;
            flags[id0] = 0;
            changed = true;
            movedAny = true;
          }
        }
      }
    }
    return movedAny;
  }

  // Find matches on compact grid (exact same rule as Core.findMatches)
  function findCompactMatches(types, flags, outMask) {
    outMask.fill(0);
    var count = 0;

    // Horizontal
    for (var r = 0; r < ROWS; r++) {
      var base = r * COLS;
      var c = 0;
      while (c < COLS) {
        var idx = base + c;
        var t = types[idx];
        if (t < 0 || (flags[idx] & 3) !== 0) {
          c++;
          continue;
        }
        var end = c + 1;
        while (end < COLS && types[base + end] === t && (flags[base + end] & 3) === 0) {
          end++;
        }
        if (end - c >= 3) {
          for (var k = c; k < end; k++) {
            if (!outMask[base + k]) {
              outMask[base + k] = 1;
              count++;
            }
          }
        }
        c = end;
      }
    }

    // Vertical
    for (var vc = 0; vc < COLS; vc++) {
      var vr = 0;
      while (vr < ROWS) {
        var vidx = vr * COLS + vc;
        var vt = types[vidx];
        if (vt < 0 || (flags[vidx] & 3) !== 0) {
          vr++;
          continue;
        }
        var vend = vr + 1;
        while (vend < ROWS && types[vend * COLS + vc] === vt && (flags[vend * COLS + vc] & 3) === 0) {
          vend++;
        }
        if (vend - vr >= 3) {
          for (var m = vr; m < vend; m++) {
            var mi = m * COLS + vc;
            if (!outMask[mi]) {
              outMask[mi] = 1;
              count++;
            }
          }
        }
        vr = vend;
      }
    }

    return count;
  }

  // Reusable scratch buffer for match masks to minimize GC
  var scratchMask = new Uint8Array(SIZE);

  // Resolve a swap (or tide-flip) on a copy of the visible grid
  function simulateSwapOnCompact(baseTypes, baseFlags, gravity, startChain, x, y, checkChain, outNextTypes, outNextFlags, baseGids, outNextGids) {
    var types = outNextTypes || new Int8Array(SIZE);
    var flags = outNextFlags || new Uint8Array(SIZE);
    var gids = baseGids ? (outNextGids || new Uint16Array(SIZE)) : null;
    types.set(baseTypes);
    flags.set(baseFlags);
    if (gids) gids.set(baseGids);

    // Apply horizontal swap at (x, y) <-> (x+1, y)
    var iL = y * COLS + x;
    var iR = iL + 1;
    var tmpT = types[iL];
    var tmpF = flags[iL];
    types[iL] = types[iR];
    flags[iL] = flags[iR] & ~4; // manual swap clears chainFlag
    types[iR] = tmpT;
    flags[iR] = tmpF & ~4;

    return resolveCompactBoard(types, flags, gravity, startChain, checkChain, false, gids);
  }

  function unwrapAdjacentCell(flags, gids, nIdx) {
    if (!(flags[nIdx] & 1)) return 0;
    var bg = gids ? gids[nIdx] : 0;
    if (bg > 0) {
      // Touching a 1-row garbage bar thaws the ENTIRE bar into chain-eligible stones!
      var thawed = 0;
      for (var k = 0; k < SIZE; k++) {
        if (gids[k] === bg) {
          gids[k] = 0;
          flags[k] = (flags[k] & ~1) | 4;
          thawed++;
        }
      }
      return thawed;
    }
    flags[nIdx] &= ~1;
    return 1;
  }

  function resolveCompactBoard(types, flags, gravity, startChain, checkChain, tideTriggered, gids) {
    var totalCleared = 0;
    var totalAttack = 0;
    var totalSeaweedUnwrapped = 0;
    var chainCount = startChain || 0;
    var maxChain = chainCount;
    var steps = 0;

    settleCompact(types, flags, gravity, tideTriggered, gids);

    while (steps < 12) {
      var matchedCount = findCompactMatches(types, flags, scratchMask);
      if (matchedCount === 0) break;

      var hasChain = false;
      for (var i = 0; i < SIZE; i++) {
        if (scratchMask[i] && (flags[i] & 4)) {
          hasChain = true;
          break;
        }
      }

      var prevChain = chainCount;
      if (hasChain) {
        chainCount = chainCount === 0 ? 2 : chainCount + 1;
      } else if (chainCount === 0) {
        chainCount = 1;
      }
      if (chainCount > maxChain) maxChain = chainCount;

      var simAtk = Core.calcSimAttack(matchedCount);
      var chainDelta = hasChain
        ? (Core.calcChainAttack(chainCount) - Core.calcChainAttack(prevChain))
        : 0;
      totalAttack += simAtk + chainDelta;
      totalCleared += matchedCount;

      // Clear matched cells & unwrap adjacent seaweed / full garbage bars
      for (var r = 0; r < ROWS; r++) {
        var base = r * COLS;
        for (var c = 0; c < COLS; c++) {
          var idx = base + c;
          if (!scratchMask[idx]) continue;
          types[idx] = -1;
          flags[idx] = 0;
          if (gids) gids[idx] = 0;
          if (r > 0) totalSeaweedUnwrapped += unwrapAdjacentCell(flags, gids, idx - COLS);
          if (r < ROWS - 1) totalSeaweedUnwrapped += unwrapAdjacentCell(flags, gids, idx + COLS);
          if (c > 0) totalSeaweedUnwrapped += unwrapAdjacentCell(flags, gids, idx - 1);
          if (c < COLS - 1) totalSeaweedUnwrapped += unwrapAdjacentCell(flags, gids, idx + 1);
        }
      }

      // Clear stale chain flags on remaining idle pieces (keep chain flags newly granted by thawed bars)
      steps++;
      if (!checkChain) {
        settleCompact(types, flags, gravity, false, gids);
        break;
      }

      settleCompact(types, flags, gravity, true, gids);
    }

    return {
      cleared: totalCleared,
      maxChain: maxChain,
      attack: totalAttack,
      seaweedUnwrapped: totalSeaweedUnwrapped,
      types: types,
      flags: flags,
      gids: gids
    };
  }

  // Evaluate static board features (height danger, pairs/potential, flatness, seaweed adjacency)
  function evaluateBoardShape(types, flags, gravity) {
    var colHeights = new Int8Array(COLS);
    var maxH = 0;
    var sumH = 0;
    var highPenalty = 0;
    var pairs = 0;
    var nearMatches = 0;
    var seaweedCount = 0;

    for (var c = 0; c < COLS; c++) {
      var h = 0;
      if (gravity === 1) {
        for (var r = 0; r < ROWS; r++) {
          if (types[r * COLS + c] >= 0) {
            h = ROWS - r;
            break;
          }
        }
      } else {
        for (var ru = ROWS - 1; ru >= 0; ru--) {
          if (types[ru * COLS + c] >= 0) {
            h = ru + 1;
            break;
          }
        }
      }
      colHeights[c] = h;
      if (h > maxH) maxH = h;
      sumH += h;
      if (h >= 8) highPenalty += (h - 7) * (h - 7) * 3;
      if (h >= 11) highPenalty += 40;
      if (h >= 12) highPenalty += 90;
    }

    // Flatness: sum of adjacent column height differences
    var roughness = 0;
    for (var c2 = 0; c2 < COLS - 1; c2++) {
      roughness += Math.abs(colHeights[c2] - colHeights[c2 + 1]);
    }

    // Count pairs and X_X near-matches among non-seaweed unlocked cells
    for (var rr = 0; rr < ROWS; rr++) {
      var rowBase = rr * COLS;
      for (var cc = 0; cc < COLS; cc++) {
        var idx = rowBase + cc;
        var t = types[idx];
        if (t < 0) continue;
        if (flags[idx] & 1) {
          seaweedCount++;
          continue;
        }
        if (flags[idx] & 2) continue;
        if (cc + 1 < COLS && types[idx + 1] === t && (flags[idx + 1] & 3) === 0) {
          pairs++;
        }
        if (cc + 2 < COLS && types[idx + 2] === t && (flags[idx + 2] & 3) === 0) {
          nearMatches++;
        }
        if (rr + 1 < ROWS && types[idx + COLS] === t && (flags[idx + COLS] & 3) === 0) {
          pairs++;
        }
        // Horizontal 2-in-a-row with a 3rd same type on an adjacent row (setup for swap!)
        if (rr + 1 < ROWS && cc + 1 < COLS && types[idx + 1] === t && (flags[idx + 1] & 3) === 0) {
          if (cc + 2 < COLS && types[idx + COLS + 2] === t && (flags[idx + COLS + 2] & 3) === 0) {
            nearMatches++;
          }
          if (cc > 0 && types[idx + COLS - 1] === t && (flags[idx + COLS - 1] & 3) === 0) {
            nearMatches++;
          }
        }
      }
    }

    return {
      maxH: maxH,
      sumH: sumH,
      highPenalty: highPenalty,
      roughness: roughness,
      pairs: pairs,
      nearMatches: nearMatches,
      seaweedCount: seaweedCount
    };
  }

  function scoreOutcome(sim, baseShape, nextShape, weights, dist, urgentDanger) {
    var score = 0;
    score += sim.cleared * weights.cleared;
    if (sim.maxChain >= 2) {
      score += (sim.maxChain - 1) * weights.chain;
    }
    score += sim.attack * weights.attack;
    score += sim.seaweedUnwrapped * weights.seaweedUnwrap;

    // Height & danger relief
    var heightDrop = baseShape.maxH - nextShape.maxH;
    var dangerDrop = baseShape.highPenalty - nextShape.highPenalty;
    var dangerMult = urgentDanger ? 2.2 : 1.0;
    score += heightDrop * weights.dangerRelief * dangerMult;
    score += dangerDrop * (weights.heightPenalty * 0.25) * dangerMult;
    score -= nextShape.highPenalty * (weights.heightPenalty * 0.15) * dangerMult;
    score -= nextShape.roughness * weights.flatness;

    // Setup quality (pairs & near-matches)
    score += (nextShape.pairs - baseShape.pairs) * weights.pairBonus;
    score += (nextShape.nearMatches - baseShape.nearMatches) * (weights.pairBonus * 0.7);

    // Mild preference for closer cursor targets so CPU wastes fewer ticks moving
    score -= dist * 0.45;
    return score;
  }

  // Generate valid meaningful swap candidates on current visible board
  function listSwapCandidates(board, types, flags) {
    var list = [];
    for (var r = 0; r < ROWS; r++) {
      var base = r * COLS;
      for (var c = 0; c < COLS - 1; c++) {
        var tL = types[base + c];
        var tR = types[base + c + 1];
        // Skip identical cells (both empty or same color without seaweed)
        if (tL === tR) continue;
        // Skip locked or seaweed cells
        if ((flags[base + c] & 3) !== 0 || (flags[base + c + 1] & 3) !== 0) continue;
        // Double check with Core.canSwapAt so CPU never plans an illegal swap
        if (!Core.canSwapAt(board, c, r)) continue;
        list.push({ x: c, y: r });
      }
    }
    return list;
  }

  function listCompactSwapCandidates(types, flags) {
    var list = [];
    for (var r = 0; r < ROWS; r++) {
      var base = r * COLS;
      for (var c = 0; c < COLS - 1; c++) {
        var tL = types[base + c];
        var tR = types[base + c + 1];
        if (tL === tR) continue;
        if ((flags[base + c] & 3) !== 0 || (flags[base + c + 1] & 3) !== 0) continue;
        list.push({ x: c, y: r });
      }
    }
    return list;
  }

  // Evaluate activating tide-flip (潮返し) from current visible board
  function evaluateTideFlip(visible, level, baseShape, board) {
    if (level.tidePolicy === 'never') return null;
    if (board.tideTimer > 0 || board.tideGauge < CONFIG.TIDE_GAUGE_MAX) return null;

    var types = new Int8Array(visible.types);
    var flags = new Uint8Array(visible.flags);
    var gids = new Uint16Array(visible.gids);
    // Simulate gravity flipping to -1 with moved pieces flagged for chain
    var sim = resolveCompactBoard(types, flags, -1, visible.chainCount, true, true, gids);
    var nextShape = evaluateBoardShape(sim.types, sim.flags, -1);

    // Check if urgent survival warrants tide-flip
    var topOccupiedRow = ROWS - baseShape.maxH;
    var isDanger = board.dangerTimer > 0 ||
                   topOccupiedRow <= (level.dangerTideRow !== undefined ? level.dangerTideRow : 3) ||
                   (board.incomingAttack >= 4 && baseShape.maxH >= 8);

    if (level.tidePolicy === 'danger') {
      if (!isDanger) return null;
      return {
        action: 'tideFlip',
        score: 200 + sim.cleared * 15 + sim.maxChain * 30 + (board.dangerTimer > 0 ? 500 : 0)
      };
    }

    if (level.tidePolicy === 'chain') {
      // Trigger on danger OR when tide-flip produces a chain / strong clear
      var immediateValue = sim.cleared * level.weights.cleared +
                           (sim.maxChain >= 2 ? (sim.maxChain - 1) * level.weights.chain : 0) +
                           sim.attack * level.weights.attack +
                           sim.seaweedUnwrapped * level.weights.seaweedUnwrap;

      // Also check best 1-swap right after tide-flip if no immediate match
      var followBest = 0;
      if (sim.cleared === 0) {
        var postCands = listCompactSwapCandidates(sim.types, sim.flags);
        var bufT = new Int8Array(SIZE);
        var bufF = new Uint8Array(SIZE);
        var bufG = new Uint16Array(SIZE);
        for (var i = 0; i < postCands.length; i++) {
          var pc = postCands[i];
          var pSim = simulateSwapOnCompact(sim.types, sim.flags, -1, 0, pc.x, pc.y, true, bufT, bufF, sim.gids, bufG);
          if (pSim.attack > 0 || pSim.maxChain >= 2) {
            var val = pSim.cleared * 10 + pSim.attack * 25 + (pSim.maxChain >= 2 ? pSim.maxChain * 35 : 0);
            if (val > followBest) followBest = val;
          }
        }
      }

      if (isDanger) {
        return {
          action: 'tideFlip',
          score: 300 + immediateValue + followBest * 0.4 + (board.dangerTimer > 0 ? 600 : 0)
        };
      }
      if (sim.maxChain >= 2 || sim.cleared >= 4 || followBest >= 80) {
        return {
          action: 'tideFlip',
          score: immediateValue + followBest * 0.5 + level.weights.tideBonus +
                 (baseShape.maxH - nextShape.maxH) * 5
        };
      }
    }
    return null;
  }

  function createCpu(difficulty, seed) {
    var level = CONFIG.CPU_LEVELS[difficulty] || CONFIG.CPU_LEVELS.normal;
    return {
      difficulty: level.id,
      level: level,
      rng: Core.createRng(seed !== undefined ? seed : 777),

      thinkCooldown: Math.floor(level.thinkInterval * 0.5),
      moveCooldown: 0,

      // Planned action
      plan: null, // { action: 'swap' | 'tideFlip', x, y, leftType, rightType }
      raiseHoldTicks: 0,

      // Multi-frame incremental search state (guarantees <= 8ms per tick)
      search: null,

      // Stats for diagnostics / tests
      maxThinkMs: 0,
      splitThinkCount: 0
    };
  }

  function startSearch(cpu, board) {
    var visible = extractVisibleState(board);
    var baseShape = evaluateBoardShape(visible.types, visible.flags, visible.gravity);
    var candidates = listSwapCandidates(board, visible.types, visible.flags);
    var urgentDanger = board.dangerTimer > 0 || baseShape.maxH >= 9 ||
                       (board.incomingAttack >= 4 && baseShape.maxH >= 7);

    cpu.search = {
      phase: 'depth1',
      visible: visible,
      baseShape: baseShape,
      urgentDanger: urgentDanger,
      candidates: candidates,
      index: 0,
      results: [], // { x, y, score, sim, types, flags }
      depth2Top: [],
      depth2Idx: 0,
      depth2SubIdx: 0,
      depth2SubCands: null,
      tideOption: null
    };
  }

  function finalizeSearch(cpu, board) {
    var s = cpu.search;
    var level = cpu.level;
    var results = s.results;
    var tideOpt = s.tideOption;
    cpu.search = null;

    if (results.length === 0 && !tideOpt) {
      cpu.plan = null;
      // If board is very low and empty-ish, request a brief manual raise
      if (s.baseShape.maxH <= level.raiseMaxHeight && board.tideTimer === 0) {
        cpu.raiseHoldTicks = CONFIG.MANUAL_RISE_TICKS;
      }
      return;
    }

    // Sort swap candidates descending by score
    results.sort(function (a, b) { return b.score - a.score; });

    var bestSwap = results.length > 0 ? results[0] : null;

    // Check intentional miss rate (わざと見落とす率)
    var missed = cpu.rng.next() < level.missRate;
    if (missed && results.length > 1) {
      // Truly miss clearing/high-value moves: prefer non-clearing moves if available
      var nonClearing = [];
      for (var m = 0; m < results.length; m++) {
        if (results[m].cleared === 0) {
          nonClearing.push(results[m]);
        }
      }
      var pick;
      if (nonClearing.length > 0) {
        pick = nonClearing[cpu.rng.nextInt(nonClearing.length)];
      } else {
        var halfStart = Math.floor(results.length / 2);
        pick = results[halfStart + cpu.rng.nextInt(results.length - halfStart)];
      }
      cpu.plan = {
        action: 'swap',
        x: pick.x,
        y: pick.y,
        leftType: s.visible.types[pick.y * COLS + pick.x],
        rightType: s.visible.types[pick.y * COLS + pick.x + 1]
      };
      return;
    }

    // Compare tide-flip vs best swap
    if (tideOpt && (!bestSwap || tideOpt.score >= bestSwap.score)) {
      cpu.plan = { action: 'tideFlip' };
      return;
    }

    if (bestSwap) {
      // Raise when board is low to keep ammo flowing for attacks & chains
      var shouldRaise = false;
      if (s.baseShape.maxH <= level.raiseMaxHeight &&
          board.tideTimer === 0 &&
          board.dangerTimer === 0 &&
          board.incomingAttack === 0) {
        if (level.raiseOnlyWhenNoMatch) {
          shouldRaise = (bestSwap.cleared === 0) && (cpu.rng.next() < level.raiseProb);
        } else {
          // Normal/Hard: push pace whenever we don't have an active attack move (or board is very low)
          shouldRaise = (bestSwap.attack === 0 || s.baseShape.maxH <= 5) &&
                        (cpu.rng.next() < level.raiseProb);
        }
      }
      if (shouldRaise) {
        cpu.raiseHoldTicks = CONFIG.MANUAL_RISE_TICKS;
      }

      cpu.plan = {
        action: 'swap',
        x: bestSwap.x,
        y: bestSwap.y,
        leftType: s.visible.types[bestSwap.y * COLS + bestSwap.x],
        rightType: s.visible.types[bestSwap.y * COLS + bestSwap.x + 1]
      };
    }
  }

  function advanceSearch(cpu, board, budgetMs) {
    var startTime = nowMs();
    var s = cpu.search;
    var level = cpu.level;
    var weights = level.weights;
    var evalCount = 0;

    // Evaluate tide-flip option once at start
    if (s.tideOption === null && s.phase === 'depth1' && s.index === 0) {
      s.tideOption = evaluateTideFlip(s.visible, level, s.baseShape, board) || false;
    }

    if (s.phase === 'depth1') {
      while (s.index < s.candidates.length) {
        var cand = s.candidates[s.index++];
        var dist = Math.abs(cand.x - board.cursorX) + Math.abs(cand.y - board.cursorY);
        var nextTypes = level.depth >= 2 ? new Int8Array(SIZE) : null;
        var nextFlags = level.depth >= 2 ? new Uint8Array(SIZE) : null;
        var nextGids = level.depth >= 2 ? new Uint16Array(SIZE) : null;

        var sim = simulateSwapOnCompact(
          s.visible.types,
          s.visible.flags,
          s.visible.gravity,
          s.visible.chainCount,
          cand.x,
          cand.y,
          level.checkChain,
          nextTypes,
          nextFlags,
          s.visible.gids,
          nextGids
        );
        var nextShape = evaluateBoardShape(sim.types, sim.flags, s.visible.gravity);
        var sc = scoreOutcome(sim, s.baseShape, nextShape, weights, dist, s.urgentDanger);

        s.results.push({
          x: cand.x,
          y: cand.y,
          score: sc,
          cleared: sim.cleared,
          maxChain: sim.maxChain,
          attack: sim.attack,
          types: level.depth >= 2 ? sim.types : null,
          flags: level.depth >= 2 ? sim.flags : null,
          gids: level.depth >= 2 ? sim.gids : null,
          nextShape: nextShape
        });

        evalCount++;
        if ((evalCount & 7) === 0 && (nowMs() - startTime) >= budgetMs) {
          var dt1 = nowMs() - startTime;
          if (dt1 > cpu.maxThinkMs) cpu.maxThinkMs = dt1;
          cpu.splitThinkCount++;
          return false; // Resume next frame
        }
      }

      if (level.depth >= 2 && s.results.length > 0) {
        // Select top candidates for depth-2 expansion: top immediate moves + top non-clearing setups
        s.results.sort(function (a, b) { return b.score - a.score; });
        var selected = [];
        var maxPrimary = Math.min(s.results.length, 8);
        for (var sp = 0; sp < maxPrimary; sp++) {
          selected.push(s.results[sp]);
        }
        var extraSetups = 0;
        for (var se = maxPrimary; se < s.results.length && extraSetups < 6; se++) {
          if (s.results[se].cleared === 0) {
            selected.push(s.results[se]);
            extraSetups++;
          }
        }
        s.depth2Top = selected;
        s.depth2Idx = 0;
        s.depth2SubIdx = 0;
        s.depth2SubCands = null;
        s.phase = 'depth2';
      } else {
        var dtEnd1 = nowMs() - startTime;
        if (dtEnd1 > cpu.maxThinkMs) cpu.maxThinkMs = dtEnd1;
        finalizeSearch(cpu, board);
        return true;
      }
    }

    if (s.phase === 'depth2') {
      var tmpT = new Int8Array(SIZE);
      var tmpF = new Uint8Array(SIZE);
      var tmpG = new Uint16Array(SIZE);

      while (s.depth2Idx < s.depth2Top.length) {
        var first = s.depth2Top[s.depth2Idx];
        if (!s.depth2SubCands) {
          s.depth2SubCands = listCompactSwapCandidates(first.types, first.flags);
          s.depth2SubIdx = 0;
          first.bestFollowScore = -1e9;
        }

        while (s.depth2SubIdx < s.depth2SubCands.length) {
          var c2 = s.depth2SubCands[s.depth2SubIdx++];
          var dist2 = Math.abs(c2.x - first.x) + Math.abs(c2.y - first.y);
          var sim2 = simulateSwapOnCompact(
            first.types,
            first.flags,
            s.visible.gravity,
            0,
            c2.x,
            c2.y,
            true,
            tmpT,
            tmpF,
            first.gids,
            tmpG
          );
          var shape2 = evaluateBoardShape(sim2.types, sim2.flags, s.visible.gravity);
          var sc2 = scoreOutcome(sim2, first.nextShape, shape2, weights, dist2, s.urgentDanger);
          if (sc2 > first.bestFollowScore) {
            first.bestFollowScore = sc2;
          }

          evalCount++;
          if ((evalCount & 15) === 0 && (nowMs() - startTime) >= budgetMs) {
            var dt2 = nowMs() - startTime;
            if (dt2 > cpu.maxThinkMs) cpu.maxThinkMs = dt2;
            cpu.splitThinkCount++;
            return false; // Split across frames to stay <= 8ms
          }
        }

        if (first.bestFollowScore > -1e8) {
          // Discount follow-up slightly so immediate good moves are preferred over equally good delayed ones
          first.score = first.score + first.bestFollowScore * 0.65;
        }
        s.depth2Idx++;
        s.depth2SubCands = null;
      }

      var dtEnd2 = nowMs() - startTime;
      if (dtEnd2 > cpu.maxThinkMs) cpu.maxThinkMs = dtEnd2;
      finalizeSearch(cpu, board);
      return true;
    }

    return true;
  }

  // Produce 1 tick of human-equivalent input: { dx, dy, swap, tideFlip, raise }
  function stepCpu(cpu, board, options) {
    var input = { dx: 0, dy: 0, swap: false, tideFlip: false, raise: false };
    if (!board || board.lost) return input;

    var level = cpu.level;
    var budgetMs = (options && options.budgetMs !== undefined)
      ? options.budgetMs
      : CONFIG.CPU_TIME_BUDGET_MS;

    // Handle active manual raise hold (stop if danger/high/tide)
    if (cpu.raiseHoldTicks > 0) {
      var curH = Core.getBoardHeight(board);
      if (curH > level.raiseMaxHeight + 1 || board.tideTimer > 0 || board.dangerTimer > 0) {
        cpu.raiseHoldTicks = 0;
      } else {
        cpu.raiseHoldTicks--;
        input.raise = true;
      }
    }

    // If a multi-frame search is already running, continue it
    if (cpu.search) {
      advanceSearch(cpu, board, budgetMs);
      return input;
    }

    // If we have an active plan, execute it using human cursor movement & actions
    if (cpu.plan) {
      if (cpu.plan.action === 'tideFlip') {
        cpu.plan = null;
        cpu.thinkCooldown = level.thinkInterval;
        input.tideFlip = true;
        return input;
      }

      if (cpu.plan.action === 'swap') {
        // Check if board rose or target cells changed unexpectedly
        var tx = cpu.plan.x;
        var ty = cpu.plan.y;
        var leftCell = board.grid[ty][tx];
        var rightCell = board.grid[ty][tx + 1];
        var curL = leftCell ? leftCell.type : -1;
        var curR = rightCell ? rightCell.type : -1;

        // If the planned pair shifted up by 1 row due to rising, adjust target Y
        if ((curL !== cpu.plan.leftType || curR !== cpu.plan.rightType) && ty > 0) {
          var upL = board.grid[ty - 1][tx];
          var upR = board.grid[ty - 1][tx + 1];
          if ((upL ? upL.type : -1) === cpu.plan.leftType &&
              (upR ? upR.type : -1) === cpu.plan.rightType) {
            cpu.plan.y = ty - 1;
            ty = cpu.plan.y;
            curL = cpu.plan.leftType;
            curR = cpu.plan.rightType;
          }
        }

        // If target is no longer valid/matching our intended pair, discard plan and rethink soon
        if (curL !== cpu.plan.leftType || curR !== cpu.plan.rightType || !Core.canSwapAt(board, tx, ty)) {
          cpu.plan = null;
          cpu.thinkCooldown = Math.min(cpu.thinkCooldown, Math.max(4, Math.floor(level.thinkInterval * 0.35)));
          return input;
        }

        // Move cursor 1 cell at a time at moveInterval
        if (board.cursorX !== tx || board.cursorY !== ty) {
          if (cpu.moveCooldown > 0) {
            cpu.moveCooldown--;
            return input;
          }
          if (board.cursorX < tx) {
            input.dx = 1;
          } else if (board.cursorX > tx) {
            input.dx = -1;
          } else if (board.cursorY < ty) {
            input.dy = 1;
          } else if (board.cursorY > ty) {
            input.dy = -1;
          }
          cpu.moveCooldown = level.moveInterval - 1;
          return input;
        }

        // Arrived at target -> press swap!
        cpu.plan = null;
        cpu.thinkCooldown = level.thinkInterval;
        input.swap = true;
        return input;
      }
    }

    // No plan -> wait for thinkCooldown, then start thinking
    if (cpu.thinkCooldown > 0) {
      cpu.thinkCooldown--;
      // Emergency reaction for normal/hard when dangerTimer is ticking
      if (board.dangerTimer > 0 && level.id !== 'easy') {
        cpu.thinkCooldown = Math.min(cpu.thinkCooldown, 2);
      }
      return input;
    }

    startSearch(cpu, board);
    advanceSearch(cpu, board, budgetMs);
    return input;
  }

  var Cpu = {
    createCpu: createCpu,
    stepCpu: stepCpu
  };

  if (root && typeof root === 'object') {
    root.SHIO = root.SHIO || {};
    root.SHIO.Cpu = Cpu;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Cpu;
  }
})(typeof window !== 'undefined' ? window : globalThis);
