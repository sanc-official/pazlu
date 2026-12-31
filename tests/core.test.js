'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const CONFIG = require('../js/config.js');
const Core = require('../js/core.js');

// Helper: populate board from an array of strings (bottom-aligned)
// '.' = empty, '0'-'5' = glass type, 'a'-'f' = seaweed glass 0-5
function loadLayout(board, lines) {
  board.grid = Core.createEmptyGrid();
  const startRow = CONFIG.ROWS - lines.length;
  for (let i = 0; i < lines.length; i++) {
    const r = startRow + i;
    const line = lines[i];
    for (let c = 0; c < CONFIG.COLS && c < line.length; c++) {
      const ch = line[c];
      if (ch >= '0' && ch <= '5') {
        board.grid[r][c] = Core.createCell(Number(ch));
      } else if (ch >= 'a' && ch <= 'f') {
        board.grid[r][c] = Core.createCell(ch.charCodeAt(0) - 'a'.charCodeAt(0), { seaweed: true });
      }
    }
  }
}

function runUntilQuiet(board, maxTicks) {
  maxTicks = maxTicks || 600;
  let totalAttack = 0;
  let maxChain = 0;
  for (let t = 0; t < maxTicks; t++) {
    const atk = Core.stepBoard(board, { disableRise: true });
    totalAttack += atk;
    if (board.chainCount > maxChain) maxChain = board.chainCount;
    if (t > 0 && Core.isBoardQuiet(board) && board.tideTimer === 0) {
      break;
    }
  }
  return { totalAttack, maxChain };
}

function countNonNull(board) {
  let n = 0;
  for (let r = 0; r < CONFIG.ROWS; r++) {
    for (let c = 0; c < CONFIG.COLS; c++) {
      if (board.grid[r][c]) n++;
    }
  }
  return n;
}

function getColumnTypes(board, col) {
  const list = [];
  for (let r = 0; r < CONFIG.ROWS; r++) {
    if (board.grid[r][col]) list.push(board.grid[r][col].type);
  }
  return list;
}

// =====================================================================
// 8章 1. 縦3・横3・L字・T字が正しく消える
// =====================================================================
test('8-1: 縦3・横3・L字・T字が正しく消える', () => {
  // Horizontal 3
  {
    const b = Core.createBoard({ seed: 1, empty: true });
    loadLayout(b, [
      '000....'
    ]);
    const res = runUntilQuiet(b);
    assert.equal(b.totalCleared, 3, '横3で3個消える');
    assert.equal(countNonNull(b), 0);
    assert.equal(res.totalAttack, 0, '3個消しは攻撃値0');
  }

  // Vertical 3
  {
    const b = Core.createBoard({ seed: 2, empty: true });
    loadLayout(b, [
      '..1....',
      '..1....',
      '..1....'
    ]);
    const res = runUntilQuiet(b);
    assert.equal(b.totalCleared, 3, '縦3で3個消える');
    assert.equal(countNonNull(b), 0);
    assert.equal(res.totalAttack, 0);
  }

  // L-shape (5 pieces, 1 simultaneous clear -> attack 2)
  {
    const b = Core.createBoard({ seed: 3, empty: true });
    loadLayout(b, [
      '2......',
      '2......',
      '222....'
    ]);
    let matchEvents = 0;
    let firstMatchCount = 0;
    let totalAttack = 0;
    for (let t = 0; t < 200; t++) {
      totalAttack += Core.stepBoard(b, { disableRise: true });
      for (const ev of b.lastEvents) {
        if (ev.type === 'match') {
          matchEvents++;
          firstMatchCount = ev.count;
        }
      }
      if (t > 0 && Core.isBoardQuiet(b)) break;
    }
    assert.equal(matchEvents, 1, 'L字は1回の同時消し');
    assert.equal(firstMatchCount, 5, 'L字は5個同時消し');
    assert.equal(b.totalCleared, 5);
    assert.equal(totalAttack, 2, '5個同時消しは攻撃値2');
    assert.equal(countNonNull(b), 0);
  }

  // T-shape (5 pieces, 1 simultaneous clear -> attack 2)
  {
    const b = Core.createBoard({ seed: 4, empty: true });
    loadLayout(b, [
      '..3....',
      '..3....',
      '.333...'
    ]);
    let matchEvents = 0;
    let firstMatchCount = 0;
    let totalAttack = 0;
    for (let t = 0; t < 200; t++) {
      totalAttack += Core.stepBoard(b, { disableRise: true });
      for (const ev of b.lastEvents) {
        if (ev.type === 'match') {
          matchEvents++;
          firstMatchCount = ev.count;
        }
      }
      if (t > 0 && Core.isBoardQuiet(b)) break;
    }
    assert.equal(matchEvents, 1, 'T字は1回の同時消し');
    assert.equal(firstMatchCount, 5, 'T字は5個同時消し');
    assert.equal(b.totalCleared, 5);
    assert.equal(totalAttack, 2, 'T字(5個)は攻撃値2');
    assert.equal(countNonNull(b), 0);
  }

  // 初期配置とせり上がり段に3個並びがないこと
  {
    for (let s = 1; s <= 20; s++) {
      const b = Core.createBoard({ seed: s, numTypes: 5 });
      assert.equal(Core.findMatches(b).length, 0, '初期配置に3個並びがない');
      Core.pushNextRow(b);
      assert.equal(Core.findMatches(b).length, 0, 'せり上がり直後に3個並びがない');
    }
  }
});

