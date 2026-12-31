(function (root) {
  'use strict';

  var CONFIG = (typeof module !== 'undefined' && module.exports)
    ? require('./config.js')
    : root.SHIO.CONFIG;

  // Deterministic seeded PRNG (Mulberry32) - no Math.random, no Date
  function createRng(seed) {
    var s = (seed === undefined ? 1 : seed) >>> 0;
    return {
      state: s,
      next: function () {
        this.state = (this.state + 0x6D2B79F5) >>> 0;
        var t = this.state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      },
      nextInt: function (max) {
        if (max <= 1) return 0;
        return Math.floor(this.next() * max);
      },
      clone: function () {
        return createRng(this.state);
      }
    };
  }

  function calcSimAttack(clearedCount) {
    if (clearedCount >= 6) return CONFIG.SIM_ATTACK_6_PLUS;
    if (clearedCount === 5) return CONFIG.SIM_ATTACK_5;
    if (clearedCount === 4) return CONFIG.SIM_ATTACK_4;
    return 0;
  }

  function calcChainAttack(chainCount) {
    if (chainCount <= 1) return 0;
    if (CONFIG.CHAIN_ATTACK_TABLE[chainCount] !== undefined) {
      return CONFIG.CHAIN_ATTACK_TABLE[chainCount];
    }
    if (chainCount >= 5) {
      return CONFIG.CHAIN_ATTACK_TABLE[4] + (chainCount - 4) * CONFIG.CHAIN_ATTACK_5PLUS_STEP;
    }
    return 0;
  }

  // STOP ticks awarded for offensive clears (4+ simultaneous or 2+ chain), boosted near/at ceiling
  function calcStopTicks(clearedCount, chainCount, hasChainFlag, atTop, isPinch) {
    var base = 0;
    if (clearedCount >= 6) base += CONFIG.STOP_SIM_6PLUS_TICKS || 270;
    else if (clearedCount === 5) base += CONFIG.STOP_SIM_5_TICKS || 180;
    else if (clearedCount === 4) base += CONFIG.STOP_SIM_4_TICKS || 120;

    if (hasChainFlag && chainCount >= 2) {
      if (chainCount >= 4) base += CONFIG.STOP_CHAIN_4PLUS_TICKS || 270;
      else if (chainCount === 3) base += CONFIG.STOP_CHAIN_3_TICKS || 210;
      else base += CONFIG.STOP_CHAIN_2_TICKS || 150;
    }
    if (base <= 0) return 0;
    var mult = atTop ? (CONFIG.STOP_TOP_MULT || 1.5) : (isPinch ? (CONFIG.STOP_PINCH_MULT || 1.25) : 1.0);
    return Math.round(base * mult);
  }

  // Map attack value to Panel-de-Pon style 1-row garbage bar widths
  // atk 1 (4-clear) -> [4], atk 2 (5-clear / 2-chain) -> [7], atk 3 (6-clear) -> [7, 4],
  // atk 4 (3-chain) -> [7, 7], atk 6 (4-chain) -> [7, 7, 7]
  function calcGarbageBarsForAttack(attackValue) {
    if (attackValue <= 0) return [];
    var maxBars = CONFIG.GARBAGE_MAX_PENDING || 6;
    var halfW = Math.min(CONFIG.COLS, CONFIG.GARBAGE_HALF_WIDTH || 4);
    var bars = [];
    var fullCount = Math.floor(attackValue / 2);
    for (var i = 0; i < fullCount && bars.length < maxBars; i++) {
      bars.push(CONFIG.COLS);
    }
    if ((attackValue % 2) === 1 && bars.length < maxBars) {
      bars.push(halfW);
    }
    if (bars.length === 0) {
      bars.push(halfW);
    }
    return bars;
  }

  // Generate bar contents that contain no horizontal 3-in-a-row on their own
  function generateSafeBarTypes(width, rng, numTypes) {
    var arr = new Array(width);
    for (var c = 0; c < width; c++) {
      var forbidden = -1;
      if (c >= 2 && arr[c - 1] === arr[c - 2]) {
        forbidden = arr[c - 1];
      }
      var candidates = [];
      for (var t = 0; t < numTypes; t++) {
        if (t !== forbidden) candidates.push(t);
      }
      if (rng && candidates.length > 0) {
        arr[c] = candidates[rng.nextInt(candidates.length)];
      } else {
        arr[c] = candidates.length > 0 ? candidates[c % candidates.length] : (c % numTypes);
      }
    }
    return arr;
  }

  function createCell(type, opts) {
    opts = opts || {};
    return {
      type: type,
      state: opts.state || 'idle', // 'idle' | 'swapping' | 'hover' | 'falling' | 'matching' | 'clearing' | 'thawing'
      timer: opts.timer || 0,
      seaweed: Boolean(opts.seaweed),
      garbageId: opts.garbageId || 0,
      thawOpened: Boolean(opts.thawOpened),
      chainFlag: Boolean(opts.chainFlag),
      popped: Boolean(opts.popped),
      swapDir: opts.swapDir || 0,
      matchGroupId: opts.matchGroupId || 0
    };
  }

  function cloneCell(cell) {
    if (!cell) return null;
    return {
      type: cell.type,
      state: cell.state,
      timer: cell.timer,
      seaweed: cell.seaweed,
      garbageId: cell.garbageId || 0,
      thawOpened: Boolean(cell.thawOpened),
      chainFlag: cell.chainFlag,
      popped: cell.popped,
      swapDir: cell.swapDir,
      matchGroupId: cell.matchGroupId
    };
  }

  function createEmptyGrid() {
    var grid = [];
    for (var r = 0; r < CONFIG.ROWS; r++) {
      var row = [];
      for (var c = 0; c < CONFIG.COLS; c++) {
        row.push(null);
      }
      grid.push(row);
    }
    return grid;
  }

  // Generate a new bottom row that creates no horizontal 3-in-a-row
  // and no vertical 3-in-a-row with the existing bottom 2 rows.
  function generateSafeRow(grid, rng, numTypes) {
    var row = new Array(CONFIG.COLS);
    var r1 = CONFIG.ROWS - 1;
    var r2 = CONFIG.ROWS - 2;
    for (var c = 0; c < CONFIG.COLS; c++) {
      var forbidden = [];
      if (c >= 2 && row[c - 1] === row[c - 2]) {
        forbidden.push(row[c - 1]);
      }
      var c1 = grid[r1][c];
      var c2 = grid[r2][c];
      if (c1 && c2 && c1.type === c2.type && !c1.seaweed && !c2.seaweed) {
        forbidden.push(c1.type);
      }
      var candidates = [];
      for (var t = 0; t < numTypes; t++) {
        if (forbidden.indexOf(t) === -1) {
          candidates.push(t);
        }
      }
      if (candidates.length === 0) {
        row[c] = rng.nextInt(numTypes);
      } else {
        row[c] = candidates[rng.nextInt(candidates.length)];
      }
    }
    return row;
  }

  function populateInitialGrid(grid, rng, numTypes, initialRows) {
    var startRow = CONFIG.ROWS - initialRows;
    for (var r = startRow; r < CONFIG.ROWS; r++) {
      for (var c = 0; c < CONFIG.COLS; c++) {
        var forbidden = [];
        if (c >= 2 && grid[r][c - 1] && grid[r][c - 2] &&
            grid[r][c - 1].type === grid[r][c - 2].type) {
          forbidden.push(grid[r][c - 1].type);
        }
        if (r >= startRow + 2 && grid[r - 1][c] && grid[r - 2][c] &&
            grid[r - 1][c].type === grid[r - 2][c].type) {
          forbidden.push(grid[r - 1][c].type);
        }
        var candidates = [];
        for (var t = 0; t < numTypes; t++) {
          if (forbidden.indexOf(t) === -1) {
            candidates.push(t);
          }
        }
        var chosen = candidates.length > 0
          ? candidates[rng.nextInt(candidates.length)]
          : rng.nextInt(numTypes);
        grid[r][c] = createCell(chosen);
      }
    }
  }

  function createBoard(options) {
    options = options || {};
    var seed = options.seed !== undefined ? options.seed : 1;
    var numTypes = options.numTypes || CONFIG.NORMAL_TYPES;
    var riseSpeedId = (options.riseSpeed && CONFIG.RISE_SPEEDS && CONFIG.RISE_SPEEDS[options.riseSpeed])
      ? options.riseSpeed
      : 'normal';
    var speedCfg = (CONFIG.RISE_SPEEDS && CONFIG.RISE_SPEEDS[riseSpeedId]) || {
      rateMultiplier: 1.0,
      manualRiseTicks: CONFIG.MANUAL_RISE_TICKS
    };
    var rng = createRng(seed);
    var grid = createEmptyGrid();

    if (!options.empty) {
      var initRows = options.initialRows !== undefined ? options.initialRows : CONFIG.INITIAL_ROWS;
      populateInitialGrid(grid, rng, numTypes, initRows);
    }

    var nextRow = options.empty
      ? generateSafeRow(grid, rng, numTypes)
      : generateSafeRow(grid, rng, numTypes);

    return {
      grid: grid,
      nextRow: nextRow,
      numTypes: numTypes,
      riseSpeed: riseSpeedId,
      riseRateMultiplier: speedCfg.rateMultiplier,
      manualRiseTicks: speedCfg.manualRiseTicks,
      rng: rng,

      cursorX: Math.floor((CONFIG.COLS - 1) / 2), // col 3 (covers 3 and 4)
      cursorY: CONFIG.ROWS - 3,                   // row 9

      gravity: 1,            // +1 down (normal), -1 up (潮返し)
      tideGauge: 0,          // 0..30
      tideTimer: 0,          // >0 during 潮返し (360 ticks)
      tideWaveTimer: 0,      // visual wave sweep timer

      chainCount: 0,
      maxChainSeen: 0,
      totalCleared: 0,
      totalAttackSent: 0,
      lastClearAttack: 0,

      activeSwaps: [],       // [{ x, y, timer }]
      matchGroups: [],       // [{ id, cells:[{r,c}], phase, timer, poppedCount, chain, attackValue }]
      nextMatchGroupId: 1,
      nextGarbageId: 1,
      thawGroups: [],        // [{ garbageId, cells:[{r,c}], phase, timer, openedCount }]
      pendingGarbageBars: [], // [{ width }] queued 1-row garbage bars waiting for row-0 space

      riseProgress: 0,       // [0, 1)
      elapsedTicks: 0,

      incomingAttack: 0,
      incomingTimer: 0,
      swellShakeTimer: 0,

      stopTimer: 0,          // STOP ticks freezing rising & ceiling danger countdown
      dangerTimer: 0,        // 0..180
      lost: false,

      // Short-lived animation cues (for renderer)
      expressionTimer: 0,
      expressionState: 'normal', // 'normal' | 'attack' | 'pinch' | 'win' | 'lose'
      attackAnimTimer: 0,
      attackStrength: 0,
      counterAnimTimer: 0,
      cheerAnimTimer: 0,
      damageTimer: 0,
      damageStrength: 0,
      lastEvents: []
    };
  }

  // Create a stripped simulation copy for CPU (NO rng state, NO nextRow peeking!)
  function cloneBoardForSimulation(board) {
    var grid = createEmptyGrid();
    for (var r = 0; r < CONFIG.ROWS; r++) {
      for (var c = 0; c < CONFIG.COLS; c++) {
        grid[r][c] = cloneCell(board.grid[r][c]);
      }
    }
    var activeSwaps = [];
    for (var i = 0; i < board.activeSwaps.length; i++) {
      var sw = board.activeSwaps[i];
      activeSwaps.push({ x: sw.x, y: sw.y, timer: sw.timer });
    }
    var matchGroups = [];
    for (var j = 0; j < board.matchGroups.length; j++) {
      var mg = board.matchGroups[j];
      var cellsCopy = [];
      for (var k = 0; k < mg.cells.length; k++) {
        cellsCopy.push({ r: mg.cells[k].r, c: mg.cells[k].c });
      }
      matchGroups.push({
        id: mg.id,
        cells: cellsCopy,
        phase: mg.phase,
        timer: mg.timer,
        poppedCount: mg.poppedCount,
        chain: mg.chain,
        attackValue: mg.attackValue
      });
    }
    return {
      grid: grid,
      nextRow: null, // Explicitly stripped so CPU cannot peek at unseen/preview rows
      numTypes: board.numTypes,
      rng: null,     // Explicitly stripped so CPU cannot peek at RNG
      cursorX: board.cursorX,
      cursorY: board.cursorY,
      gravity: board.gravity,
      tideGauge: board.tideGauge,
      tideTimer: board.tideTimer,
      tideWaveTimer: 0,
      chainCount: board.chainCount,
      maxChainSeen: board.maxChainSeen,
      totalCleared: board.totalCleared,
      totalAttackSent: board.totalAttackSent,
      lastClearAttack: 0,
      activeSwaps: activeSwaps,
      matchGroups: matchGroups,
      nextMatchGroupId: board.nextMatchGroupId,
      nextGarbageId: board.nextGarbageId || 1,
      thawGroups: [],
      pendingGarbageBars: [],
      riseProgress: 0,
      elapsedTicks: board.elapsedTicks,
      incomingAttack: board.incomingAttack,
      incomingTimer: board.incomingTimer,
      swellShakeTimer: 0,
      stopTimer: board.stopTimer || 0,
      dangerTimer: board.dangerTimer,
      lost: board.lost,
      expressionTimer: 0,
      expressionState: 'normal',
      attackAnimTimer: 0,
      attackStrength: 0,
      counterAnimTimer: 0,
      cheerAnimTimer: 0,
      damageTimer: 0,
      damageStrength: 0,
      lastEvents: [],
      isSimulation: true
    };
  }

  function isSwapOccupied(board, r, c) {
    for (var i = 0; i < board.activeSwaps.length; i++) {
      var sw = board.activeSwaps[i];
      if (sw.y === r && (sw.x === c || sw.x + 1 === c)) {
        return true;
      }
    }
    return false;
  }

  function isCellSwappable(cell) {
    if (!cell) return true; // empty cell is swappable (unless both empty)
    if (cell.seaweed || cell.garbageId > 0) return false;
    return cell.state === 'idle';
  }

  function canSwapAt(board, x, y) {
    if (board.lost) return false;
    if (x < 0 || x >= CONFIG.COLS - 1 || y < 0 || y >= CONFIG.ROWS) return false;
    if (isSwapOccupied(board, y, x) || isSwapOccupied(board, y, x + 1)) return false;

    var left = board.grid[y][x];
    var right = board.grid[y][x + 1];
    if (!left && !right) return false;
    if (!isCellSwappable(left) || !isCellSwappable(right)) return false;

    // Prevent swapping into an empty cell if a falling cell is immediately about to enter it
    var fromR = y - board.gravity;
    if (fromR >= 0 && fromR < CONFIG.ROWS) {
      if (!left && board.grid[fromR][x] && board.grid[fromR][x].state === 'falling') {
        return false;
      }
      if (!right && board.grid[fromR][x + 1] && board.grid[fromR][x + 1].state === 'falling') {
        return false;
      }
    }
    return true;
  }

  function trySwap(board) {
    var x = board.cursorX;
    var y = board.cursorY;
    if (!canSwapAt(board, x, y)) {
      if (!board.lost && x >= 0 && x < CONFIG.COLS - 1 && y >= 0 && y < CONFIG.ROWS) {
        var cL = board.grid[y][x];
        var cR = board.grid[y][x + 1];
        if ((cL && (cL.seaweed || cL.garbageId > 0)) || (cR && (cR.seaweed || cR.garbageId > 0))) {
          board.lastEvents.push({ type: 'swapBlocked', x: x, y: y });
        }
      }
      return false;
    }
    var left = board.grid[y][x];
    var right = board.grid[y][x + 1];
    if (left) {
      left.state = 'swapping';
      left.timer = CONFIG.SWAP_TICKS;
      left.swapDir = 1;
      left.chainFlag = false;
    }
    if (right) {
      right.state = 'swapping';
      right.timer = CONFIG.SWAP_TICKS;
      right.swapDir = -1;
      right.chainFlag = false;
    }
    board.activeSwaps.push({
      x: x,
      y: y,
      timer: CONFIG.SWAP_TICKS
    });
    board.lastEvents.push({ type: 'swapStart', x: x, y: y });
    return true;
  }

  // Mark cells that will move due to a gravity flip as chain-eligible
  function markGravityFlipMovers(board, newGravity) {
    for (var c = 0; c < CONFIG.COLS; c++) {
      var sawGap = false;
      if (newGravity === -1) {
        // Floating toward row 0
        for (var r = 0; r < CONFIG.ROWS; r++) {
          var cell = board.grid[r][c];
          if (!cell) {
            sawGap = true;
          } else if (sawGap && cell.state !== 'matching' && cell.state !== 'clearing') {
            cell.chainFlag = true;
          }
        }
      } else {
        // Falling toward row ROWS-1
        for (var r2 = CONFIG.ROWS - 1; r2 >= 0; r2--) {
          var cell2 = board.grid[r2][c];
          if (!cell2) {
            sawGap = true;
          } else if (sawGap && cell2.state !== 'matching' && cell2.state !== 'clearing') {
            cell2.chainFlag = true;
          }
        }
      }
    }
  }

  function tryTideFlip(board) {
    if (board.lost) return false;
    if (board.tideTimer > 0) return false;
    if (board.tideGauge < CONFIG.TIDE_GAUGE_MAX) return false;

    board.tideGauge = 0;
    board.tideTimer = CONFIG.TIDE_DURATION_TICKS;
    board.tideWaveTimer = CONFIG.TIDE_WAVE_TICKS;
    board.cheerAnimTimer = Math.max(board.cheerAnimTimer || 0, 32);
    board.gravity = -1;
    markGravityFlipMovers(board, -1);
    board.lastEvents.push({ type: 'tideFlipStart' });
    return true;
  }

  function getAutoRiseTicksPerRow(elapsedTicks) {
    var steps = Math.floor(elapsedTicks / CONFIG.RISE_SPEEDUP_INTERVAL_TICKS);
    var ticks = CONFIG.RISE_INITIAL_TICKS / Math.pow(1 + CONFIG.RISE_SPEEDUP_RATE, steps);
    return Math.max(CONFIG.RISE_MIN_TICKS, ticks);
  }

  function hasTopRowGlass(board) {
    for (var c = 0; c < CONFIG.COLS; c++) {
      var cell = board.grid[0][c];
      if (cell) {
        // If gravity is down and cell is actively falling/hovering out of row 0, don't count as ceiling-stuck
        if (board.gravity === 1 && (cell.state === 'falling' || cell.state === 'hover')) {
          continue;
        }
        return true;
      }
    }
    for (var i = 0; i < board.activeSwaps.length; i++) {
      if (board.activeSwaps[i].y === 0) return true;
    }
    return false;
  }

  function pushNextRow(board, isManual) {
    if (hasTopRowGlass(board)) return false;

    // Shift grid rows 1..ROWS-1 up to 0..ROWS-2
    for (var r = 0; r < CONFIG.ROWS - 1; r++) {
      board.grid[r] = board.grid[r + 1];
    }
    var newBottom = new Array(CONFIG.COLS);
    for (var c = 0; c < CONFIG.COLS; c++) {
      newBottom[c] = createCell(board.nextRow[c]);
    }
    board.grid[CONFIG.ROWS - 1] = newBottom;

    // Shift cursor and active swaps up by 1 row
    board.cursorY = Math.max(0, board.cursorY - 1);
    for (var i = 0; i < board.activeSwaps.length; i++) {
      board.activeSwaps[i].y = Math.max(0, board.activeSwaps[i].y - 1);
    }
    for (var j = 0; j < board.matchGroups.length; j++) {
      var cells = board.matchGroups[j].cells;
      for (var k = 0; k < cells.length; k++) {
        cells[k].r = Math.max(0, cells[k].r - 1);
      }
    }
    if (board.thawGroups) {
      for (var tj = 0; tj < board.thawGroups.length; tj++) {
        var tCells = board.thawGroups[tj].cells;
        for (var tk = 0; tk < tCells.length; tk++) {
          tCells[tk].r = Math.max(0, tCells[tk].r - 1);
        }
      }
    }

    if (board.rng) {
      board.nextRow = generateSafeRow(board.grid, board.rng, board.numTypes);
    }
    board.lastEvents.push({ type: 'rise', manual: Boolean(isManual) });
    return true;
  }

  function findMatches(board) {
    var matched = [];
    var seen = [];
    for (var r = 0; r < CONFIG.ROWS; r++) {
      seen[r] = new Array(CONFIG.COLS);
    }

    function eligible(r, c) {
      var cell = board.grid[r][c];
      return cell !== null && cell.state === 'idle' && !cell.seaweed && !(cell.garbageId > 0);
    }

    // Horizontal runs
    for (var hr = 0; hr < CONFIG.ROWS; hr++) {
      var hc = 0;
      while (hc < CONFIG.COLS) {
        if (!eligible(hr, hc)) {
          hc++;
          continue;
        }
        var t = board.grid[hr][hc].type;
        var end = hc + 1;
        while (end < CONFIG.COLS && eligible(hr, end) && board.grid[hr][end].type === t) {
          end++;
        }
        if (end - hc >= 3) {
          for (var k = hc; k < end; k++) {
            seen[hr][k] = true;
          }
        }
        hc = end;
      }
    }

    // Vertical runs
    for (var vc = 0; vc < CONFIG.COLS; vc++) {
      var vr = 0;
      while (vr < CONFIG.ROWS) {
        if (!eligible(vr, vc)) {
          vr++;
          continue;
        }
        var vt = board.grid[vr][vc].type;
        var vend = vr + 1;
        while (vend < CONFIG.ROWS && eligible(vend, vc) && board.grid[vend][vc].type === vt) {
          vend++;
        }
        if (vend - vr >= 3) {
          for (var m = vr; m < vend; m++) {
            seen[m][vc] = true;
          }
        }
        vr = vend;
      }
    }

    for (var rr = 0; rr < CONFIG.ROWS; rr++) {
      for (var cc = 0; cc < CONFIG.COLS; cc++) {
        if (seen[rr][cc]) {
          matched.push({ r: rr, c: cc });
        }
      }
    }
    return matched;
  }

  function stepSwaps(board) {
    var remaining = [];
    for (var i = 0; i < board.activeSwaps.length; i++) {
      var sw = board.activeSwaps[i];
      sw.timer--;
      var left = board.grid[sw.y][sw.x];
      var right = board.grid[sw.y][sw.x + 1];
      if (sw.timer > 0) {
        if (left) left.timer = sw.timer;
        if (right) right.timer = sw.timer;
        remaining.push(sw);
      } else {
        // Complete swap
        board.grid[sw.y][sw.x] = right;
        board.grid[sw.y][sw.x + 1] = left;
        if (left) {
          left.state = 'idle';
          left.timer = 0;
          left.swapDir = 0;
          left.chainFlag = false;
        }
        if (right) {
          right.state = 'idle';
          right.timer = 0;
          right.swapDir = 0;
          right.chainFlag = false;
        }
        board.lastEvents.push({ type: 'swapComplete', x: sw.x, y: sw.y });
      }
    }
    board.activeSwaps = remaining;
  }

  function stepMatchGroups(board, clearAffectedCols) {
    var remaining = [];
    for (var i = 0; i < board.matchGroups.length; i++) {
      var mg = board.matchGroups[i];
      if (mg.phase === 'matching') {
        mg.timer--;
        for (var a = 0; a < mg.cells.length; a++) {
          var ac = board.grid[mg.cells[a].r][mg.cells[a].c];
          if (ac) ac.timer = mg.timer;
        }
        if (mg.timer <= 0) {
          mg.phase = 'clearing';
          mg.timer = 0;
          mg.poppedCount = 0;
          for (var b = 0; b < mg.cells.length; b++) {
            var bc = board.grid[mg.cells[b].r][mg.cells[b].c];
            if (bc) {
              bc.state = 'clearing';
              bc.timer = 0;
            }
          }
        }
        remaining.push(mg);
      } else {
        mg.timer++;
        while (mg.poppedCount < mg.cells.length &&
               mg.timer >= (mg.poppedCount + 1) * CONFIG.POP_INTERVAL_TICKS) {
          var pos = mg.cells[mg.poppedCount];
          var cell = board.grid[pos.r][pos.c];
          if (cell) {
            cell.popped = true;
          }
          if (board.tideTimer === 0) {
            board.tideGauge = Math.min(CONFIG.TIDE_GAUGE_MAX, board.tideGauge + 1);
          }
          board.totalCleared++;
          board.lastEvents.push({
            type: 'pop',
            r: pos.r,
            c: pos.c,
            typeId: cell ? cell.type : 0,
            chain: mg.chain,
            index: mg.poppedCount
          });
          mg.poppedCount++;
        }

        if (mg.poppedCount >= mg.cells.length) {
          // Remove all cells in group, unwrap adjacent seaweed, & trigger full 1-row garbage bar thaw!
          var unwrapped = 0;
          var triggeredBars = {};
          var triggeredBarList = [];
          var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
          for (var d = 0; d < mg.cells.length; d++) {
            var p = mg.cells[d];
            board.grid[p.r][p.c] = null;
            clearAffectedCols[p.c] = true;
            for (var n = 0; n < dirs.length; n++) {
              var nr = p.r + dirs[n][0];
              var nc = p.c + dirs[n][1];
              if (nr >= 0 && nr < CONFIG.ROWS && nc >= 0 && nc < CONFIG.COLS) {
                var neighbor = board.grid[nr][nc];
                if (neighbor && neighbor.garbageId > 0) {
                  if (neighbor.state !== 'thawing' && !triggeredBars[neighbor.garbageId]) {
                    triggeredBars[neighbor.garbageId] = true;
                    triggeredBarList.push(neighbor.garbageId);
                  }
                } else if (neighbor && neighbor.seaweed) {
                  neighbor.seaweed = false;
                  unwrapped++;
                  board.lastEvents.push({ type: 'seaweedUnwrap', r: nr, c: nc });
                }
              }
            }
          }

          // Start Panel-de-Pon style full-bar thaw for every touched garbage bar (staggered bottom-to-top)
          var flashTicks = CONFIG.GARBAGE_THAW_FLASH_TICKS || 42;
          var rowStagger = CONFIG.GARBAGE_THAW_ROW_STAGGER_TICKS || 24;
          var barEntries = [];
          for (var tb = 0; tb < triggeredBarList.length; tb++) {
            var gid = triggeredBarList[tb];
            var barCells = [];
            for (var gr = 0; gr < CONFIG.ROWS; gr++) {
              for (var gc = 0; gc < CONFIG.COLS; gc++) {
                var bcCell = board.grid[gr][gc];
                if (bcCell && bcCell.garbageId === gid) {
                  barCells.push({ r: gr, c: gc });
                }
              }
            }
            if (barCells.length > 0) {
              barEntries.push({
                gid: gid,
                cells: barCells,
                row: barCells[0].r
              });
            }
          }
          barEntries.sort(function (a, b) {
            return board.gravity === -1 ? (a.row - b.row) : (b.row - a.row);
          });
          for (var bi = 0; bi < barEntries.length; bi++) {
            var entry = barEntries[bi];
            var entryFlash = flashTicks + bi * rowStagger;
            for (var ci = 0; ci < entry.cells.length; ci++) {
              var posCell = board.grid[entry.cells[ci].r][entry.cells[ci].c];
              if (posCell) {
                posCell.state = 'thawing';
                posCell.timer = entryFlash;
                posCell.thawOpened = false;
                posCell.chainFlag = false;
              }
            }
            board.thawGroups.push({
              garbageId: entry.gid,
              cells: entry.cells,
              phase: 'flashing',
              timer: entryFlash,
              maxFlash: entryFlash,
              openedCount: 0,
              justStarted: true
            });
            unwrapped += entry.cells.length;
            board.cheerAnimTimer = Math.max(board.cheerAnimTimer || 0, 28);
            board.lastEvents.push({
              type: 'garbageThawStart',
              garbageId: entry.gid,
              count: entry.cells.length,
              r: entry.row,
              cStart: entry.cells[0].c,
              cEnd: entry.cells[entry.cells.length - 1].c
            });
          }

          if (unwrapped > 0) {
            board.lastEvents.push({ type: 'seaweedUnwrapTotal', count: unwrapped });
          }
        } else {
          remaining.push(mg);
        }
      }
    }
    board.matchGroups = remaining;
  }

  function completeThawGroup(board, tg) {
    for (var d = 0; d < tg.cells.length; d++) {
      var p = tg.cells[d];
      var fc = board.grid[p.r][p.c];
      if (fc && fc.garbageId === tg.garbageId) {
        fc.garbageId = 0;
        fc.seaweed = false;
        fc.thawOpened = false;
        fc.state = 'idle';
        fc.timer = 0;
        fc.chainFlag = true;
      }
    }
    board.lastEvents.push({
      type: 'garbageThawComplete',
      garbageId: tg.garbageId,
      count: tg.cells.length
    });
  }

  function stepThawGroups(board) {
    if (!board.thawGroups || board.thawGroups.length === 0) return;
    var stepTicks = CONFIG.GARBAGE_THAW_STEP_TICKS || 10;
    var settleTicks = CONFIG.GARBAGE_THAW_SETTLE_TICKS !== undefined ? CONFIG.GARBAGE_THAW_SETTLE_TICKS : 26;
    var remaining = [];
    for (var i = 0; i < board.thawGroups.length; i++) {
      var tg = board.thawGroups[i];
      if (tg.justStarted) {
        tg.justStarted = false;
        remaining.push(tg);
        continue;
      }
      if (tg.phase === 'flashing') {
        tg.timer--;
        for (var a = 0; a < tg.cells.length; a++) {
          var ac = board.grid[tg.cells[a].r][tg.cells[a].c];
          if (ac) ac.timer = tg.timer;
        }
        if (tg.timer <= 0) {
          tg.phase = 'opening';
          tg.timer = 0;
          tg.openedCount = 0;
        }
        remaining.push(tg);
      } else if (tg.phase === 'opening') {
        tg.timer++;
        while (tg.openedCount < tg.cells.length &&
               tg.timer >= (tg.openedCount + 1) * stepTicks) {
          var pos = tg.cells[tg.openedCount];
          var cell = board.grid[pos.r][pos.c];
          if (cell) {
            cell.thawOpened = true;
          }
          board.lastEvents.push({
            type: 'garbageThawPop',
            r: pos.r,
            c: pos.c,
            typeId: cell ? cell.type : 0,
            index: tg.openedCount,
            total: tg.cells.length
          });
          tg.openedCount++;
        }
        if (tg.openedCount >= tg.cells.length) {
          if (settleTicks > 0) {
            tg.phase = 'settling';
            tg.timer = settleTicks;
            for (var s = 0; s < tg.cells.length; s++) {
              var sc = board.grid[tg.cells[s].r][tg.cells[s].c];
              if (sc) sc.timer = settleTicks;
            }
            remaining.push(tg);
          } else {
            completeThawGroup(board, tg);
          }
        } else {
          remaining.push(tg);
        }
      } else {
        tg.timer--;
        for (var h = 0; h < tg.cells.length; h++) {
          var hc = board.grid[tg.cells[h].r][tg.cells[h].c];
          if (hc) hc.timer = tg.timer;
        }
        if (tg.timer <= 0) {
          completeThawGroup(board, tg);
        } else {
          remaining.push(tg);
        }
      }
    }
    board.thawGroups = remaining;
  }

  function stepGravity(board, clearAffectedCols) {
    var g = board.gravity;
    var rStart = g === 1 ? CONFIG.ROWS - 1 : 0;
    var rEnd = g === 1 ? -1 : CONFIG.ROWS;
    var rStep = g === 1 ? -1 : 1;

    function isSupportedAt(r, c) {
      var nr = r + g;
      if (nr < 0 || nr >= CONFIG.ROWS) return true;
      if (isSwapOccupied(board, nr, c)) return true;
      var below = board.grid[nr][c];
      if (!below) return false;
      return below.state === 'idle' ||
             below.state === 'matching' ||
             below.state === 'clearing' ||
             below.state === 'thawing' ||
             below.state === 'swapping';
    }

    // Outer loop over rows (from bottom to top under normal gravity) so rigid 1-row garbage bars
    // and single stones settle seamlessly in exact cascade order without tearing!
    for (var r = rStart; r !== rEnd; r += rStep) {
      var processedBars = {};
      for (var c = 0; c < CONFIG.COLS; c++) {
        var cell = board.grid[r][c];
        if (!cell) continue;
        if (cell.state === 'matching' || cell.state === 'clearing' ||
            cell.state === 'swapping' || cell.state === 'thawing') {
          continue;
        }

        // Rigid 1-row garbage bar physics: falls as one unified slab only when ALL columns under it are clear
        if (cell.garbageId > 0) {
          var gid = cell.garbageId;
          if (processedBars[gid]) continue;
          processedBars[gid] = true;

          var barCols = [];
          for (var bc = c; bc < CONFIG.COLS; bc++) {
            var bCell = board.grid[r][bc];
            if (bCell && bCell.garbageId === gid) {
              barCols.push(bc);
            }
          }

          var barSupported = false;
          var nextBarR = r + g;
          var barCanMove = (nextBarR >= 0 && nextBarR < CONFIG.ROWS);
          for (var bi = 0; bi < barCols.length; bi++) {
            var colIdx = barCols[bi];
            if (isSupportedAt(r, colIdx)) barSupported = true;
            if (barCanMove && (board.grid[nextBarR][colIdx] !== null || isSwapOccupied(board, nextBarR, colIdx))) {
              barCanMove = false;
            }
          }

          if (cell.state === 'idle') {
            if (!barSupported) {
              for (var s1 = 0; s1 < barCols.length; s1++) {
                var c1 = board.grid[r][barCols[s1]];
                c1.state = 'hover';
                c1.timer = CONFIG.FALL_DELAY_TICKS;
              }
            }
          } else if (cell.state === 'hover') {
            if (barSupported) {
              for (var s2 = 0; s2 < barCols.length; s2++) {
                var c2 = board.grid[r][barCols[s2]];
                c2.state = 'idle';
                c2.timer = 0;
              }
            } else {
              var newTimer = cell.timer - 1;
              if (newTimer > 0) {
                for (var s3 = 0; s3 < barCols.length; s3++) {
                  board.grid[r][barCols[s3]].timer = newTimer;
                }
              } else if (barCanMove) {
                var landedAfterHover = false;
                for (var s4 = 0; s4 < barCols.length; s4++) {
                  var mvCol = barCols[s4];
                  var mvCell = board.grid[r][mvCol];
                  mvCell.state = 'falling';
                  mvCell.timer = 0;
                  board.grid[nextBarR][mvCol] = mvCell;
                  board.grid[r][mvCol] = null;
                }
                for (var s4c = 0; s4c < barCols.length; s4c++) {
                  if (isSupportedAt(nextBarR, barCols[s4c])) {
                    landedAfterHover = true;
                    break;
                  }
                }
                if (landedAfterHover) {
                  for (var s4l = 0; s4l < barCols.length; s4l++) {
                    board.grid[nextBarR][barCols[s4l]].state = 'idle';
                  }
                  board.lastEvents.push({
                    type: 'garbageLand',
                    r: nextBarR,
                    cStart: barCols[0],
                    cEnd: barCols[barCols.length - 1],
                    width: barCols.length
                  });
                }
              } else {
                for (var s5 = 0; s5 < barCols.length; s5++) {
                  var stCell = board.grid[r][barCols[s5]];
                  stCell.state = 'idle';
                  stCell.timer = 0;
                }
                board.lastEvents.push({
                  type: 'garbageLand',
                  r: r,
                  cStart: barCols[0],
                  cEnd: barCols[barCols.length - 1],
                  width: barCols.length
                });
              }
            }
          } else if (cell.state === 'falling') {
            if (barCanMove) {
              var landedAfterFall = false;
              for (var s6 = 0; s6 < barCols.length; s6++) {
                var fmCol = barCols[s6];
                var fmCell = board.grid[r][fmCol];
                board.grid[nextBarR][fmCol] = fmCell;
                board.grid[r][fmCol] = null;
              }
              for (var s6c = 0; s6c < barCols.length; s6c++) {
                if (isSupportedAt(nextBarR, barCols[s6c])) {
                  landedAfterFall = true;
                  break;
                }
              }
              if (landedAfterFall) {
                for (var s6l = 0; s6l < barCols.length; s6l++) {
                  board.grid[nextBarR][barCols[s6l]].state = 'idle';
                }
                board.lastEvents.push({
                  type: 'garbageLand',
                  r: nextBarR,
                  cStart: barCols[0],
                  cEnd: barCols[barCols.length - 1],
                  width: barCols.length
                });
              }
            } else {
              for (var s7 = 0; s7 < barCols.length; s7++) {
                board.grid[r][barCols[s7]].state = 'idle';
              }
              board.lastEvents.push({
                type: 'garbageLand',
                r: r,
                cStart: barCols[0],
                cEnd: barCols[barCols.length - 1],
                width: barCols.length
              });
            }
          }
          continue;
        }

        // Standard individual gemstone gravity
        var colHasClearChain = Boolean(clearAffectedCols[c]);
        var supported = isSupportedAt(r, c);
        if (cell.state === 'idle') {
          if (!supported) {
            cell.state = 'hover';
            cell.timer = CONFIG.FALL_DELAY_TICKS;
            if (colHasClearChain) {
              cell.chainFlag = true;
            } else {
              var nrCheck = r + g;
              if (nrCheck >= 0 && nrCheck < CONFIG.ROWS &&
                  board.grid[nrCheck][c] && board.grid[nrCheck][c].chainFlag) {
                cell.chainFlag = true;
              }
            }
          }
        } else if (cell.state === 'hover') {
          if (supported) {
            cell.state = 'idle';
            cell.timer = 0;
          } else {
            cell.timer--;
            if (cell.timer <= 0) {
              cell.state = 'falling';
              cell.timer = 0;
              var targetR = r + g;
              if (targetR >= 0 && targetR < CONFIG.ROWS &&
                  board.grid[targetR][c] === null && !isSwapOccupied(board, targetR, c)) {
                board.grid[targetR][c] = cell;
                board.grid[r][c] = null;
                if (isSupportedAt(targetR, c)) {
                  cell.state = 'idle';
                  board.lastEvents.push({ type: 'land', r: targetR, c: c });
                }
              } else if (isSupportedAt(r, c)) {
                cell.state = 'idle';
                board.lastEvents.push({ type: 'land', r: r, c: c });
              }
            }
          }
        } else if (cell.state === 'falling') {
          var nextR = r + g;
          if (nextR >= 0 && nextR < CONFIG.ROWS &&
              board.grid[nextR][c] === null && !isSwapOccupied(board, nextR, c)) {
            board.grid[nextR][c] = cell;
            board.grid[r][c] = null;
            if (isSupportedAt(nextR, c)) {
              cell.state = 'idle';
              board.lastEvents.push({ type: 'land', r: nextR, c: c });
            }
          } else {
            cell.state = 'idle';
            board.lastEvents.push({ type: 'land', r: r, c: c });
          }
        }
      }
    }
  }

  function stepMatches(board) {
    var matched = findMatches(board);
    var emittedAttack = 0;
    if (matched.length > 0) {
      var hasChainFlag = false;
      for (var i = 0; i < matched.length; i++) {
        var cell = board.grid[matched[i].r][matched[i].c];
        if (cell && cell.chainFlag) {
          hasChainFlag = true;
          break;
        }
      }

      var prevChain = board.chainCount;
      if (hasChainFlag) {
        board.chainCount = board.chainCount === 0 ? 2 : board.chainCount + 1;
      } else if (board.chainCount === 0) {
        board.chainCount = 1;
      }
      if (board.chainCount > board.maxChainSeen) {
        board.maxChainSeen = board.chainCount;
      }

      var simAtk = calcSimAttack(matched.length);
      var chainAtkDelta = hasChainFlag
        ? (calcChainAttack(board.chainCount) - calcChainAttack(prevChain))
        : 0;
      emittedAttack = simAtk + chainAtkDelta;
      board.lastClearAttack = emittedAttack;
      if (emittedAttack > 0) {
        board.totalAttackSent += emittedAttack;
        var atkStr = (emittedAttack >= 4 || board.chainCount >= 3) ? 3 : (emittedAttack >= 2 ? 2 : 1);
        board.expressionState = 'attack';
        board.expressionTimer = atkStr >= 3 ? 56 : 46;
        board.attackAnimTimer = atkStr >= 3 ? 52 : (atkStr === 2 ? 46 : 40);
        board.attackStrength = Math.max(board.attackStrength || 0, atkStr);

        // Extend STOP timer on offensive clears (4+ simultaneous or 2+ chain)
        if (!board.isSimulation) {
          var atTop = hasTopRowGlass(board);
          var pinch = atTop || isBoardPinch(board);
          var stopAdd = calcStopTicks(matched.length, board.chainCount, hasChainFlag, atTop, pinch);
          if (stopAdd > 0) {
            var maxStop = CONFIG.STOP_MAX_TICKS || 900;
            board.stopTimer = Math.min(maxStop, (board.stopTimer || 0) + stopAdd);
            board.lastEvents.push({
              type: 'stopExtend',
              addedTicks: stopAdd,
              totalTicks: board.stopTimer
            });
          }
        }
      } else {
        board.cheerAnimTimer = Math.max(board.cheerAnimTimer || 0, 24);
      }

      var groupId = board.nextMatchGroupId++;
      for (var j = 0; j < matched.length; j++) {
        var mc = board.grid[matched[j].r][matched[j].c];
        mc.state = 'matching';
        mc.timer = CONFIG.FLASH_TICKS;
        mc.chainFlag = false;
        mc.popped = false;
        mc.matchGroupId = groupId;
      }

      board.matchGroups.push({
        id: groupId,
        cells: matched,
        phase: 'matching',
        timer: CONFIG.FLASH_TICKS,
        poppedCount: 0,
        chain: board.chainCount,
        attackValue: emittedAttack
      });

      board.lastEvents.push({
        type: 'match',
        count: matched.length,
        chain: board.chainCount,
        attackValue: emittedAttack
      });
    }
    return emittedAttack;
  }

  function stepChainResetAndCleanup(board) {
    var anyMoving = false;
    for (var r = 0; r < CONFIG.ROWS; r++) {
      for (var c = 0; c < CONFIG.COLS; c++) {
        var cell = board.grid[r][c];
        if (!cell) continue;
        if (cell.state === 'idle') {
          // Idle cells have already been checked by stepMatches this tick
          cell.chainFlag = false;
        } else if (cell.state === 'hover' || cell.state === 'falling' || cell.state === 'thawing') {
          anyMoving = true;
        }
      }
    }
    if (!anyMoving && board.matchGroups.length === 0 && (!board.thawGroups || board.thawGroups.length === 0)) {
      board.chainCount = 0;
    }
  }

  // Spawn one contiguous 1-row Panel-de-Pon garbage bar at row 0 without ever touching existing blocks
  function spawnGarbageBar(board, reqWidth) {
    if (board.lost) return 0;
    var w = Math.max(2, Math.min(CONFIG.COLS, reqWidth || CONFIG.COLS));

    // Find all contiguous empty runs at row 0
    var runs = [];
    var c = 0;
    while (c < CONFIG.COLS) {
      if (board.grid[0][c] === null && !isSwapOccupied(board, 0, c)) {
        var start = c;
        while (c < CONFIG.COLS && board.grid[0][c] === null && !isSwapOccupied(board, 0, c)) {
          c++;
        }
        runs.push({ start: start, len: c - start });
      } else {
        c++;
      }
    }
    if (runs.length === 0) return 0;

    // Prefer placements that fit the full requested width; otherwise fit the widest empty span (>= 2)
    var placements = [];
    var actualW = w;
    for (var i = 0; i < runs.length; i++) {
      if (runs[i].len >= w) {
        for (var s = runs[i].start; s <= runs[i].start + runs[i].len - w; s++) {
          placements.push(s);
        }
      }
    }
    var chosenStart = 0;
    if (placements.length > 0) {
      chosenStart = board.rng ? placements[board.rng.nextInt(placements.length)] : placements[0];
    } else {
      var bestRun = runs[0];
      for (var j = 1; j < runs.length; j++) {
        if (runs[j].len > bestRun.len) bestRun = runs[j];
      }
      if (bestRun.len < 2) return 0;
      actualW = bestRun.len;
      chosenStart = bestRun.start;
    }

    var gid = board.nextGarbageId++;
    var barTypes = generateSafeBarTypes(actualW, board.rng, board.numTypes);

    // Check whether any column directly below row 0 already supports this rigid bar
    var supportedBelow = false;
    for (var k = 0; k < actualW; k++) {
      var col = chosenStart + k;
      var below = board.grid[1][col];
      if (isSwapOccupied(board, 1, col) || (below !== null && below.state !== 'falling')) {
        supportedBelow = true;
        break;
      }
    }

    for (var m = 0; m < actualW; m++) {
      var bCol = chosenStart + m;
      board.grid[0][bCol] = createCell(barTypes[m], {
        seaweed: true,
        garbageId: gid,
        state: supportedBelow ? 'idle' : 'falling',
        timer: 0,
        chainFlag: false
      });
    }

    board.lastEvents.push({
      type: 'garbageBarSpawn',
      garbageId: gid,
      cStart: chosenStart,
      cEnd: chosenStart + actualW - 1,
      width: actualW
    });
    if (supportedBelow) {
      board.lastEvents.push({
        type: 'garbageLand',
        r: 0,
        cStart: chosenStart,
        cEnd: chosenStart + actualW - 1,
        width: actualW
      });
    }
    return actualW;
  }

  function stepPendingGarbageBars(board) {
    if (board.isSimulation || board.lost) return;
    if (!board.pendingGarbageBars || board.pendingGarbageBars.length === 0) return;
    if (board.tideTimer > 0 || board.matchGroups.length > 0 || (board.thawGroups && board.thawGroups.length > 0)) return;

    var nextBar = board.pendingGarbageBars[0];
    var placedW = spawnGarbageBar(board, nextBar.width);
    if (placedW > 0) {
      board.pendingGarbageBars.shift();
    }
  }

  function applyAttackToBoard(board, attackValue) {
    if (attackValue <= 0 || board.lost) return { swellRows: 0, seaweedAdded: 0, barsQueued: 0, barWidths: [] };

    // Convert attack value into Panel-de-Pon style 1-row garbage bars (never altering existing blocks!)
    var barWidths = calcGarbageBarsForAttack(attackValue);
    var maxPending = CONFIG.GARBAGE_MAX_PENDING || 6;
    var spawnedNow = 0;

    for (var i = 0; i < barWidths.length; i++) {
      if (i === 0) {
        var wPlaced = spawnGarbageBar(board, barWidths[i]);
        if (wPlaced > 0) {
          spawnedNow += wPlaced;
        } else if (board.pendingGarbageBars.length < maxPending) {
          board.pendingGarbageBars.push({ width: barWidths[i] });
        }
      } else if (board.pendingGarbageBars.length < maxPending) {
        board.pendingGarbageBars.push({ width: barWidths[i] });
      }
    }

    // Heavy attacks (4+) still trigger dramatic impact shake without shifting/scrambling existing rows
    var swellImpact = Math.min(CONFIG.MAX_SWELL_ROWS, Math.floor(attackValue / CONFIG.ATTACK_PER_SWELL));
    if (swellImpact > 0) {
      board.swellShakeTimer = CONFIG.SWELL_SHAKE_TICKS;
      board.lastEvents.push({ type: 'swell', rows: 0, requested: swellImpact });
    }
    if (spawnedNow > 0 || barWidths.length > 0) {
      board.lastEvents.push({ type: 'seaweedAdded', count: spawnedNow, bars: barWidths.length });
    }
    if (spawnedNow > 0 || swellImpact > 0 || barWidths.length > 0) {
      board.damageTimer = 48;
      board.damageStrength = Math.min(3, Math.max(1, Math.ceil(attackValue / 2)));
      board.lastEvents.push({ type: 'damage', value: attackValue, seaweed: spawnedNow, bars: barWidths.length, swell: 0 });
    }
    return { swellRows: 0, seaweedAdded: spawnedNow, barsQueued: barWidths.length, barWidths: barWidths };
  }

  // Step a single board by 1 tick (60Hz). Returns emitted attack value for this tick.
  function stepBoard(board, input) {
    input = input || {};
    board.lastEvents = [];
    board.lastClearAttack = 0;

    if (board.lost) return 0;

    // 1. Handle player/CPU inputs
    var prevCX = board.cursorX;
    var prevCY = board.cursorY;
    if (input.dx) {
      board.cursorX = Math.max(0, Math.min(CONFIG.COLS - 2, board.cursorX + input.dx));
    }
    if (input.dy) {
      board.cursorY = Math.max(0, Math.min(CONFIG.ROWS - 1, board.cursorY + input.dy));
    }
    if (board.cursorX !== prevCX || board.cursorY !== prevCY) {
      board.lastEvents.push({ type: 'move' });
    }
    if (input.swap) {
      trySwap(board);
    }
    if (input.tideFlip) {
      tryTideFlip(board);
    }

    // 2. Tide-flip & animation timers
    if (board.tideWaveTimer > 0) {
      board.tideWaveTimer--;
    }
    if (board.swellShakeTimer > 0) {
      board.swellShakeTimer--;
    }
    if (board.attackAnimTimer > 0) {
      board.attackAnimTimer--;
      if (board.attackAnimTimer === 0) {
        board.attackStrength = 0;
      }
    }
    if (board.counterAnimTimer > 0) {
      board.counterAnimTimer--;
    }
    if (board.cheerAnimTimer > 0) {
      board.cheerAnimTimer--;
    }
    if (board.damageTimer > 0) {
      board.damageTimer--;
      if (board.damageTimer === 0) {
        board.damageStrength = 0;
      }
    }
    if (board.expressionTimer > 0) {
      board.expressionTimer--;
      if (board.expressionTimer === 0) {
        board.expressionState = 'normal';
      }
    }
    if (board.tideTimer > 0) {
      board.tideTimer--;
      if (board.tideTimer === 0) {
        board.gravity = 1;
        board.tideWaveTimer = CONFIG.TIDE_WAVE_TICKS;
        markGravityFlipMovers(board, 1);
        board.lastEvents.push({ type: 'tideFlipEnd' });
      }
    }

    // 3. Active swaps
    stepSwaps(board);

    // 4. Match groups (flashing -> popping -> removal & seaweed/garbage-bar thaw trigger)
    var hadMatchGroups = board.matchGroups.length > 0;
    var hadThawGroups = board.thawGroups && board.thawGroups.length > 0;
    var clearAffectedCols = {};
    stepMatchGroups(board, clearAffectedCols);

    // 4b. Thawing garbage bars (flash -> left-to-right reveal -> live chain-eligible stones)
    stepThawGroups(board);

    // 5. Gravity, hover, and falling (both rigid 1-row garbage bars and individual stones)
    stepGravity(board, clearAffectedCols);

    // 6. Match detection
    var emittedAttack = stepMatches(board);

    // 7. Clear stale chain flags on settled idle cells & reset chain if board is quiet
    stepChainResetAndCleanup(board);

    // 7b. Drop next queued 1-row garbage bar once row 0 has space
    stepPendingGarbageBars(board);

    // 8. Rising, STOP freeze & ceiling danger timer (skipped in simulation mode)
    // Active clears, thawing bars, and in-flight chains pause both STOP decay and rising
    var isClearing = hadMatchGroups || hadThawGroups || board.matchGroups.length > 0 ||
      (board.thawGroups && board.thawGroups.length > 0) || board.chainCount > 0;
    var isTideFlip = board.tideTimer > 0;
    if (!board.isSimulation) {
      if (!isTideFlip && !isClearing) {
        if (hasTopRowGlass(board)) {
          board.riseProgress = 0;
          if (board.stopTimer > 0) {
            // STOP freezes ceiling game-over countdown so offensive clears extend survival!
            board.stopTimer--;
          } else {
            board.dangerTimer++;
            if (board.dangerTimer >= CONFIG.DANGER_GRACE_TICKS) {
              board.lost = true;
              board.lastEvents.push({ type: 'lose' });
            }
          }
        } else {
          board.dangerTimer = 0;
          if (!input.disableRise) {
            if (input.raise) {
              // Intentional manual raise cancels STOP early when not touching ceiling
              board.stopTimer = 0;
            }
            if (board.stopTimer > 0) {
              board.stopTimer--;
            } else {
              var autoTicks = getAutoRiseTicksPerRow(board.elapsedTicks);
              var delta;
              if (board.riseSpeed && board.riseSpeed !== 'normal') {
                delta = input.raise
                  ? (1 / (board.manualRiseTicks || CONFIG.MANUAL_RISE_TICKS))
                  : ((board.riseRateMultiplier || 1) / autoTicks);
              } else {
                delta = input.raise ? (1 / CONFIG.MANUAL_RISE_TICKS) : (1 / autoTicks);
              }
              board.riseProgress += delta;
              if (board.riseProgress >= 1) {
                board.riseProgress = 0;
                pushNextRow(board, Boolean(input.raise));
              }
            }
          }
        }
      } else if (!isTideFlip && !hasTopRowGlass(board)) {
        board.dangerTimer = 0;
      }
    }

    board.elapsedTicks++;
    return emittedAttack;
  }

  function isBoardPinch(board) {
    if (board.dangerTimer > 0) return true;
    for (var r = 0; r <= CONFIG.PINCH_TOP_ROW; r++) {
      for (var c = 0; c < CONFIG.COLS; c++) {
        if (board.grid[r][c]) return true;
      }
    }
    return false;
  }

  function getBoardHeight(board) {
    for (var r = 0; r < CONFIG.ROWS; r++) {
      for (var c = 0; c < CONFIG.COLS; c++) {
        if (board.grid[r][c]) {
          return CONFIG.ROWS - r;
        }
      }
    }
    return 0;
  }

  function getColumnHeight(board, col) {
    for (var r = 0; r < CONFIG.ROWS; r++) {
      if (board.grid[r][col]) {
        return CONFIG.ROWS - r;
      }
    }
    return 0;
  }

  function isBoardQuiet(board) {
    if (board.matchGroups.length > 0 || board.activeSwaps.length > 0) return false;
    if (board.thawGroups && board.thawGroups.length > 0) return false;
    if (board.pendingGarbageBars && board.pendingGarbageBars.length > 0) return false;
    for (var r = 0; r < CONFIG.ROWS; r++) {
      for (var c = 0; c < CONFIG.COLS; c++) {
        var cell = board.grid[r][c];
        if (cell && cell.state !== 'idle') return false;
      }
    }
    return true;
  }

  // Offset attacks between two boards and advance incoming timers
  function resolveAttackExchange(b0, atk0, b1, atk1) {
    // First, each player's outgoing attack offsets their own pending incoming attack
    if (atk0 > 0 && b0.incomingAttack > 0) {
      var cancel0 = Math.min(atk0, b0.incomingAttack);
      b0.incomingAttack -= cancel0;
      atk0 -= cancel0;
      if (b0.incomingAttack === 0) b0.incomingTimer = 0;
      b0.counterAnimTimer = Math.max(b0.counterAnimTimer || 0, 28);
      b0.lastEvents.push({ type: 'offset', value: cancel0 });
    }
    if (atk1 > 0 && b1.incomingAttack > 0) {
      var cancel1 = Math.min(atk1, b1.incomingAttack);
      b1.incomingAttack -= cancel1;
      atk1 -= cancel1;
      if (b1.incomingAttack === 0) b1.incomingTimer = 0;
      b1.counterAnimTimer = Math.max(b1.counterAnimTimer || 0, 28);
      b1.lastEvents.push({ type: 'offset', value: cancel1 });
    }

    // Second, simultaneous outgoing attacks cancel each other
    if (atk0 > 0 && atk1 > 0) {
      var mutual = Math.min(atk0, atk1);
      atk0 -= mutual;
      atk1 -= mutual;
      b0.counterAnimTimer = Math.max(b0.counterAnimTimer || 0, 28);
      b1.counterAnimTimer = Math.max(b1.counterAnimTimer || 0, 28);
      b0.lastEvents.push({ type: 'offset', value: mutual });
      b1.lastEvents.push({ type: 'offset', value: mutual });
    }

    // Third, remaining outgoing attacks go to opponent's incoming warning queue
    if (atk0 > 0) {
      if (b1.incomingAttack === 0) {
        b1.incomingTimer = CONFIG.ATTACK_WARNING_TICKS;
      }
      b1.incomingAttack += atk0;
      b1.lastEvents.push({ type: 'incomingQueued', value: atk0, total: b1.incomingAttack });
    }
    if (atk1 > 0) {
      if (b0.incomingAttack === 0) {
        b0.incomingTimer = CONFIG.ATTACK_WARNING_TICKS;
      }
      b0.incomingAttack += atk1;
      b0.lastEvents.push({ type: 'incomingQueued', value: atk1, total: b0.incomingAttack });
    }

    // Fourth, advance incoming timers and deliver when ready
    var boards = [b0, b1];
    for (var i = 0; i < 2; i++) {
      var b = boards[i];
      if (b.incomingAttack > 0) {
        if (b.incomingTimer > 0) {
          b.incomingTimer--;
        }
        if (b.incomingTimer === 0 && b.matchGroups.length === 0 &&
            (!b.thawGroups || b.thawGroups.length === 0) && b.tideTimer === 0) {
          var val = b.incomingAttack;
          b.incomingAttack = 0;
          applyAttackToBoard(b, val);
        }
      }
    }
  }

  // Create a Best-of-3 match (2本先取)
  function createMatch(options) {
    options = options || {};
    var seed = options.seed !== undefined ? options.seed : 12345;
    var numTypes = options.numTypes || CONFIG.NORMAL_TYPES;
    var targetWins = options.targetWins || CONFIG.TARGET_WINS;
    var countdownTicks = options.countdownTicks !== undefined ? options.countdownTicks : 0;

    var match = {
      seed: seed >>> 0,
      numTypes: numTypes,
      targetWins: targetWins,
      countdownDefault: countdownTicks,
      riseSpeeds: options.riseSpeeds ? [options.riseSpeeds[0] || 'normal', options.riseSpeeds[1] || 'normal'] : ['normal', 'normal'],
      round: 1,
      wins: [0, 0],
      boards: [null, null],
      phase: 'countdown', // 'countdown' | 'playing' | 'roundOver' | 'matchOver'
      phaseTimer: 0,
      roundWinner: -1,    // 0, 1, or -1 (draw / none)
      matchWinner: -1,
      totalTicks: 0
    };

    startRound(match);
    return match;
  }

  function startRound(match) {
    var roundSeed0 = (match.seed ^ Math.imul(match.round, 0x9E3779B1)) >>> 0;
    var roundSeed1 = (match.seed ^ Math.imul(match.round, 0x85EBCA77) ^ 0x27D4EB2D) >>> 0;
    var rs = match.riseSpeeds || ['normal', 'normal'];
    match.boards = [
      createBoard({ seed: roundSeed0, numTypes: match.numTypes, riseSpeed: rs[0] }),
      createBoard({ seed: roundSeed1, numTypes: match.numTypes, riseSpeed: rs[1] })
    ];
    match.roundWinner = -1;
    if (match.countdownDefault > 0) {
      match.phase = 'countdown';
      match.phaseTimer = match.countdownDefault;
    } else {
      match.phase = 'playing';
      match.phaseTimer = 0;
    }
  }

  function stepMatch(match, input0, input1) {
    match.totalTicks++;

    if (match.phase === 'countdown') {
      match.phaseTimer--;
      if (match.phaseTimer <= 0) {
        match.phase = 'playing';
      }
      return match;
    }

    if (match.phase === 'roundOver') {
      match.phaseTimer--;
      if (match.phaseTimer <= 0) {
        match.round++;
        startRound(match);
      }
      return match;
    }

    if (match.phase === 'matchOver') {
      return match;
    }

    var b0 = match.boards[0];
    var b1 = match.boards[1];

    var atk0 = stepBoard(b0, input0);
    var atk1 = stepBoard(b1, input1);

    resolveAttackExchange(b0, atk0, b1, atk1);

    if (b0.lost || b1.lost) {
      if (b0.lost && b1.lost) {
        // Simultaneous draw round -> replay round without awarding point
        match.roundWinner = -1;
      } else if (b1.lost) {
        match.roundWinner = 0;
        match.wins[0]++;
      } else {
        match.roundWinner = 1;
        match.wins[1]++;
      }

      if (match.wins[0] >= match.targetWins) {
        match.matchWinner = 0;
        match.phase = 'matchOver';
      } else if (match.wins[1] >= match.targetWins) {
        match.matchWinner = 1;
        match.phase = 'matchOver';
      } else {
        match.phase = 'roundOver';
        match.phaseTimer = match.countdownDefault > 0 ? 90 : 1;
      }
    }

    return match;
  }

  // Deterministic snapshot for equality/reproducibility verification
  function serializeBoard(board) {
    var gridSnap = [];
    for (var r = 0; r < CONFIG.ROWS; r++) {
      var rowSnap = [];
      for (var c = 0; c < CONFIG.COLS; c++) {
        var cell = board.grid[r][c];
        rowSnap.push(cell ? [
          cell.type, cell.state, cell.timer,
          cell.seaweed ? 1 : 0, cell.garbageId || 0, cell.thawOpened ? 1 : 0,
          cell.chainFlag ? 1 : 0, cell.popped ? 1 : 0
        ] : null);
      }
      gridSnap.push(rowSnap);
    }
    return JSON.stringify({
      grid: gridSnap,
      nextRow: board.nextRow,
      rng: board.rng ? board.rng.state : null,
      cursorX: board.cursorX,
      cursorY: board.cursorY,
      gravity: board.gravity,
      tideGauge: board.tideGauge,
      tideTimer: board.tideTimer,
      chainCount: board.chainCount,
      totalCleared: board.totalCleared,
      totalAttackSent: board.totalAttackSent,
      riseProgress: Math.round(board.riseProgress * 1e9),
      elapsedTicks: board.elapsedTicks,
      incomingAttack: board.incomingAttack,
      incomingTimer: board.incomingTimer,
      pendingGarbageBars: board.pendingGarbageBars || [],
      stopTimer: board.stopTimer || 0,
      dangerTimer: board.dangerTimer,
      lost: board.lost
    });
  }

  // Compact wire snapshot for real-time online opponent board synchronization
  var STATE_TO_CODE = { idle: 0, swapping: 1, hover: 2, falling: 3, matching: 4, clearing: 5, thawing: 6 };
  var CODE_TO_STATE = ['idle', 'swapping', 'hover', 'falling', 'matching', 'clearing', 'thawing'];

  function exportSyncSnapshot(board) {
    var cells = new Array(CONFIG.ROWS * CONFIG.COLS);
    var idx = 0;
    for (var r = 0; r < CONFIG.ROWS; r++) {
      for (var c = 0; c < CONFIG.COLS; c++) {
        var cell = board.grid[r][c];
        if (!cell || cell.popped) {
          cells[idx++] = 0;
        } else {
          // Pack: (type+1) [0..2] | (stateCode << 3) [3..5] | (seaweed << 6) | ((swapDir+1) << 7) [7..8]
          //       | (gidTag << 9) [9..14] | (thawOpened << 15)
          var gidTag = cell.garbageId > 0 ? (((cell.garbageId - 1) % 63) + 1) : 0;
          var code = (cell.type + 1) |
            ((STATE_TO_CODE[cell.state] || 0) << 3) |
            (cell.seaweed ? 64 : 0) |
            (((cell.swapDir || 0) + 1) << 7) |
            (gidTag << 9) |
            (cell.thawOpened ? 32768 : 0);
          cells[idx++] = code;
        }
      }
    }
    return {
      g: cells,
      n: board.nextRow ? board.nextRow.slice() : null,
      cx: board.cursorX,
      cy: board.cursorY,
      gr: board.gravity,
      tg: board.tideGauge,
      tt: board.tideTimer,
      tw: board.tideWaveTimer,
      rp: Math.round(board.riseProgress * 1000) / 1000,
      st: board.stopTimer || 0,
      dt: board.dangerTimer,
      sh: board.swellShakeTimer,
      at: board.attackAnimTimer,
      as: board.attackStrength || 0,
      ct: board.counterAnimTimer || 0,
      cr: board.cheerAnimTimer || 0,
      dm: board.damageTimer,
      ds: board.damageStrength || 0,
      ia: board.incomingAttack,
      it: board.incomingTimer,
      ch: board.chainCount,
      mc: board.maxChainSeen,
      tc: board.totalCleared,
      et: board.elapsedTicks,
      lo: board.lost ? 1 : 0
    };
  }

  function applySyncSnapshot(board, snap) {
    if (!board || !snap || !snap.g) return;
    var idx = 0;
    for (var r = 0; r < CONFIG.ROWS; r++) {
      for (var c = 0; c < CONFIG.COLS; c++) {
        var code = snap.g[idx++];
        if (!code) {
          board.grid[r][c] = null;
        } else {
          var type = (code & 7) - 1;
          var stateCode = (code >> 3) & 7;
          var seaweed = Boolean(code & 64);
          var swapDir = ((code >> 7) & 3) - 1;
          var gidTag = (code >> 9) & 63;
          var thawOpened = Boolean(code & 32768);
          var existing = board.grid[r][c];
          if (existing) {
            existing.type = type;
            existing.state = CODE_TO_STATE[stateCode] || 'idle';
            existing.seaweed = seaweed;
            existing.garbageId = gidTag;
            existing.thawOpened = thawOpened;
            existing.swapDir = swapDir;
            existing.popped = false;
            existing.timer = existing.state === 'matching' ? Math.max(1, existing.timer || 18) : 2;
          } else {
            board.grid[r][c] = createCell(type, {
              state: CODE_TO_STATE[stateCode] || 'idle',
              seaweed: seaweed,
              garbageId: gidTag,
              thawOpened: thawOpened,
              swapDir: swapDir,
              timer: stateCode === 4 ? 18 : 2
            });
          }
        }
      }
    }
    if (snap.n) board.nextRow = snap.n.slice();
    board.cursorX = snap.cx || 0;
    board.cursorY = snap.cy || 0;
    board.gravity = snap.gr === -1 ? -1 : 1;
    board.tideGauge = snap.tg || 0;
    board.tideTimer = snap.tt || 0;
    board.tideWaveTimer = snap.tw || 0;
    board.riseProgress = snap.rp || 0;
    board.stopTimer = snap.st || 0;
    board.dangerTimer = snap.dt || 0;
    board.swellShakeTimer = snap.sh || 0;
    board.attackAnimTimer = snap.at || 0;
    board.attackStrength = snap.as || (board.attackAnimTimer > 0 ? 1 : 0);
    board.counterAnimTimer = snap.ct || 0;
    board.cheerAnimTimer = snap.cr || 0;
    board.damageTimer = snap.dm || 0;
    board.damageStrength = snap.ds || (board.damageTimer > 0 ? 1 : 0);
    board.incomingAttack = snap.ia || 0;
    board.incomingTimer = snap.it || 0;
    board.chainCount = snap.ch || 0;
    board.maxChainSeen = Math.max(board.maxChainSeen || 0, snap.mc || 0);
    board.totalCleared = snap.tc || 0;
    board.elapsedTicks = snap.et || 0;
    board.lost = Boolean(snap.lo);
  }

  var Core = {
    createRng: createRng,
    calcSimAttack: calcSimAttack,
    calcChainAttack: calcChainAttack,
    calcStopTicks: calcStopTicks,
    calcGarbageBarsForAttack: calcGarbageBarsForAttack,
    createCell: createCell,
    cloneCell: cloneCell,
    createEmptyGrid: createEmptyGrid,
    generateSafeRow: generateSafeRow,
    createBoard: createBoard,
    cloneBoardForSimulation: cloneBoardForSimulation,
    canSwapAt: canSwapAt,
    trySwap: trySwap,
    tryTideFlip: tryTideFlip,
    getAutoRiseTicksPerRow: getAutoRiseTicksPerRow,
    hasTopRowGlass: hasTopRowGlass,
    pushNextRow: pushNextRow,
    findMatches: findMatches,
    applyAttackToBoard: applyAttackToBoard,
    resolveAttackExchange: resolveAttackExchange,
    stepBoard: stepBoard,
    isBoardPinch: isBoardPinch,
    getBoardHeight: getBoardHeight,
    getColumnHeight: getColumnHeight,
    isBoardQuiet: isBoardQuiet,
    createMatch: createMatch,
    startRound: startRound,
    stepMatch: stepMatch,
    serializeBoard: serializeBoard,
    exportSyncSnapshot: exportSyncSnapshot,
    applySyncSnapshot: applySyncSnapshot
  };

  if (root && typeof root === 'object') {
    root.SHIO = root.SHIO || {};
    root.SHIO.Core = Core;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Core;
  }
})(typeof window !== 'undefined' ? window : globalThis);