// =====================================================================
// 8章 2. 入れ替えできない状態（消える途中・落下中・海藻つき）を断る
// =====================================================================
test('8-2: 入れ替えできない状態（消える途中・落下中・海藻つき）を断る', () => {
  // 2a. 消える途中（matching & clearing）
  {
    const b = Core.createBoard({ seed: 10, empty: true });
    loadLayout(b, [
      '0001...'
    ]);
    // 1 tick -> 0,0,0 enter matching state
    Core.stepBoard(b, { disableRise: true });
    assert.equal(b.grid[11][2].state, 'matching');
    b.cursorX = 2;
    b.cursorY = 11;
    assert.equal(Core.trySwap(b), false, '光っている途中(matching)は入れ替え不可');

    // Advance into clearing state
    for (let i = 0; i < CONFIG.FLASH_TICKS; i++) {
      Core.stepBoard(b, { disableRise: true });
    }
    assert.equal(b.grid[11][2].state, 'clearing');
    assert.equal(Core.trySwap(b), false, '消えている途中(clearing)は入れ替え不可');

    // Meanwhile, other places on the board CAN still be swapped!
    b.grid[11][5] = Core.createCell(2);
    b.grid[11][6] = Core.createCell(3);
    b.cursorX = 5;
    b.cursorY = 11;
    assert.equal(Core.trySwap(b), true, '他の場所が消えている間も残りの場所は動かせる');
  }

  // 2b. 落下中（hover & falling）
  {
    const b = Core.createBoard({ seed: 11, empty: true });
    // Put a piece suspended in mid-air at row 5, col 2
    b.grid[5][2] = Core.createCell(1);
    b.grid[5][3] = Core.createCell(2);
    // Support col 3 all the way down so col 3 stays idle while col 2 falls
    for (let r = 6; r < CONFIG.ROWS; r++) {
      b.grid[r][3] = Core.createCell((r % 2) + 3);
    }
    Core.stepBoard(b, { disableRise: true });
    assert.equal(b.grid[5][2].state, 'hover');
    b.cursorX = 2;
    b.cursorY = 5;
    assert.equal(Core.trySwap(b), false, '落下待ち(hover)は入れ替え不可');

    // Advance past hover delay so it is actively falling
    for (let i = 0; i < CONFIG.FALL_DELAY_TICKS; i++) {
      Core.stepBoard(b, { disableRise: true });
    }
    // Cell moved from row 5 to row 6 and is falling
    assert.equal(b.grid[6][2].state, 'falling');
    b.cursorX = 2;
    b.cursorY = 6;
    assert.equal(Core.trySwap(b), false, '落下中(falling)は入れ替え不可');
  }

  // 2c. 海藻つき
  {
    const b = Core.createBoard({ seed: 12, empty: true });
    loadLayout(b, [
      '..a1...' // 'a' = type 0 with seaweed
    ]);
    assert.equal(b.grid[11][2].seaweed, true);
    b.cursorX = 2;
    b.cursorY = 11;
    assert.equal(Core.trySwap(b), false, '海藻つきガラスは入れ替え不可');
    assert.equal(b.grid[11][2].type, 0);
    assert.equal(b.grid[11][3].type, 1);
  }
});

// =====================================================================
// 8章 3. 2連鎖と3連鎖を起こす固定の盤面で、連鎖数と攻撃値が表どおり
// =====================================================================
test('8-3: 2連鎖と3連鎖を起こす固定の盤面で、連鎖数と攻撃値が表どおり', () => {
  // 2-chain (3 + 3): chain=2, attack=2
  {
    const b = Core.createBoard({ seed: 20, empty: true });
    // Row 10: ..1....  (falls into row 11 col 2 after 000 clears? Wait: put 1 above 0!)
    // Row 10: 1......
    // Row 11: 000.... -> wait, row 11 has 0 at cols 0,1,2; put 1 at (10,2) and 1,1 at (11,3),(11,4)
    loadLayout(b, [
      '..1....',
      '00011..'
    ]);
    // Tick 1: 000 matches (chain=1, atk=0). After clear, (10,2)='1' falls to (11,2) -> 111 matches (chain=2, atk=2)!
    const res = runUntilQuiet(b);
    assert.equal(res.maxChain, 2, '2連鎖が発生する');
    assert.equal(res.totalAttack, 2, '2連鎖(各3個)の攻撃値は表どおり2');
    assert.equal(b.totalCleared, 6);
    assert.equal(b.chainCount, 0, '静止後に連鎖数が0に戻る');
  }

  // 3-chain (3 + 3 + 3): chain=3, attack=4
  {
    const b = Core.createBoard({ seed: 21, empty: true });
    // Step 1: 000 at row 11 cols 0,1,2 clears
    // Step 2: '1' at (10,2) falls to (11,2), matching '11' at (11,3),(11,4) -> clears!
    // Step 3: '2' at (10,4) falls to (11,4), matching '22' at (11,5),(11,6) -> clears!
    // Note: put filler under nothing? Wait: (10,4) is supported by (11,4)='1' so it only falls after step 2!
    loadLayout(b, [
      '..1.2..',
      '0001122'
    ]);
    const res = runUntilQuiet(b);
    assert.equal(res.maxChain, 3, '3連鎖が発生する');
    assert.equal(res.totalAttack, 4, '3連鎖(各3個)の攻撃値は表どおり4');
    assert.equal(b.totalCleared, 9);
    assert.equal(b.chainCount, 0, '静止後に連鎖数が0に戻る');
  }

  // Verify attack formulas for 4-chain, 5-chain, 6-chain and simultaneous clears
  assert.equal(Core.calcSimAttack(3), 0);
  assert.equal(Core.calcSimAttack(4), 1);
  assert.equal(Core.calcSimAttack(5), 2);
  assert.equal(Core.calcSimAttack(6), 3);
  assert.equal(Core.calcSimAttack(8), 3);

  assert.equal(Core.calcChainAttack(1), 0);
  assert.equal(Core.calcChainAttack(2), 2);
  assert.equal(Core.calcChainAttack(3), 4);
  assert.equal(Core.calcChainAttack(4), 6);
  assert.equal(Core.calcChainAttack(5), 9);
  assert.equal(Core.calcChainAttack(6), 12);
});

// =====================================================================
// 8章 4. 潮返しの前後で各列の順番と個数が変わらず、起きた消去が連鎖に数えられる
// =====================================================================
test('8-4: 潮返しの前後で各列の順番と個数が変わらず、起きた消去が連鎖に数えられる', () => {
  // 4a. Order and count per column preserved on tide-flip up AND back down
  {
    const b = Core.createBoard({ seed: 30, empty: true });
    // Non-matching layout with varied column heights
    loadLayout(b, [
      '0......',
      '1.2....',
      '234.1..',
      '3401234',
      '4012340'
    ]);
    const beforeCols = [];
    for (let c = 0; c < CONFIG.COLS; c++) {
      beforeCols.push(getColumnTypes(b, c));
    }

    // Fill tide gauge and activate tide-flip
    b.tideGauge = CONFIG.TIDE_GAUGE_MAX;
    assert.equal(Core.tryTideFlip(b), true);
    assert.equal(b.gravity, -1);

    // Step 40 ticks -> all pieces settled at ceiling
    for (let t = 0; t < 40; t++) {
      Core.stepBoard(b, { disableRise: true });
    }
    assert.equal(b.gravity, -1);
    for (let c = 0; c < CONFIG.COLS; c++) {
      assert.deepEqual(getColumnTypes(b, c), beforeCols[c], `潮返し上向き時 列${c}の順番と個数が不変`);
      // Verify pieces are packed against row 0
      const len = beforeCols[c].length;
      for (let r = 0; r < len; r++) {
        assert.notEqual(b.grid[r][c], null, `列${c} 行${r}が天井側に詰まっている`);
      }
      for (let r = len; r < CONFIG.ROWS; r++) {
        assert.equal(b.grid[r][c], null, `列${c} 行${r}が空`);
      }
    }

    // Step remaining tide-flip duration + fall back down
    for (let t = 0; t < CONFIG.TIDE_DURATION_TICKS + 40; t++) {
      Core.stepBoard(b, { disableRise: true });
    }
    assert.equal(b.gravity, 1);
    assert.equal(b.tideTimer, 0);
    for (let c = 0; c < CONFIG.COLS; c++) {
      assert.deepEqual(getColumnTypes(b, c), beforeCols[c], `潮返し終了後 列${c}の順番と個数が不変`);
      // Packed back at bottom
      const len = beforeCols[c].length;
      for (let r = CONFIG.ROWS - len; r < CONFIG.ROWS; r++) {
        assert.notEqual(b.grid[r][c], null);
      }
    }
  }

  // 4b. Match caused by tide-flip counts as a chain!
  {
    const b = Core.createBoard({ seed: 31, empty: true });
    // Column heights: col 0 has height 3 (top='0'), col 1 has height 2 (top='0'), col 2 has height 1 (top='0').
    // At bottom they are staggered diagonally (no match!),
    // but when flipped to the ceiling, all three '0's align at row 0 cols 0,1,2!
    loadLayout(b, [
      '0......',
      '10.....',
      '230....'
    ]);
    assert.equal(Core.findMatches(b).length, 0, '潮返し前は揃っていない');

    b.tideGauge = CONFIG.TIDE_GAUGE_MAX;
    assert.equal(Core.tryTideFlip(b), true);

    let maxChain = 0;
    let totalAttack = 0;
    for (let t = 0; t < 150; t++) {
      totalAttack += Core.stepBoard(b, { disableRise: true });
      if (b.chainCount > maxChain) maxChain = b.chainCount;
    }
    assert.equal(b.totalCleared, 3, '潮返しで天井側に揃った3個が消える');
    assert.ok(maxChain >= 2, `潮返しで起きた消去が連鎖に数えられる (maxChain=${maxChain})`);
    assert.ok(totalAttack >= 2, `連鎖攻撃が発生する (attack=${totalAttack})`);
  }
});

// =====================================================================
// 8章 5. 海藻が隣の消去でほどける／攻撃の打ち消しが値どおり
// =====================================================================
test('8-5: 海藻が隣の消去でほどける／攻撃の打ち消しが値どおり', () => {
  // 5a. Seaweed prevents matching & unwraps when adjacent glass clears
  {
    const b = Core.createBoard({ seed: 40, empty: true });
    // 'a' = seaweed type 0, 'b' = seaweed type 1, 'c' = seaweed type 2
    // Row 10: ..b...c  (b at (10,2) is directly above the 000 match; c at (10,6) is far away)
    // Row 11: 000b45b  (wait: put seaweed 'a' at (11,3) adjacent right of 000, and '0' next to it won't match while wrapped)
    loadLayout(b, [
      '..b...c',
      '000a452'
    ]);
    // Verify (11,3) is type 0 with seaweed, so 000 matches (3 cells), NOT 4!
    let firstMatchCount = 0;
    for (let t = 0; t < 150; t++) {
      Core.stepBoard(b, { disableRise: true });
      for (const ev of b.lastEvents) {
        if (ev.type === 'match' && firstMatchCount === 0) {
          firstMatchCount = ev.count;
        }
      }
      if (t > 0 && Core.isBoardQuiet(b)) break;
    }
    assert.equal(firstMatchCount, 3, '海藻つきガラスは揃っても消えない');
    // After 000 clears:
    // (10,2) 'b' was adjacent above -> unwrapped AND fell to (11,2)
    assert.equal(b.grid[11][2].type, 1);
    assert.equal(b.grid[11][2].seaweed, false, '上に隣接していた海藻がほどけた');
    // (11,3) 'a' was adjacent right -> unwrapped
    assert.equal(b.grid[11][3].type, 0);
    assert.equal(b.grid[11][3].seaweed, false, '右に隣接していた海藻がほどけた');
    // (10,6) 'c' was NOT adjacent -> stays wrapped
    assert.equal(b.grid[10][6].seaweed, true, '離れている海藻はほどけない');
  }

  // 5b. Attack offsetting (打ち消し)
  {
    const b0 = Core.createBoard({ seed: 41 });
    const b1 = Core.createBoard({ seed: 42 });

    // P1 sends 5 to P0 -> P0 has incoming 5 (timer 120)
    Core.resolveAttackExchange(b0, 0, b1, 5);
    assert.equal(b0.incomingAttack, 5);
    assert.equal(b0.incomingTimer, CONFIG.ATTACK_WARNING_TICKS - 1);
    assert.equal(b1.incomingAttack, 0);

    // P0 counters with 3 -> P0 incoming drops to 2, P1 gets 0
    Core.resolveAttackExchange(b0, 3, b1, 0);
    assert.equal(b0.incomingAttack, 2, '5 - 3 = 2 に打ち消される');
    assert.equal(b1.incomingAttack, 0);

    // P0 counters with 5 -> cancels remaining 2 and sends excess 3 to P1!
    Core.resolveAttackExchange(b0, 5, b1, 0);
    assert.equal(b0.incomingAttack, 0, '残りの予告が0になる');
    assert.equal(b0.incomingTimer, 0);
    assert.equal(b1.incomingAttack, 3, '余剰分3が相手へ送られる');
    assert.equal(b1.incomingTimer, CONFIG.ATTACK_WARNING_TICKS - 1);

    // Simultaneous attacks cancel mutually (4 vs 7 -> P0 gets 3)
    b0.incomingAttack = 0; b0.incomingTimer = 0;
    b1.incomingAttack = 0; b1.incomingTimer = 0;
    Core.resolveAttackExchange(b0, 4, b1, 7);
    assert.equal(b0.incomingAttack, 3);
    assert.equal(b1.incomingAttack, 0);
  }
});

// =====================================================================
// 8章 6. 同じシードと同じ入力で、1万刻み後の盤面が一致する
// =====================================================================
test('8-6: 同じシードと同じ入力で、1万刻み後の盤面が一致する', () => {
  function runDeterministic10000(seed) {
    const b0 = Core.createBoard({ seed: seed, numTypes: 5 });
    const b1 = Core.createBoard({ seed: (seed ^ 0x5555AAAA) >>> 0, numTypes: 5 });
    const inputRng = Core.createRng(seed + 999);

    for (let t = 0; t < 10000; t++) {
      // If a board happens to lose in this random stress script, reset it deterministically
      // so we continuously exercise 10,000 live ticks of gameplay!
      if (b0.lost) {
        Object.assign(b0, Core.createBoard({ seed: (seed + t + 1) >>> 0, numTypes: 5 }));
      }
      if (b1.lost) {
        Object.assign(b1, Core.createBoard({ seed: (seed + t + 2) >>> 0, numTypes: 5 }));
      }

      const inp0 = {
        dx: inputRng.nextInt(5) === 0 ? (inputRng.nextInt(2) === 0 ? -1 : 1) : 0,
        dy: inputRng.nextInt(5) === 0 ? (inputRng.nextInt(2) === 0 ? -1 : 1) : 0,
        swap: inputRng.nextInt(6) === 0,
        tideFlip: inputRng.nextInt(30) === 0,
        raise: inputRng.nextInt(40) === 0
      };
      const inp1 = {
        dx: inputRng.nextInt(5) === 0 ? (inputRng.nextInt(2) === 0 ? -1 : 1) : 0,
        dy: inputRng.nextInt(5) === 0 ? (inputRng.nextInt(2) === 0 ? -1 : 1) : 0,
        swap: inputRng.nextInt(6) === 0,
        tideFlip: inputRng.nextInt(30) === 0,
        raise: inputRng.nextInt(40) === 0
      };

      const atk0 = Core.stepBoard(b0, inp0);
      const atk1 = Core.stepBoard(b1, inp1);
      Core.resolveAttackExchange(b0, atk0, b1, atk1);
    }
    return {
      snap0: Core.serializeBoard(b0),
      snap1: Core.serializeBoard(b1),
      cleared0: b0.totalCleared,
      cleared1: b1.totalCleared
    };
  }

  const runA = runDeterministic10000(20261229);
  const runB = runDeterministic10000(20261229);

  assert.equal(runA.snap0, runB.snap0, 'P1の1万刻み後の盤面が完全一致');
  assert.equal(runA.snap1, runB.snap1, 'P2の1万刻み後の盤面が完全一致');
  assert.ok(runA.cleared0 > 0 || runA.cleared1 > 0, '実際に消去が発生する有意義な1万刻み');
});

// =====================================================================
// 新機能検証: 押上げスピード（遅・中・早）・着地イベント・オンライン同期スナップショット・ストーリー5ステージ
// =====================================================================
test('新機能: 押上げスピード(遅・中・早)・着地イベント・オンライン同期・ストーリー5キャラ', () => {
  // 1. 押上げスピード（遅 < 中 < 早）でせり上がり進捗が明確に異なる
  const bSlow = Core.createBoard({ seed: 101, riseSpeed: 'slow' });
  const bNorm = Core.createBoard({ seed: 101, riseSpeed: 'normal' });
  const bFast = Core.createBoard({ seed: 101, riseSpeed: 'fast' });
  for (let t = 0; t < 60; t++) {
    Core.stepBoard(bSlow, {});
    Core.stepBoard(bNorm, {});
    Core.stepBoard(bFast, {});
  }
  assert.ok(bSlow.riseProgress < bNorm.riseProgress, '遅は中よりゆっくりせり上がる');
  assert.ok(bNorm.riseProgress < bFast.riseProgress, '早は中より速くせり上がる');

  // 2. 落下後の着地イベント (land) が発火する
  const bLand = Core.createBoard({ seed: 102, empty: true });
  bLand.grid[5][2] = Core.createCell(1);
  let landed = false;
  for (let t = 0; t < 40; t++) {
    Core.stepBoard(bLand, { disableRise: true });
    if (bLand.lastEvents.some((e) => e.type === 'land')) landed = true;
  }
  assert.equal(landed, true, '落下着地時にlandイベントが発火する');

  // 3. オンライン同期スナップショットの往復復元
  const src = Core.createBoard({ seed: 103, numTypes: 5 });
  src.grid[10][1].seaweed = true;
  src.tideGauge = 17;
  src.cursorX = 4;
  src.cursorY = 8;
  const snap = Core.exportSyncSnapshot(src);
  const dst = Core.createBoard({ seed: 999, empty: true });
  Core.applySyncSnapshot(dst, snap);
  assert.equal(dst.cursorX, 4);
  assert.equal(dst.cursorY, 8);
  assert.equal(dst.tideGauge, 17);
  assert.equal(dst.grid[10][1].seaweed, true);
  assert.equal(dst.grid[10][1].type, src.grid[10][1].type);

  // 4. ストーリー5ステージ＆6キャラ定義が揃っている
  assert.equal(CONFIG.STORY_STAGES.length, 5, 'ストーリーは全5キャラ構成');
  assert.equal(CONFIG.CHARACTERS.length, 6, 'プレイアブル＆対戦キャラは計6体');
  for (const st of CONFIG.STORY_STAGES) {
    assert.ok(CONFIG.CPU_LEVELS[st.difficulty], `ステージ${st.stage}のCPU定義が存在する`);
    assert.ok(st.introLines.length >= 2 && st.winLines.length >= 2, `ステージ${st.stage}に会話がある`);
  }
  for (const ch of CONFIG.CHARACTERS) {
    assert.ok(ch.specialMoves, `${ch.id}にspecialMovesが定義されている`);
    assert.equal(typeof ch.specialMoves.lv2, 'string');
    assert.ok(ch.specialMoves.lv2.trim().length > 0, `${ch.id}のspecialMoves.lv2が空でない`);
    assert.equal(typeof ch.specialMoves.lv3, 'string');
    assert.ok(ch.specialMoves.lv3.trim().length > 0, `${ch.id}のspecialMoves.lv3が空でない`);
  }

  // 5. お邪魔バー（パネルでポン式1行バー）が上から落ちてきても、元のブロックの位置・種類・並び・海藻状態が一切変わらない
  {
    const bAtk = Core.createBoard({ seed: 202, empty: true });
    loadLayout(bAtk, [
      '0123401',
      '2340123',
      '4012340'
    ]);
    const beforeOrig = [];
    for (let r = CONFIG.ROWS - 3; r < CONFIG.ROWS; r++) {
      for (let c = 0; c < CONFIG.COLS; c++) {
        beforeOrig.push({ r, c, type: bAtk.grid[r][c].type, seaweed: bAtk.grid[r][c].seaweed });
      }
    }
    // 攻撃値4（3連鎖相当）→ 全幅7マスの1行お邪魔バー×2本が上から落下！
    const atkRes = Core.applyAttackToBoard(bAtk, 4);
    assert.deepEqual(atkRes.barWidths, [7, 7], '攻撃値4で全幅7の1行バーが2本生成される');
    runUntilQuiet(bAtk, 200);

    // 元の下3段の全21マスが位置・種類・海藻なしのまま完全不変であること
    for (const orig of beforeOrig) {
      const cell = bAtk.grid[orig.r][orig.c];
      assert.ok(cell !== null, `元のブロック (${orig.r},${orig.c}) が消えていない`);
      assert.equal(cell.type, orig.type, `元のブロック (${orig.r},${orig.c}) の種類が変わっていない`);
      assert.equal(cell.seaweed, false, `元のブロック (${orig.r},${orig.c}) がお邪魔に上書きされていない`);
      assert.equal(cell.garbageId, 0, `元のブロック (${orig.r},${orig.c}) にgarbageIdが付いていない`);
    }
    // その上に2本の独立した全幅1行バー（row 8 と row 7）が水平に着地していること
    const rowLower = CONFIG.ROWS - 4;
    const rowUpper = CONFIG.ROWS - 5;
    const lowerGid = bAtk.grid[rowLower][0].garbageId;
    const upperGid = bAtk.grid[rowUpper][0].garbageId;
    assert.ok(lowerGid > 0 && upperGid > 0 && lowerGid !== upperGid, '2本の独立した1行お邪魔バーが積まれている');
    for (let c = 0; c < CONFIG.COLS; c++) {
      assert.equal(bAtk.grid[rowLower][c].garbageId, lowerGid, `下段バー 列${c}が同一garbageIdで連結`);
      assert.equal(bAtk.grid[rowUpper][c].garbageId, upperGid, `上段バー 列${c}が同一garbageIdで連結`);
    }
  }
});

// =====================================================================
// 新機能検証: パネルでポン式1行お邪魔バー（剛体着地・全幅解凍・2段分離・オンライン同期）
// =====================================================================
test('新機能: パネルでポン式1行お邪魔バーが剛体で着地し、隣を消すと1行まるごと解凍されて連鎖フラグも付く', () => {
  // 1. 攻撃値とバー幅・本数の対応
  assert.deepEqual(Core.calcGarbageBarsForAttack(1), [4], '攻撃1(4個消し)は幅4の1行バー');
  assert.deepEqual(Core.calcGarbageBarsForAttack(2), [7], '攻撃2(5個消し/2連鎖)は全幅7の1行バー×1');
  assert.deepEqual(Core.calcGarbageBarsForAttack(3), [7, 4], '攻撃3(6個消し)は全幅7+幅4');
  assert.deepEqual(Core.calcGarbageBarsForAttack(4), [7, 7], '攻撃4(3連鎖)は全幅7の1行バー×2');

  // 2. 凹凸盤面の上にお邪魔バーが水平剛体のまま着地し、千切れない
  {
    const b = Core.createBoard({ seed: 401, empty: true });
    // col 3 に高さ3の柱、他は空
    b.grid[11][3] = Core.createCell(0);
    b.grid[10][3] = Core.createCell(1);
    b.grid[9][3] = Core.createCell(2);
    Core.applyAttackToBoard(b, 2); // 全幅7の1行バー
    runUntilQuiet(b, 120);

    // バー全体が row 8（柱の真上）に水平な1行のままピタッと止まっていること！
    const gid = b.grid[8][0] ? b.grid[8][0].garbageId : 0;
    assert.ok(gid > 0, 'お邪魔バーが柱の真上 row 8 に着地');
    for (let c = 0; c < CONFIG.COLS; c++) {
      assert.ok(b.grid[8][c] && b.grid[8][c].garbageId === gid, `列${c}が千切れず row 8 に水平着地`);
    }
    assert.equal(b.grid[9][0], null, '柱以外の列の下は空洞のまま（千切れて落ちていない）');
    assert.equal(Core.canSwapAt(b, 0, 8), false, 'お邪魔バーはカーソル入替できない');
  }

  // 3. 2本の1行バーが重なっているとき、下側で3個消しすると下の1行バーまるごと解凍され、上のバーは残って落下する
  {
    const b = Core.createBoard({ seed: 402, empty: true });
    // 最下段 row 11 に横3個消し（cols 0,1,2）＋残り安全色
    loadLayout(b, ['0001234']);
    // まだマッチさせずに先にバー2本を row 10, row 9 に直接積んだ状態を作る
    const gidLower = b.nextGarbageId++;
    const gidUpper = b.nextGarbageId++;
    for (let c = 0; c < CONFIG.COLS; c++) {
      b.grid[10][c] = Core.createCell((c % 2 === 0) ? 1 : 2, { seaweed: true, garbageId: gidLower });
      b.grid[9][c] = Core.createCell((c % 2 === 0) ? 3 : 4, { seaweed: true, garbageId: gidUpper });
    }

    let thawStarted = false;
    let thawStartTick = -1;
    let lastPopTick = -1;
    let thawCompleteTick = -1;
    let thawPopCount = 0;
    let thawCompleted = false;
    for (let t = 0; t < 360; t++) {
      Core.stepBoard(b, { disableRise: true });
      for (const ev of b.lastEvents) {
        if (ev.type === 'garbageThawStart' && ev.garbageId === gidLower) {
          thawStarted = true;
          thawStartTick = t;
        }
        if (ev.type === 'garbageThawPop') {
          thawPopCount++;
          lastPopTick = t;
        }
        if (ev.type === 'garbageThawComplete' && ev.garbageId === gidLower) {
          thawCompleted = true;
          thawCompleteTick = t;
        }
      }
      if (t > 10 && Core.isBoardQuiet(b)) break;
    }

    assert.equal(thawStarted, true, '隣接消去で下の1行バーが解凍開始した');
    assert.equal(thawPopCount, 7, '幅7のバーが左から右へ7マスすべてパカッと開いた');
    assert.equal(thawCompleted, true, '下の1行バーの解凍が完了した');
    const thawTicks = thawCompleteTick - thawStartTick;
    assert.equal(
      thawTicks,
      CONFIG.GARBAGE_THAW_FLASH_TICKS + 7 * CONFIG.GARBAGE_THAW_STEP_TICKS + CONFIG.GARBAGE_THAW_SETTLE_TICKS,
      `幅7バーの解凍がパネポン式のゆっくり秒数(138刻み=2.30秒)で行われる (実測=${thawTicks})`
    );
    assert.ok(thawTicks >= 120, '解凍完了まで2秒以上かかる');
    assert.equal(thawCompleteTick - lastPopTick, CONFIG.GARBAGE_THAW_SETTLE_TICKS, '全マス開いた後も少しその場に留まるホールド猶予がある');

    // 下のバー(gidLower)は通常ブロック化（garbageId=0, seaweed=false）し、上のバー(gidUpper)は1本のバーのまま残っている
    let remainingUpperCells = 0;
    let remainingLowerCells = 0;
    for (let r = 0; r < CONFIG.ROWS; r++) {
      for (let c = 0; c < CONFIG.COLS; c++) {
        const cell = b.grid[r][c];
        if (!cell) continue;
        if (cell.garbageId === gidUpper) remainingUpperCells++;
        if (cell.garbageId === gidLower) remainingLowerCells++;
      }
    }
    assert.equal(remainingLowerCells, 0, '下のバーはすべて通常ストーンに解凍された');
    assert.equal(remainingUpperCells, 7, '上のバーは7マス連結のまま残っている');
  }

  // 4. オンライン同期スナップショットで garbageId と thawing 状態が往復復元される
  {
    const src = Core.createBoard({ seed: 403, empty: true });
    for (let c = 0; c < 4; c++) {
      src.grid[5][c] = Core.createCell(c, {
        seaweed: true,
        garbageId: 7,
        state: 'thawing',
        thawOpened: c < 2
      });
    }
    const snap = Core.exportSyncSnapshot(src);
    const dst = Core.createBoard({ seed: 999, empty: true });
    Core.applySyncSnapshot(dst, snap);
    for (let c = 0; c < 4; c++) {
      assert.equal(dst.grid[5][c].garbageId, 7, `列${c}のgarbageIdが同期復元される`);
      assert.equal(dst.grid[5][c].state, 'thawing', `列${c}のthawing状態が同期復元される`);
      assert.equal(dst.grid[5][c].thawOpened, c < 2, `列${c}の解凍開き状態が同期復元される`);
    }
  }
});

// =====================================================================
// 新機能検証: 攻撃消し（4個消し・6個消し・連鎖）によるSTOP秒数延長と天井タッチ延命
// =====================================================================
test('新機能: 攻撃消し(4個/6個/連鎖)でSTOP秒数が伸び、天井タッチ時の負けカウントとせり上がりが停滞する', () => {
  // Helper: fill col 6 all the way to ceiling (row 0) with alternating non-matching pieces
  function fillCeilingPillar(board, col) {
    for (let r = 0; r < CONFIG.ROWS; r++) {
      board.grid[r][col] = Core.createCell((r % 2 === 0) ? 4 : 3);
    }
  }

  // 1. 天井タッチ中: 3個単発消しでは STOP は増えない
  {
    const b = Core.createBoard({ seed: 301, empty: true });
    fillCeilingPillar(b, 6);
    b.grid[11][0] = Core.createCell(0);
    b.grid[11][1] = Core.createCell(0);
    b.grid[11][2] = Core.createCell(0);
    Core.stepBoard(b, {});
    assert.equal(b.stopTimer, 0, '3個単発消しではSTOP秒数は増えない');
  }

  // 2. 天井タッチ中: 4個消しで STOP が伸び、消去完了後も STOP 秒数の間 dangerTimer が停滞する
  {
    const b = Core.createBoard({ seed: 302, empty: true });
    fillCeilingPillar(b, 6);
    b.grid[11][0] = Core.createCell(0);
    b.grid[11][1] = Core.createCell(0);
    b.grid[11][2] = Core.createCell(0);
    b.grid[11][3] = Core.createCell(0);
    Core.stepBoard(b, {});
    const stopAfter4 = b.stopTimer;
    assert.equal(stopAfter4, Math.round(CONFIG.STOP_SIM_4_TICKS * CONFIG.STOP_TOP_MULT), '天井タッチ中の4個消しで1.5倍のSTOPが付与される');
    assert.ok(b.lastEvents.some((e) => e.type === 'stopExtend'), 'stopExtendイベントが発火する');

    // Finish clearing 4 pieces (during clearing, stopTimer does not decay)
    let safety = 0;
    while (b.matchGroups.length > 0 && safety < 200) {
      Core.stepBoard(b, {});
      safety++;
    }
    assert.equal(b.stopTimer, stopAfter4, '消去アニメ中はSTOP秒数が減らない');
    assert.equal(b.dangerTimer, 0, '消去中は天井負けカウントが進まない');

    // Advance stopAfter4 ticks while still touching ceiling -> dangerTimer MUST remain 0!
    for (let t = 0; t < stopAfter4; t++) {
      Core.stepBoard(b, {});
    }
    assert.equal(b.stopTimer, 0, 'STOP秒数ちょうど消費した');
    assert.equal(b.dangerTimer, 0, 'STOP継続中は天井負けカウントが完全に停滞する');
    assert.equal(b.lost, false, 'STOP中は負けない');

    // Next tick after STOP expires -> dangerTimer starts ticking
    Core.stepBoard(b, {});
    assert.equal(b.dangerTimer, 1, 'STOP終了後に天井負けカウントが再開する');
  }

  // 2b. 天井タッチで負けカウント進行中(dangerTimer=90)でも、4個消しを決めたらSTOP秒数だけ完全停滞して延命する
  {
    const b = Core.createBoard({ seed: 3022, empty: true });
    fillCeilingPillar(b, 6);
    b.dangerTimer = 90; // すでに1.5秒経過した危機状態
    b.grid[11][0] = Core.createCell(2);
    b.grid[11][1] = Core.createCell(2);
    b.grid[11][2] = Core.createCell(2);
    b.grid[11][3] = Core.createCell(2);
    Core.stepBoard(b, {});
    const stopAfter4 = b.stopTimer;
    assert.equal(stopAfter4, Math.round(CONFIG.STOP_SIM_4_TICKS * CONFIG.STOP_TOP_MULT));
    while (b.matchGroups.length > 0) Core.stepBoard(b, {});
    assert.equal(b.dangerTimer, 90, '消去中もdangerTimerは増えない');
    for (let t = 0; t < stopAfter4; t++) Core.stepBoard(b, {});
    assert.equal(b.dangerTimer, 90, 'STOP秒数の間はdangerTimerが90のまま停滞する');
    assert.equal(b.lost, false);
    Core.stepBoard(b, {});
    assert.equal(b.dangerTimer, 91, 'STOP消化後に91へ進む');
  }

  // 3. 天井タッチ中: 6個消しは4個消しより長くSTOPが伸びる
  {
    const b4 = Core.createBoard({ seed: 303, empty: true });
    fillCeilingPillar(b4, 6);
    for (let c = 0; c < 4; c++) b4.grid[11][c] = Core.createCell(1);
    Core.stepBoard(b4, {});

    const b6 = Core.createBoard({ seed: 304, empty: true });
    fillCeilingPillar(b6, 6);
    for (let c = 0; c < 6; c++) b6.grid[11][c] = Core.createCell(1);
    Core.stepBoard(b6, {});

    assert.ok(b6.stopTimer > b4.stopTimer, `6個消し(${b6.stopTimer})は4個消し(${b4.stopTimer})よりSTOPが長い`);
    assert.equal(b6.stopTimer, Math.round(CONFIG.STOP_SIM_6PLUS_TICKS * CONFIG.STOP_TOP_MULT));
  }

  // 4. 2連鎖でもSTOPが伸び、さらに連続攻撃消しでSTOPが加算延長される
  {
    const b = Core.createBoard({ seed: 305, empty: true });
    loadLayout(b, [
      '..1....',
      '00011..'
    ]);
    // 4個消しなどで既にSTOPが残っている状態から2連鎖を発生させて延長を検証
    b.stopTimer = 60;
    let extendedByChain = false;
    for (let t = 0; t < 200; t++) {
      Core.stepBoard(b, { disableRise: true });
      if (b.lastEvents.some((e) => e.type === 'stopExtend')) {
        extendedByChain = true;
      }
      if (t > 0 && Core.isBoardQuiet(b)) break;
    }
    assert.equal(extendedByChain, true, '2連鎖でSTOP延長イベントが発火する');
    assert.ok(b.stopTimer > 60, `既存のSTOP(60)に2連鎖分のSTOPが加算延長された (現在=${b.stopTimer})`);
  }

  // 5. 通常高さでもSTOP中は自動せり上がりが一時停止する
  {
    const b = Core.createBoard({ seed: 306, empty: true });
    for (let c = 0; c < 4; c++) b.grid[11][c] = Core.createCell(2);
    Core.stepBoard(b, {});
    assert.ok(b.stopTimer > 0, '通常高さでも4個消しでSTOPが付く');
    while (b.matchGroups.length > 0) Core.stepBoard(b, {});
    const beforeRise = b.riseProgress;
    for (let t = 0; t < 30; t++) Core.stepBoard(b, {});
    assert.equal(b.riseProgress, beforeRise, 'STOP中は自動せり上がりが停止する');
  }
});

// =====================================================================
// 新機能検証: 多段お邪魔バー同時接触時の下段→上段時間差解凍 & 対戦キャラ演出ステート同期
// =====================================================================
test('新機能: 縦消しで複数段のお邪魔バーに同時接触すると下段から時間差で解凍し、対戦演出ステートも同期する', () => {
  // 1. 列0で縦3個消し(rows 9..11)し、その右隣(cols 1..4)に積まれた2段の幅4お邪魔バー(row 10, row 11)へ同時接触
  const b = Core.createBoard({ seed: 501, empty: true });
  b.grid[9][0] = Core.createCell(0);
  b.grid[10][0] = Core.createCell(0);
  b.grid[11][0] = Core.createCell(0);

  const gidTop = b.nextGarbageId++;
  const gidBottom = b.nextGarbageId++;
  for (let c = 1; c <= 4; c++) {
    b.grid[10][c] = Core.createCell(c % 5, { seaweed: true, garbageId: gidTop });
    b.grid[11][c] = Core.createCell((c + 1) % 5, { seaweed: true, garbageId: gidBottom });
  }

  let completeBottomTick = -1;
  let completeTopTick = -1;
  for (let t = 0; t < 420; t++) {
    Core.stepBoard(b, { disableRise: true });
    for (const ev of b.lastEvents) {
      if (ev.type === 'garbageThawComplete' && ev.garbageId === gidBottom) completeBottomTick = t;
      if (ev.type === 'garbageThawComplete' && ev.garbageId === gidTop) completeTopTick = t;
    }
    if (t > 10 && Core.isBoardQuiet(b)) break;
  }

  assert.ok(completeBottomTick > 0 && completeTopTick > 0, '上下2段とも解凍完了する');
  assert.equal(
    completeTopTick - completeBottomTick,
    CONFIG.GARBAGE_THAW_ROW_STAGGER_TICKS,
    '下段バーが先に解凍完了し、時間差(24刻み)で上段バーが解凍完了する'
  );

  // 2. キャラ対戦演出タイマー（攻撃強度・相殺カウンター・コンボガッツポーズ）と同期復元
  const bA = Core.createBoard({ seed: 502, empty: true });
  const bB = Core.createBoard({ seed: 503, empty: true });
  // 3個単発消し -> cheerAnimTimer が立つ
  for (let c = 0; c < 3; c++) bA.grid[11][c] = Core.createCell(1);
  Core.stepBoard(bA, { disableRise: true });
  assert.ok(bA.cheerAnimTimer > 0, '3個消しでもキャラのコンボ演出タイマーが作動する');

  // 6個同時消し(atk=3 -> attackStrength=2) & 相殺 -> counterAnimTimer が立つ
  const bAtk = Core.createBoard({ seed: 504, empty: true });
  for (let c = 0; c < 6; c++) bAtk.grid[11][c] = Core.createCell(2);
  bAtk.incomingAttack = 2;
  bAtk.incomingTimer = 80;
  const emitted = Core.stepBoard(bAtk, { disableRise: true });
  assert.equal(emitted, 3);
  assert.equal(bAtk.attackStrength, 2, '6個同時消しで強攻撃モーション(strength=2)になる');
  Core.resolveAttackExchange(bAtk, emitted, bB, 0);
  assert.ok(bAtk.counterAnimTimer > 0, '相殺発生時にカウンター演出タイマーが作動する');

  const snap = Core.exportSyncSnapshot(bAtk);
  const restored = Core.createBoard({ seed: 999, empty: true });
  Core.applySyncSnapshot(restored, snap);
  assert.equal(restored.attackStrength, 2, 'オンライン同期でattackStrengthが復元される');
  assert.equal(restored.counterAnimTimer, bAtk.counterAnimTimer, 'オンライン同期でcounterAnimTimerが復元される');
});
